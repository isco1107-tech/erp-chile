'use server';

import { revalidatePath } from 'next/cache';
import { assertModuleEnabled, authErrorMessage, can, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { BoardError, boardStartSchema, BOARD_MEMBER_LABELS, visibleBoardMembers } from '../board/core';
import { boardUsesPaidKey } from '../board/llm';
import {
  advanceBoardSession,
  getBoardQuota,
  getBoardSession,
  listBoardSessions,
  startBoardSession,
  stopBoardSession,
  type AdvanceResult,
  type BoardQuota,
  type BoardSessionListItem,
  type BoardSessionView,
} from '../board/board.service';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

const PATH = '/dashboard/agents/directorio';

function failure(error: unknown, companyId: string | undefined, reason: string, fallback: string): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  // Errores del directorio (cupo, sesión en curso) son mensajes para la persona.
  if (error instanceof BoardError && reason !== 'advance') return { success: false, error: error.message };
  captureException(error, { module: 'agents', companyId, extra: { feature: 'board', reason } });
  return { success: false, error: fallback };
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100;
}

export interface BoardOverview {
  sessions: BoardSessionListItem[];
  quota: BoardQuota;
  paidModel: boolean;
  members: { key: string; label: string }[];
  canConvene: boolean;
}

export async function getBoardOverviewAction(): Promise<ActionResult<BoardOverview>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('agents:view');
    companyId = session.companyId;
    assertModuleEnabled(session, 'hasAiBoard');
    const [sessions, quota] = await Promise.all([listBoardSessions(session.companyId), getBoardQuota(session.companyId)]);
    return {
      success: true,
      data: {
        sessions,
        quota,
        paidModel: boardUsesPaidKey(),
        members: visibleBoardMembers(session.features).map((key) => ({ key, label: BOARD_MEMBER_LABELS[key] })),
        canConvene: can(session, 'agents:approve'),
      },
    };
  } catch (error) {
    return failure(error, companyId, 'overview', 'No se pudo cargar el directorio');
  }
}

export async function getBoardSessionAction(sessionId: unknown): Promise<ActionResult<BoardSessionView>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('agents:view');
    companyId = session.companyId;
    assertModuleEnabled(session, 'hasAiBoard');
    if (!validId(sessionId)) return { success: false, error: 'Sesión inválida' };
    const view = await getBoardSession(session.companyId, sessionId);
    if (!view) return { success: false, error: 'No se encontró la sesión del directorio' };
    return { success: true, data: view };
  } catch (error) {
    return failure(error, companyId, 'session', 'No se pudo cargar la sesión');
  }
}

/** Convoca al directorio. Gasta cupo: exige `agents:approve`, como «Analizar ahora». */
export async function startBoardSessionAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('agents:approve');
    companyId = session.companyId;
    assertModuleEnabled(session, 'hasAiBoard');
    const parsed = boardStartSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const created = await startBoardSession(session.companyId, session.id, parsed.data);
    // Sin el tema en la bitácora: lo escribe una persona y puede traer datos que no corresponde copiar.
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'BoardSession',
      entityId: created.id,
      metadata: { rondas: parsed.data.rounds },
    });
    revalidatePath(PATH);
    return { success: true, data: created, message: 'Directorio convocado' };
  } catch (error) {
    return failure(error, companyId, 'start', 'No se pudo convocar al directorio');
  }
}

/** Un turno más de la sesión (una intervención). La pantalla lo pide en bucle mientras la sesión sigue. */
export async function advanceBoardSessionAction(sessionId: unknown): Promise<ActionResult<AdvanceResult>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('agents:approve');
    companyId = session.companyId;
    assertModuleEnabled(session, 'hasAiBoard');
    if (!validId(sessionId)) return { success: false, error: 'Sesión inválida' };
    const result = await advanceBoardSession(session.companyId, sessionId);
    if (result.status === 'COMPLETED' && result.advanced) revalidatePath('/dashboard/agents');
    return { success: true, data: result };
  } catch (error) {
    if (error instanceof BoardError && error.message === 'No se encontró la sesión del directorio') return { success: false, error: error.message };
    return failure(error, companyId, 'advance', 'El gerente no pudo intervenir (el modelo no respondió o el acta salió ilegible). Presiona «Continuar» para reintentar el turno.');
  }
}

export async function stopBoardSessionAction(sessionId: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('agents:approve');
    companyId = session.companyId;
    assertModuleEnabled(session, 'hasAiBoard');
    if (!validId(sessionId)) return { success: false, error: 'Sesión inválida' };
    if (!(await stopBoardSession(session.companyId, sessionId))) return { success: false, error: 'La sesión ya había terminado' };
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'BoardSession',
      entityId: sessionId,
      metadata: { detenida: true },
    });
    revalidatePath(PATH);
    return { success: true, data: null, message: 'Sesión detenida' };
  } catch (error) {
    return failure(error, companyId, 'stop', 'No se pudo detener la sesión');
  }
}
