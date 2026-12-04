import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { isUniqueConstraintError } from '@/lib/prisma-errors';
import { toFeatureFlags, type CompanyFeatureFlags } from '@/lib/auth/modules';
import { resolvePermissions } from '@/lib/auth/effective-permissions';
import { isOperationalTenant } from '@/lib/auth/tenant-status';
import type { Permission } from '@/lib/auth/permissions';
import { ACCESS_PREFIX } from '../oauth/core';

/**
 * Tokens personales del conector MCP (`/api/mcp`) — el mecanismo con el que
 * alguien conecta su Claude o ChatGPT PERSONAL al ERP. Mismo criterio de
 * seguridad que `employee-portal.service.ts`/`PasswordResetToken`: solo se
 * guarda el hash SHA-256, el token en claro se muestra una sola vez al
 * crearlo y no se puede recuperar después.
 *
 * `resolveMcpSession` es la ÚNICA función que valida un token — la usan tanto
 * la puerta de entrada del servidor MCP (`withMcpAuth`) como cada tool en
 * cada llamada (nunca se cachea el resultado entre llamadas): mismo espíritu
 * que `getAuthContext()`, que relee la base en cada request para que
 * desactivar el conector o suspender a alguien corte el acceso de inmediato,
 * sin tener que tocar ni revocar el token.
 */

export function hashMcpToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface McpSession {
  companyId: string;
  companyName: string;
  userId: string;
  userName: string;
  userEmail: string;
  permissions: Permission[];
  features: CompanyFeatureFlags;
  /** Puede crear registros: conexión OAuth que lo autorizó Y empresa que lo permite. Un token personal, nunca. */
  canWrite: boolean;
  /** Id de la conexión y nombre de la aplicación, para la bitácora. */
  connectionId: string;
  appName: string;
}

const USER_SELECT = {
  id: true, name: true, email: true, isActive: true, role: true, companyId: true, mustChangePassword: true,
  customRole: { select: { permissions: true } },
} as const;
const COMPANY_INCLUDE = { features: true, settings: { select: { mcpConnectorEnabled: true, mcpWriteEnabled: true } } } as const;

async function findPersonalToken(rawToken: string) {
  const record = await prisma.mcpPersonalToken.findUnique({
    where: { tokenHash: hashMcpToken(rawToken) },
    include: { user: { select: USER_SELECT }, company: { include: COMPANY_INCLUDE } },
  });
  if (!record || record.revokedAt) return null;
  return {
    ...record,
    appName: record.name,
    allowsWrite: false,
    touch: () => prisma.mcpPersonalToken.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }),
  };
}

async function findOAuthGrant(rawToken: string) {
  const record = await prisma.mcpOAuthGrant.findUnique({
    where: { accessTokenHash: hashMcpToken(rawToken) },
    include: { user: { select: USER_SELECT }, company: { include: COMPANY_INCLUDE }, client: { select: { name: true } } },
  });
  if (!record || record.revokedAt) return null;
  if (!record.accessExpiresAt || record.accessExpiresAt.getTime() < Date.now()) return null;
  return {
    ...record,
    appName: record.client.name,
    allowsWrite: record.canWrite,
    touch: () => prisma.mcpOAuthGrant.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } }),
  };
}

export async function resolveMcpSession(rawToken: string): Promise<McpSession | null> {
  const record = rawToken.startsWith(ACCESS_PREFIX) ? await findOAuthGrant(rawToken) : await findPersonalToken(rawToken);
  if (!record) return null;
  if (!record.user.isActive || record.user.mustChangePassword) return null;
  if (!record.company.settings?.mcpConnectorEnabled) return null;
  if (!isOperationalTenant(record.company.status)) return null;

  const features = toFeatureFlags(record.company.features);
  let role = record.user.role;
  let customRolePermissions = record.user.customRole?.permissions ?? null;
  // Empresa distinta de la propia: valen el rol y los permisos de la MEMBRESÍA en esa empresa, nunca
  // los de la empresa hogar (mismo criterio que `getAuthContext`). Sin membresía vigente, no entra.
  if (record.user.companyId !== record.companyId) {
    const membership = await prisma.companyMembership.findUnique({
      where: { userId_companyId: { userId: record.userId, companyId: record.companyId } },
      select: { role: true, customRole: { select: { permissions: true } } },
    });
    if (!membership || !features.hasMultiCompany) return null;
    role = membership.role;
    customRolePermissions = membership.customRole?.permissions ?? null;
  }

  // Fire-and-forget: no bloquea la respuesta ni la falla si la escritura demora.
  record.touch().catch(() => {});

  return {
    companyId: record.companyId,
    companyName: record.company.businessName,
    userId: record.userId,
    userName: record.user.name,
    userEmail: record.user.email,
    features,
    permissions: resolvePermissions({ role, customRolePermissions, features }),
    canWrite: record.allowsWrite && record.company.settings.mcpWriteEnabled === true,
    connectionId: record.id,
    appName: record.appName,
  };
}

export interface McpTokenSummary {
  id: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export async function listPersonalTokens(companyId: string, userId: string): Promise<McpTokenSummary[]> {
  return prisma.mcpPersonalToken.findMany({
    where: { companyId, userId, revokedAt: null },
    select: { id: true, name: true, createdAt: true, lastUsedAt: true },
    orderBy: { createdAt: 'desc' },
  });
}

const MAX_TOKENS_PER_USER = 5;

/** Lanza si ya hay demasiados tokens activos (no es un límite de seguridad estricto, solo evita una lista infinita por descuido). */
export class TooManyTokensError extends Error {}

export async function createPersonalToken(companyId: string, userId: string, name: string): Promise<{ id: string; token: string }> {
  const activeCount = await prisma.mcpPersonalToken.count({ where: { companyId, userId, revokedAt: null } });
  if (activeCount >= MAX_TOKENS_PER_USER) {
    throw new TooManyTokensError(`Ya tienes ${MAX_TOKENS_PER_USER} conectores activos: revoca uno antes de crear otro`);
  }

  const token = `aether_mcp_${randomBytes(32).toString('base64url')}`;
  try {
    const created = await prisma.mcpPersonalToken.create({
      data: { companyId, userId, name, tokenHash: hashMcpToken(token) },
      select: { id: true },
    });
    return { id: created.id, token };
  } catch (error) {
    // Colisión de hash: astronómicamente improbable (32 bytes aleatorios), pero si pasara, un reintento genera uno nuevo.
    if (isUniqueConstraintError(error)) throw new Error('No se pudo generar el token: intenta de nuevo');
    throw error;
  }
}

export async function revokePersonalToken(companyId: string, userId: string, tokenId: string): Promise<void> {
  const result = await prisma.mcpPersonalToken.updateMany({
    where: { id: tokenId, companyId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) throw new Error('El token no existe o ya estaba revocado');
}
