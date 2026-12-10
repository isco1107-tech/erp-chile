import 'server-only';

import type { BoardSessionStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCompanyFeatures } from '@/lib/auth/guards';
import { getCompanySettings } from '@/lib/services/company.service';
import { agentModuleGuard } from '../constants';
import { CEO_PRIORITIZATION_RUBRIC, CFO_KNOWLEDGE_BASE, COO_KNOWLEDGE_BASE, LOGISTICS_KNOWLEDGE_BASE, SALES_KNOWLEDGE_BASE } from '../knowledge-base';
import { INDUSTRY_LABELS } from '../services/business-metrics.service';
import { buildBoardBriefings } from './briefings.service';
import {
  BOARD_IDLE_MS,
  BoardError,
  BOARD_MEMBER_LABELS,
  BOARD_TURN_CLAIM_MS,
  boardMonthStart,
  boardMonthlyQuota,
  boardStartSchema,
  boardTurnPlan,
  buildTurnPrompt,
  isBoardMember,
  parseBoardMinutes,
  readStoredMinutes,
  visibleBoardMembers,
  type BoardMember,
  type BoardMinutes,
  type BoardStartInput,
} from './core';
import { boardProviderLabel, generateBoardText, type BoardGenerate } from './llm';

const KNOWLEDGE: Record<BoardMember, string> = {
  GERENTE_GENERAL: CEO_PRIORITIZATION_RUBRIC,
  FINANZAS: CFO_KNOWLEDGE_BASE,
  OPERACIONES: COO_KNOWLEDGE_BASE,
  LOGISTICA: LOGISTICS_KNOWLEDGE_BASE,
  COMERCIAL: SALES_KNOWLEDGE_BASE,
};

export interface BoardQuota {
  used: number;
  limit: number;
}

export interface BoardMessageView {
  turn: number;
  round: number;
  member: BoardMember;
  label: string;
  content: string;
  createdAt: Date;
}

export interface BoardSessionView {
  id: string;
  topic: string;
  status: BoardSessionStatus;
  rounds: number;
  members: { key: BoardMember; label: string }[];
  totalTurns: number;
  nextTurn: number;
  /** Quién tiene la palabra ahora (`null` si terminó). */
  speaking: { member: BoardMember; label: string } | null;
  messages: BoardMessageView[];
  minutes: BoardMinutes | null;
  /** Tareas de los acuerdos (`index` = posición en `minutes.agreements`), con su estado de aprobación. */
  agreementTasks: { id: string; title: string; status: string; index: number }[];
  lastError: string | null;
  paidModel: boolean;
  createdAt: Date;
  finishedAt: Date | null;
}

export interface BoardSessionListItem {
  id: string;
  topic: string;
  status: BoardSessionStatus;
  createdAt: Date;
  messageCount: number;
}

/** Sesiones que cuentan para el cupo: todas las del mes salvo las detenidas antes del primer turno. */
function countedWhere(companyId: string, now: Date): Prisma.BoardSessionWhereInput {
  return { companyId, createdAt: { gte: boardMonthStart(now) }, NOT: { status: 'STOPPED', nextTurn: 0 } };
}

export async function getBoardQuota(companyId: string, now = new Date()): Promise<BoardQuota> {
  return { used: await prisma.boardSession.count({ where: countedWhere(companyId, now) }), limit: boardMonthlyQuota() };
}

function membersOf(stored: readonly string[]): BoardMember[] {
  return stored.filter(isBoardMember);
}

/**
 * Convoca una sesión: integrantes según los módulos, antecedentes congelados
 * con datos reales y cupo mensual revisado bajo un lock por empresa (dos
 * pestañas no se saltan el cupo). Una sesión abandonada (sin actividad por
 * 30 minutos) se detiene; si hay otra en curso, se pide terminarla primero.
 */
