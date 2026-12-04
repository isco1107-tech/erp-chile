import 'server-only';

import { fromJsonSchema, type McpServer } from '@modelcontextprotocol/server';
import { createAuditLog } from '@/lib/auth/audit';
import { prisma } from '@/lib/prisma';
import { toFriendlyErrorMessage } from '@/lib/prisma-errors';
import { captureException } from '@/lib/observability';
import { publicUrl } from '@/lib/public-url';
import { checkLayeredRateLimit } from '@/lib/security/durable-rate-limit';
import { MCP_WRITE_RATE_LIMIT } from '@/lib/security/rate-limiter';
import { AGENT_ACTIONS, type AgentAction, type AgentActor } from '@/modules/agent-actions/registry';
import { consumePendingActionJti, recordPendingActionResult } from '@/modules/agent-actions/token';
import { sha256Hex } from './oauth/core';
import { resolveMcpSession, type McpSession } from './services/tokens.service';

/**
 * Lo único del conector que ESCRIBE. Reusa las acciones del Asistente (`agent-actions/`): el mismo
 * schema y el mismo servicio que el formulario del módulo, así que nada de aquí emite documentos
 * tributarios, mueve stock ni registra pagos.
 *
 * A diferencia del Asistente no hay botón de confirmación dentro de Aether: se crea en la misma
 * llamada (la aplicación del usuario pide su propia confirmación). Por eso las puertas son: conexión
 * OAuth autorizada para crear + interruptor de la empresa + permiso de la persona + tope por minuto +
 * bloqueo de repeticiones idénticas + bitácora.
 */

/** Una llamada idéntica dentro de este margen es un reintento, no un segundo registro. */
const REPEAT_WINDOW_MS = 10 * 60_000;

interface ToolContext {
  http?: { authInfo?: { token: string } };
}

function reply(text: string, isError = false) {
  return { content: [{ type: 'text' as const, text }], ...(isError ? { isError: true } : {}) };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

async function reserve(session: McpSession, actionType: string, args: unknown): Promise<string | null> {
  const digest = sha256Hex(`${session.userId}|${actionType}|${stableJson(args)}`);
  const bucket = Math.floor(Date.now() / REPEAT_WINDOW_MS);
  const previous = await prisma.agentActionConfirmation.findUnique({
    where: { companyId_jti: { companyId: session.companyId, jti: `mcp:${digest}:${bucket - 1}` } },
    select: { createdAt: true },
  });
  if (previous && Date.now() - previous.createdAt.getTime() < REPEAT_WINDOW_MS) return null;
  return consumePendingActionJti(session.companyId, `mcp:${digest}:${bucket}`, actionType);
}

export async function runMcpAction(action: AgentAction, args: Record<string, unknown>, token: string | undefined) {
  const session = token ? await resolveMcpSession(token) : null;
  if (!session) return reply('La conexión ya no es válida. Vuelve a conectar Aether.', true);
  if (!session.canWrite) {
    return reply('Esta conexión es de solo lectura. Para crear, la empresa debe permitirlo (Configuración → Empresa) y hay que volver a conectar Aether iniciando sesión y autorizando «crear».', true);
  }
  if (!session.permissions.includes(action.requiredPermission)) return reply(`No tienes el permiso "${action.requiredPermission}" para esto en Aether.`, true);
  const limit = await checkLayeredRateLimit(session.userId, MCP_WRITE_RATE_LIMIT);
  if (!limit.allowed) return reply('Se crearon demasiados registros seguidos. Espera un minuto.', true);

  const actor: AgentActor = { companyId: session.companyId, userId: session.userId, userName: session.userName, permissions: session.permissions };
  let confirmationId: string | null = null;
  let result;
  let payload: Record<string, unknown>;
  let summary: string;
  try {
    ({ payload, summary } = await action.resolve(actor, args));
    // Igual que en el Asistente, donde el payload viaja firmado como JSON entre proponer y ejecutar.
    payload = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
    confirmationId = await reserve(session, action.type, args);
    if (!confirmationId) return reply('Esto ya se pidió hace unos minutos con los mismos datos y no se repite. Revisa en Aether antes de intentarlo otra vez.', true);
    result = await action.execute(actor, payload);
  } catch (error) {
    // No quedó escrito: la reserva queda como fallida y deja libre la clave para corregir y reintentar.
    if (confirmationId) {
      await prisma.agentActionConfirmation
        .updateMany({
          where: { id: confirmationId, companyId: session.companyId },
          data: { jti: `mcp:failed:${confirmationId}`, status: 'FAILED', resultSummary: toFriendlyErrorMessage(error).slice(0, 500) },
        })
        .catch(() => undefined);
      captureException(error, { module: 'mcp', companyId: session.companyId, userId: session.userId, extra: { actionType: action.type } });
    }
    return reply(toFriendlyErrorMessage(error), true);
  }

  // Ya quedó escrito: nada de lo que sigue puede convertirlo en un "falló" (llevaría a repetirlo).
  await recordPendingActionResult(session.companyId, confirmationId, 'SUCCEEDED', result.message).catch((error: unknown) => {
    captureException(error, { module: 'mcp', companyId: session.companyId, extra: { reason: 'record-result' } });
  });
  await createAuditLog({
    companyId: session.companyId,
    userId: session.userId,
    userEmail: session.userEmail,
    action: 'CREATE',
    entity: action.auditEntity,
    entityId: result.entityId,
    metadata: { viaMcp: true, app: session.appName, connectionId: session.connectionId, actionType: action.type, payload },
  });

  const link = result.href ? `\nVer en Aether: ${publicUrl(result.href)}` : '';
  return reply(`Hecho: ${summary}\n${result.message}${link}`);
}

export function registerMcpWriteTools(server: McpServer): void {
  for (const action of Object.values(AGENT_ACTIONS)) {
    server.registerTool(
      action.type.toLowerCase(),
      {
        title: action.type.toLowerCase(),
        description: `${action.description} CREA el registro de inmediato en Aether: confirma los datos con la persona antes de llamar.`,
        inputSchema: fromJsonSchema<Record<string, unknown>>(action.parametersJsonSchema),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (args: Record<string, unknown>, ctx: unknown) => runMcpAction(action, args, (ctx as ToolContext).http?.authInfo?.token)
    );
  }
}
