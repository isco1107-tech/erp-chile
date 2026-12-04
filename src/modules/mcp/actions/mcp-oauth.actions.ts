'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { authErrorMessage, getAuthContext } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { prisma } from '@/lib/prisma';
import { toFriendlyErrorMessage } from '@/lib/prisma-errors';
import { parseAuthorizeParams, redirectWith } from '../oauth/core';
import * as oauth from '../services/oauth.service';

/** Autoservicio: cada persona autoriza y desconecta SUS aplicaciones, dentro de lo que la empresa permite. */

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

function toErrorMessage(error: unknown): string {
  return authErrorMessage(error) ?? toFriendlyErrorMessage(error);
}

const decisionSchema = z.object({ request: z.record(z.string(), z.string()), approve: z.boolean(), canWrite: z.boolean() });

export async function decideMcpConsentAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const context = await getAuthContext();
    const parsed = decisionSchema.safeParse(input);
    const request = parsed.success ? parseAuthorizeParams(parsed.data.request) : null;
    const client = request ? await oauth.findClient(request.clientId, request.redirectUri) : null;
    if (!parsed.success || !request || !client) return { success: false, error: 'Solicitud inválida: inicia la conexión de nuevo' };

    if (!parsed.data.approve) {
      return { success: true, data: { redirectTo: redirectWith(request.redirectUri, { error: 'access_denied', state: request.state }) } };
    }
    if (context.mustChangePassword) return { success: false, error: 'Define tu nueva contraseña antes de conectar aplicaciones' };

    const settings = await prisma.companySettings.findUnique({
      where: { companyId: context.companyId },
      select: { mcpConnectorEnabled: true, mcpWriteEnabled: true },
    });
    if (!settings?.mcpConnectorEnabled) return { success: false, error: 'Tu empresa no ha activado el conector de IA' };
    if (parsed.data.canWrite && !settings.mcpWriteEnabled) return { success: false, error: 'Tu empresa no permite que una IA cree registros' };

    const { grantId, code } = await oauth.createAuthorizationCode({
      companyId: context.companyId,
      userId: context.id,
      clientId: client.id,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      canWrite: parsed.data.canWrite,
    });
    await createAuditLog({
      companyId: context.companyId,
      userId: context.id,
      userEmail: context.email,
      action: 'CREATE',
      entity: 'McpOAuthGrant',
      entityId: grantId,
      metadata: { app: client.name, redirectUri: request.redirectUri, canWrite: parsed.data.canWrite },
    });
    return { success: true, data: { redirectTo: redirectWith(request.redirectUri, { code, state: request.state }) } };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function revokeMcpAppAction(grantId: string): Promise<ActionResult<null>> {
  try {
    const context = await getAuthContext();
    await oauth.revokeConnectedApp(context.companyId, context.id, grantId);
    await createAuditLog({
      companyId: context.companyId,
      userId: context.id,
      userEmail: context.email,
      action: 'DELETE',
      entity: 'McpOAuthGrant',
      entityId: grantId,
    });
    revalidatePath('/dashboard/settings/profile');
    return { success: true, data: null, message: 'Aplicación desconectada' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}
