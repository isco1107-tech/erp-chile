'use server';

import { z } from 'zod';
import { authErrorMessage, getAuthContext } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { toFriendlyErrorMessage } from '@/lib/prisma-errors';
import { checkRateLimit, PERSONAL_AI_CONNECT_RATE_LIMIT } from '@/lib/security/rate-limiter';
import { AI_PROVIDERS, pickDefaultModel, type AiProvider } from '../catalog';
import * as keys from '../services/keys.service';
import { AiProviderError, listModels } from '../services/providers';

/** Autoservicio: cada persona conecta y desconecta SU clave. La empresa solo decide si se puede. */

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

const NOT_ALLOWED = 'Tu empresa no ha activado el uso de IA personal (Configuración → Empresa)';
const providerSchema = z.enum(AI_PROVIDERS);
const connectSchema = z.object({ provider: providerSchema, apiKey: z.string().trim().min(20).max(400).regex(/^[A-Za-z0-9_\-.]+$/) });
const modelSchema = z.object({ provider: providerSchema, model: z.string().trim().min(1).max(120) });

function toErrorMessage(error: unknown): string {
  if (error instanceof AiProviderError) return error.message;
  return authErrorMessage(error) ?? toFriendlyErrorMessage(error);
}

export async function getPersonalAiStatusAction(): Promise<ActionResult<{ allowed: boolean; connections: keys.AiConnection[] }>> {
  try {
    const context = await getAuthContext();
    const [allowed, connections] = await Promise.all([keys.personalAiAllowed(context.companyId), keys.listConnections(context.companyId, context.id)]);
    return { success: true, data: { allowed, connections } };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function connectPersonalAiAction(input: unknown): Promise<ActionResult<keys.AiConnection>> {
  try {
    const context = await getAuthContext();
    const parsed = connectSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: 'Eso no parece una clave de API. Cópiala completa, sin espacios.' };
    if (!(await keys.personalAiAllowed(context.companyId))) return { success: false, error: NOT_ALLOWED };
    if (!checkRateLimit(context.id, PERSONAL_AI_CONNECT_RATE_LIMIT).allowed) return { success: false, error: 'Demasiados intentos. Espera un minuto.' };

    const { provider, apiKey } = parsed.data;
    const model = pickDefaultModel(provider, await listModels(provider, apiKey));
    if (!model) return { success: false, error: 'Esa clave no tiene ningún modelo de conversación disponible' };

    const saved = await keys.saveKey(context.companyId, context.id, provider, apiKey, model);
    await createAuditLog({
      companyId: context.companyId,
      userId: context.id,
      userEmail: context.email,
      action: 'CREATE',
      entity: 'AiProviderKey',
      entityId: saved.id,
      metadata: { provider },
    });
    return { success: true, data: { provider, model, keyHint: apiKey.slice(-4) } };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listPersonalAiModelsAction(provider: unknown): Promise<ActionResult<string[]>> {
  try {
    const context = await getAuthContext();
    const parsed = providerSchema.safeParse(provider);
    if (!parsed.success) return { success: false, error: 'Proveedor desconocido' };
    if (!(await keys.personalAiAllowed(context.companyId))) return { success: false, error: NOT_ALLOWED };
    const key = await keys.readKey(context.companyId, context.id, parsed.data);
    if (!key) return { success: false, error: 'No hay una clave conectada' };
    return { success: true, data: await listModels(parsed.data, key.apiKey) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function setPersonalAiModelAction(input: unknown): Promise<ActionResult<null>> {
  try {
    const context = await getAuthContext();
    const parsed = modelSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: 'Datos inválidos' };
    await keys.setModel(context.companyId, context.id, parsed.data.provider, parsed.data.model);
    return { success: true, data: null };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function disconnectPersonalAiAction(provider: AiProvider): Promise<ActionResult<null>> {
  try {
    const context = await getAuthContext();
    const parsed = providerSchema.safeParse(provider);
    if (!parsed.success) return { success: false, error: 'Proveedor desconocido' };
    const deletedId = await keys.deleteKey(context.companyId, context.id, parsed.data);
    if (deletedId) {
      await createAuditLog({
        companyId: context.companyId,
        userId: context.id,
        userEmail: context.email,
        action: 'DELETE',
        entity: 'AiProviderKey',
        entityId: deletedId,
        metadata: { provider: parsed.data },
      });
    }
    return { success: true, data: null, message: 'Clave eliminada de Aether' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}
