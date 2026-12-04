import 'server-only';

import { prisma } from '@/lib/prisma';
import { decryptIntegrationCredential, encryptIntegrationCredential } from '@/lib/integrations/crypto';
import { AI_PROVIDERS, type AiProvider } from '../catalog';

/** Claves personales de Claude/GPT. Siempre acotadas a (empresa, persona); la clave en claro no sale del servidor. */

export interface AiConnection {
  provider: AiProvider;
  keyHint: string;
  model: string;
}

/** La empresa aprueba que su gente use su propia IA con el mismo interruptor del conector. */
export async function personalAiAllowed(companyId: string): Promise<boolean> {
  const settings = await prisma.companySettings.findUnique({ where: { companyId }, select: { mcpConnectorEnabled: true } });
  return settings?.mcpConnectorEnabled === true;
}

export async function listConnections(companyId: string, userId: string): Promise<AiConnection[]> {
  const rows = await prisma.aiProviderKey.findMany({
    where: { companyId, userId, provider: { in: [...AI_PROVIDERS] } },
    select: { provider: true, keyHint: true, model: true },
  });
  return rows.map((row) => ({ ...row, provider: row.provider as AiProvider }));
}

export async function saveKey(companyId: string, userId: string, provider: AiProvider, apiKey: string, model: string) {
  const data = { apiCredential: encryptIntegrationCredential(apiKey), keyHint: apiKey.slice(-4), model };
  return prisma.aiProviderKey.upsert({
    where: { companyId_userId_provider: { companyId, userId, provider } },
    create: { companyId, userId, provider, ...data },
    update: data,
    select: { id: true },
  });
}

export async function readKey(companyId: string, userId: string, provider: AiProvider): Promise<{ apiKey: string; model: string } | null> {
  const row = await prisma.aiProviderKey.findUnique({
    where: { companyId_userId_provider: { companyId, userId, provider } },
    select: { apiCredential: true, model: true },
  });
  return row ? { apiKey: decryptIntegrationCredential(row.apiCredential), model: row.model } : null;
}

export async function setModel(companyId: string, userId: string, provider: AiProvider, model: string): Promise<void> {
  await prisma.aiProviderKey.updateMany({ where: { companyId, userId, provider }, data: { model } });
}

/** Devuelve el id borrado, o null si no había clave. */
export async function deleteKey(companyId: string, userId: string, provider: AiProvider): Promise<string | null> {
  const row = await prisma.aiProviderKey.findUnique({ where: { companyId_userId_provider: { companyId, userId, provider } }, select: { id: true } });
  if (!row) return null;
  await prisma.aiProviderKey.deleteMany({ where: { id: row.id, companyId, userId } });
  return row.id;
}