export async function startBoardSession(companyId: string, userId: string, input: BoardStartInput, now = new Date()): Promise<{ id: string }> {
  const parsed = boardStartSchema.parse(input);
  const features = await getCompanyFeatures(companyId);
  const members = visibleBoardMembers(features);
  if (members.length < 2) throw new BoardError('El directorio necesita al menos un gerente de área: activa Ventas, Tesorería o Inventario');
  // Los antecedentes se leen fuera de la transacción: son lecturas largas y no deciden el cupo.
  const briefings = await buildBoardBriefings(companyId, features, members, now);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`board-quota:${companyId}`}, 0))`;
    const running = await tx.boardSession.findMany({
      where: { companyId, status: 'RUNNING' },
      select: { id: true, createdAt: true, turnClaimedAt: true, messages: { select: { createdAt: true }, orderBy: { turn: 'desc' }, take: 1 } },
    });
    for (const session of running) {
      const lastActivity = Math.max(session.createdAt.getTime(), session.turnClaimedAt?.getTime() ?? 0, session.messages[0]?.createdAt.getTime() ?? 0);
      if (now.getTime() - lastActivity < BOARD_IDLE_MS) throw new BoardError('Ya hay una sesión del directorio en curso: termínala o detenla antes de convocar otra');
      await tx.boardSession.updateMany({
        where: { id: session.id, companyId, status: 'RUNNING' },
        data: { status: 'STOPPED', finishedAt: now, turnClaimedAt: null, lastError: 'Detenida por inactividad' },
      });
    }
    const used = await tx.boardSession.count({ where: countedWhere(companyId, now) });
    const limit = boardMonthlyQuota();
    if (used >= limit) throw new BoardError(`Se usó el cupo del mes: ${limit} sesiones del directorio. Se renueva el día 1`);
    const session = await tx.boardSession.create({
      data: {
        companyId,
        topic: parsed.topic,
        members,
        rounds: parsed.rounds,
        briefings: briefings as Prisma.InputJsonValue,
        provider: boardProviderLabel(),
        createdByUserId: userId,
      },
      select: { id: true },
    });
    return session;
  });
}

export interface AdvanceResult {
  /** `false` si otro pedido ya está haciendo este turno (no es un error: hay que esperar). */
  advanced: boolean;
  status: BoardSessionStatus;
  nextTurn: number;
  totalTurns: number;
}

/**
 * Hace el turno que sigue: una llamada al modelo y una intervención guardada.
 * El turno se reserva antes de llamar al modelo (sin transacción abierta
 * mientras espera) y se confirma solo si nadie lo hizo entretanto; el índice
 * único (sesión, turno) impide intervenciones repetidas. Si el modelo falla,
 * el turno se libera con el error para reintentarlo. Con el acta, los
 * acuerdos quedan como tareas por aprobar.
 */
export async function advanceBoardSession(
  companyId: string,
  sessionId: string,
  generate: BoardGenerate = generateBoardText,
  now = new Date(),
): Promise<AdvanceResult> {
  const session = await prisma.boardSession.findFirst({ where: { id: sessionId, companyId } });
  if (!session) throw new BoardError('No se encontró la sesión del directorio');
  const members = membersOf(session.members);
  const plan = boardTurnPlan(members, session.rounds);
  const state = (advanced: boolean, status: BoardSessionStatus = session.status, nextTurn = session.nextTurn): AdvanceResult => ({ advanced, status, nextTurn, totalTurns: plan.length });
  if (session.status !== 'RUNNING') return state(false);
  const turn = plan[session.nextTurn];
  if (!turn) throw new BoardError('La sesión no tiene más turnos');

  const claimed = await prisma.boardSession.updateMany({
    where: {
      id: sessionId,
      companyId,
      status: 'RUNNING',
      nextTurn: turn.turn,
      OR: [{ turnClaimedAt: null }, { turnClaimedAt: { lt: new Date(now.getTime() - BOARD_TURN_CLAIM_MS) } }],
    },
    data: { turnClaimedAt: now },
  });
  if (claimed.count === 0) return state(false);

  try {
    const [features, settings, previous] = await Promise.all([
      getCompanyFeatures(companyId),
      getCompanySettings(companyId),
      prisma.boardMessage.findMany({ where: { companyId, sessionId }, orderBy: { turn: 'asc' }, select: { member: true, round: true, content: true } }),
    ]);
    const prompt = buildTurnPrompt({
      topic: session.topic,
      turn,
      members,
      briefings: (session.briefings ?? {}) as Partial<Record<BoardMember, string>>,
      transcript: previous.filter((row) => isBoardMember(row.member)).map((row) => ({ member: row.member as BoardMember, round: row.round, content: row.content })),
      moduleGuard: agentModuleGuard(features),
      knowledge: KNOWLEDGE[turn.member],
      industry: INDUSTRY_LABELS[settings.industryType],
    });
    const text = (await generate(prompt.system, prompt.user, { json: turn.kind === 'minutes' })).trim();
    if (!text) throw new Error('El modelo no devolvió una intervención');
    const minutes = turn.kind === 'minutes' ? parseBoardMinutes(text, members) : null;
    const isLast = turn.turn === plan.length - 1;

    return await prisma.$transaction(async (tx) => {
      const moved = await tx.boardSession.updateMany({
        where: { id: sessionId, companyId, status: 'RUNNING', nextTurn: turn.turn },
        data: {
          nextTurn: turn.turn + 1,
          turnClaimedAt: null,
          lastError: null,
          ...(isLast ? { status: 'COMPLETED' as const, finishedAt: new Date(), ...(minutes ? { minutes: minutes as unknown as Prisma.InputJsonValue } : {}) } : {}),
        },
      });
      // Otro pedido hizo el turno (reserva vencida y retomada): no se guarda nada.
      if (moved.count === 0) return state(false);
      await tx.boardMessage.create({
        data: { companyId, sessionId, turn: turn.turn, round: turn.round, member: turn.member, content: minutes ? minutes.summary : text },
      });
      if (minutes) {
        await tx.agentTask.createMany({
          data: minutes.agreements.map((agreement, agreementIndex) => ({
            companyId,
            role: 'CEO' as const,
            title: agreement.title.slice(0, 160),
            description: `${agreement.detail}\nResponsable: ${BOARD_MEMBER_LABELS[agreement.owner]}${agreement.dueInDays ? ` · plazo sugerido: ${agreement.dueInDays} días` : ''}.`,
            requiresApproval: true,
            payload: { boardSessionId: sessionId, agreementIndex, owner: agreement.owner, dueInDays: agreement.dueInDays ?? null, topic: session.topic },
          })),
        });
      }
      return state(true, isLast ? 'COMPLETED' : 'RUNNING', turn.turn + 1);
    });
  } catch (error) {
    await prisma.boardSession.updateMany({
      where: { id: sessionId, companyId, status: 'RUNNING', nextTurn: turn.turn },
      // Lo que ve la persona: el motivo si es del directorio; el detalle técnico va a observabilidad.
      data: { turnClaimedAt: null, lastError: error instanceof BoardError ? error.message : 'El modelo no respondió en este turno' },
    });
    throw error;
  }
}

/** Detiene una sesión en curso: no se piden más turnos ni se escribe acta. */
export async function stopBoardSession(companyId: string, sessionId: string, now = new Date()): Promise<boolean> {
  const result = await prisma.boardSession.updateMany({
    where: { id: sessionId, companyId, status: 'RUNNING' },
    data: { status: 'STOPPED', finishedAt: now, turnClaimedAt: null },
  });
  return result.count > 0;
}

export async function listBoardSessions(companyId: string): Promise<BoardSessionListItem[]> {
  const rows = await prisma.boardSession.findMany({
    where: { companyId },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { id: true, topic: true, status: true, createdAt: true, _count: { select: { messages: true } } },
  });
  return rows.map((row) => ({ id: row.id, topic: row.topic, status: row.status, createdAt: row.createdAt, messageCount: row._count.messages }));
}

export async function getBoardSession(companyId: string, sessionId: string): Promise<BoardSessionView | null> {
  const session = await prisma.boardSession.findFirst({
    where: { id: sessionId, companyId },
    include: { messages: { orderBy: { turn: 'asc' } } },
  });
  if (!session) return null;
  const members = membersOf(session.members);
  const plan = boardTurnPlan(members, session.rounds);
  const next = session.status === 'RUNNING' ? plan[session.nextTurn] : undefined;
  const tasks = await prisma.agentTask.findMany({
    where: { companyId, role: 'CEO', payload: { path: ['boardSessionId'], equals: sessionId } },
    select: { id: true, title: true, status: true, payload: true },
  });
  // Cada tarea recuerda qué acuerdo del acta es (nacen juntas: la fecha no las ordena).
  const agreementTasks = tasks
    .map((task) => {
      const index = task.payload && typeof task.payload === 'object' && !Array.isArray(task.payload) ? task.payload.agreementIndex : undefined;
      return { id: task.id, title: task.title, status: task.status, index: typeof index === 'number' ? index : -1 };
    })
    .filter((task) => task.index >= 0)
    .sort((a, b) => a.index - b.index);
  return {
    id: session.id,
    topic: session.topic,
    status: session.status,
    rounds: session.rounds,
    members: members.map((key) => ({ key, label: BOARD_MEMBER_LABELS[key] })),
    totalTurns: plan.length,
    nextTurn: session.nextTurn,
    speaking: next ? { member: next.member, label: BOARD_MEMBER_LABELS[next.member] } : null,
    messages: session.messages
      .filter((message) => isBoardMember(message.member))
      .map((message) => ({
        turn: message.turn,
        round: message.round,
        member: message.member as BoardMember,
        label: BOARD_MEMBER_LABELS[message.member as BoardMember],
        content: message.content,
        createdAt: message.createdAt,
      })),
    minutes: readStoredMinutes(session.minutes),
    agreementTasks,
    lastError: session.lastError,
    paidModel: (session.provider ?? '').startsWith('gemini-pago:'),
    createdAt: session.createdAt,
    finishedAt: session.finishedAt,
  };
}
