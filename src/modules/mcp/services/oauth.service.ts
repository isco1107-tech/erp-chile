import 'server-only';

import { prisma } from '@/lib/prisma';
import {
  ACCESS_PREFIX,
  ACCESS_TTL_MS,
  CODE_PREFIX,
  CODE_TTL_MS,
  REFRESH_PREFIX,
  REFRESH_TTL_MS,
  SCOPE_READ,
  SCOPE_WRITE,
  newSecret,
  redirectUriMatches,
  sha256Hex,
  verifyPkce,
} from '../oauth/core';

/** Persistencia del servidor OAuth del conector. En la base solo quedan hashes SHA-256. */

export async function registerClient(name: string, redirectUris: string[]) {
  return prisma.mcpOAuthClient.create({ data: { name, redirectUris }, select: { id: true, name: true, redirectUris: true, createdAt: true } });
}

/** `null` si el cliente no existe o la dirección de retorno no es una de las que registró. */
export async function findClient(clientId: string, redirectUri: string) {
  const client = await prisma.mcpOAuthClient.findUnique({ where: { id: clientId }, select: { id: true, name: true, redirectUris: true } });
  return client && redirectUriMatches(client.redirectUris, redirectUri) ? client : null;
}

export async function createAuthorizationCode(input: {
  companyId: string;
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  canWrite: boolean;
}): Promise<{ grantId: string; code: string }> {
  const code = newSecret(CODE_PREFIX);
  // Autorizaciones que nunca se canjearon: no son conexiones, se limpian al paso.
  await prisma.mcpOAuthGrant.deleteMany({
    where: { companyId: input.companyId, userId: input.userId, accessTokenHash: null, codeExpiresAt: { lt: new Date() } },
  });
  const grant = await prisma.mcpOAuthGrant.create({
    data: { ...input, codeHash: sha256Hex(code), codeExpiresAt: new Date(Date.now() + CODE_TTL_MS) },
    select: { id: true },
  });
  return { grantId: grant.id, code };
}

export interface IssuedTokens {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
}

function issue(canWrite: boolean) {
  const access = newSecret(ACCESS_PREFIX);
  const refresh = newSecret(REFRESH_PREFIX);
  const now = Date.now();
  const tokens: IssuedTokens = {
    access_token: access,
    refresh_token: refresh,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_MS / 1000,
    scope: canWrite ? `${SCOPE_READ} ${SCOPE_WRITE}` : SCOPE_READ,
  };
  const data = {
    accessTokenHash: sha256Hex(access),
    accessExpiresAt: new Date(now + ACCESS_TTL_MS),
    refreshTokenHash: sha256Hex(refresh),
    refreshExpiresAt: new Date(now + REFRESH_TTL_MS),
  };
  return { tokens, data };
}

/** Canjea el código (una sola vez). `null` = `invalid_grant`. */
export async function exchangeCode(input: { code: string; clientId: string; redirectUri: string; codeVerifier: string }): Promise<IssuedTokens | null> {
  const codeHash = sha256Hex(input.code);
  const grant = await prisma.mcpOAuthGrant.findUnique({ where: { codeHash } });
  if (!grant || grant.revokedAt || !grant.codeExpiresAt || grant.codeExpiresAt.getTime() < Date.now()) return null;
  if (grant.clientId !== input.clientId || grant.redirectUri !== input.redirectUri) return null;
  if (!verifyPkce(input.codeVerifier, grant.codeChallenge)) return null;
  const { tokens, data } = issue(grant.canWrite);
  // Atómico: de dos canjes simultáneos solo uno encuentra el código todavía puesto.
  const updated = await prisma.mcpOAuthGrant.updateMany({
    where: { id: grant.id, companyId: grant.companyId, codeHash, revokedAt: null },
    data: { ...data, codeHash: null, codeExpiresAt: null },
  });
  return updated.count === 1 ? tokens : null;
}

/** Rota el par. Reusar un token de renovación ya rotado revoca el permiso entero. */
export async function refreshTokens(input: { refreshToken: string; clientId: string }): Promise<IssuedTokens | null> {
  const hash = sha256Hex(input.refreshToken);
  const grant = await prisma.mcpOAuthGrant.findUnique({ where: { refreshTokenHash: hash } });
  if (!grant) {
    const reused = await prisma.mcpOAuthGrant.findUnique({ where: { previousRefreshTokenHash: hash }, select: { id: true, companyId: true } });
    if (reused) await prisma.mcpOAuthGrant.updateMany({ where: { id: reused.id, companyId: reused.companyId, revokedAt: null }, data: { revokedAt: new Date() } });
    return null;
  }
  if (grant.revokedAt || grant.clientId !== input.clientId) return null;
  if (!grant.refreshExpiresAt || grant.refreshExpiresAt.getTime() < Date.now()) return null;
  const { tokens, data } = issue(grant.canWrite);
  const updated = await prisma.mcpOAuthGrant.updateMany({
    where: { id: grant.id, companyId: grant.companyId, refreshTokenHash: hash, revokedAt: null },
    data: { ...data, previousRefreshTokenHash: hash },
  });
  return updated.count === 1 ? tokens : null;
}

export interface McpAppSummary {
  id: string;
  name: string;
  canWrite: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export async function listConnectedApps(companyId: string, userId: string): Promise<McpAppSummary[]> {
  const grants = await prisma.mcpOAuthGrant.findMany({
    where: { companyId, userId, revokedAt: null, accessTokenHash: { not: null }, refreshExpiresAt: { gt: new Date() } },
    select: { id: true, canWrite: true, createdAt: true, lastUsedAt: true, client: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return grants.map(({ client, ...grant }) => ({ ...grant, name: client.name }));
}

export async function revokeConnectedApp(companyId: string, userId: string, grantId: string): Promise<void> {
  const result = await prisma.mcpOAuthGrant.updateMany({ where: { id: grantId, companyId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (result.count === 0) throw new Error('La conexión no existe o ya estaba desconectada');
}
