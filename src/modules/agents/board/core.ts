import { z } from 'zod';
import type { CompanyFeatureFlags } from '@/lib/auth/modules';
import { santiagoDateParts, santiagoMidnightUtc } from '@/lib/chile/timezone';
import { agentDataScope } from '../constants';

/**
 * Directorio IA: lógica pura (sin Prisma ni red) para poder probarla.
 *
 * Una sesión es una lista fija de turnos que sale de los integrantes y las
 * rondas (`boardTurnPlan`): el gerente general abre, cada gerente habla una
 * vez por ronda —en la segunda y siguientes responde a los demás— y el
 * gerente general cierra con el acta en JSON (`parseBoardMinutes`).
 */

/** Error con un mensaje pensado para la persona (cupo, sesión en curso, acta ilegible). */
export class BoardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoardError';
  }
}

export const BOARD_MEMBERS = ['GERENTE_GENERAL', 'FINANZAS', 'OPERACIONES', 'LOGISTICA', 'COMERCIAL'] as const;
export type BoardMember = (typeof BOARD_MEMBERS)[number];

export const BOARD_CHAIR: BoardMember = 'GERENTE_GENERAL';

export const BOARD_MEMBER_LABELS: Record<BoardMember, string> = {
  GERENTE_GENERAL: 'Gerente general',
  FINANZAS: 'Gerente de finanzas',
  OPERACIONES: 'Gerente de operaciones',
  LOGISTICA: 'Gerente de logística',
  COMERCIAL: 'Gerente comercial',
};

/** De qué se ocupa cada uno: va en su instrucción y en la pantalla. */
export const BOARD_MEMBER_FOCUS: Record<BoardMember, string> = {
  GERENTE_GENERAL: 'preside, ordena la discusión y decide qué se propone aprobar',
  FINANZAS: 'caja, márgenes, cuentas por cobrar y por pagar',
  OPERACIONES: 'inventario en bodega y sala: quiebres, sobre-stock, productos sin rotación y mermas',
  LOGISTICA: 'abastecimiento: órdenes de compra, recepciones atrasadas, proveedores y traspasos entre bodegas',
  COMERCIAL: 'ventas, ticket promedio, productos que más venden y canales',
};

export const MIN_BOARD_ROUNDS = 1;
export const MAX_BOARD_ROUNDS = 3;
export const DEFAULT_BOARD_ROUNDS = 2;
/** Sesiones por empresa y mes calendario (Santiago) si no se define `BOARD_MONTHLY_SESSIONS`. */
export const DEFAULT_BOARD_MONTHLY_SESSIONS = 20;
/** Un turno reservado hace más que esto se da por abandonado (la función que lo pidió murió). */
export const BOARD_TURN_CLAIM_MS = 90_000;
/** Una sesión sin actividad por más que esto se detiene al convocar otra. */
export const BOARD_IDLE_MS = 30 * 60_000;

/**
 * Quién se sienta en el directorio según los módulos de la empresa: un gerente
 * sin datos que mirar solo hablaría de algo que la empresa no usa. Sin ningún
 * gerente de área no hay sesión (lista vacía).
 */
export function visibleBoardMembers(features: CompanyFeatureFlags): BoardMember[] {
  const scope = agentDataScope(features);
  const areas: BoardMember[] = [];
  if (scope.sales || scope.treasury) areas.push('FINANZAS');
  if (scope.inventory) areas.push('OPERACIONES', 'LOGISTICA');
  if (scope.sales) areas.push('COMERCIAL');
  return areas.length > 0 ? [BOARD_CHAIR, ...areas] : [];
}

export type BoardTurnKind = 'opening' | 'statement' | 'minutes';

export interface BoardTurn {
  turn: number;
  /** 0 = apertura; 1..rondas = intervenciones; rondas + 1 = acta. */
  round: number;
  member: BoardMember;
  kind: BoardTurnKind;
}

/** Orden completo de la sesión. El primer integrante preside. */
export function boardTurnPlan(members: readonly BoardMember[], rounds: number): BoardTurn[] {
  const [chair, ...areas] = members;
  if (!chair || areas.length === 0) return [];
  const plan: BoardTurn[] = [{ turn: 0, round: 0, member: chair, kind: 'opening' }];
  for (let round = 1; round <= rounds; round++) {
    for (const member of areas) plan.push({ turn: plan.length, round, member, kind: 'statement' });
  }
  plan.push({ turn: plan.length, round: rounds + 1, member: chair, kind: 'minutes' });
  return plan;
}

export function isBoardMember(value: string): value is BoardMember {
  return (BOARD_MEMBERS as readonly string[]).includes(value);
}

export const boardStartSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(10, 'Describe el tema en al menos una frase (10 caracteres)')
    .max(1500, 'El tema es muy largo: resúmelo en hasta 1.500 caracteres'),
  rounds: z.number().int().min(MIN_BOARD_ROUNDS).max(MAX_BOARD_ROUNDS).default(DEFAULT_BOARD_ROUNDS),
});

export type BoardStartInput = z.input<typeof boardStartSchema>;

const optionalDays = z.preprocess(
  (value) => (value === null || value === '' ? undefined : value),
  z.coerce.number().int().min(1).max(365).optional(),
);

const minutesSchema = z.object({
  summary: z.string().trim().min(1).max(3000),
  agreements: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        detail: z.string().trim().min(1).max(1200),
        owner: z.string().trim().default(BOARD_CHAIR),
        dueInDays: optionalDays,
      }),
    )
    .min(1)
    .max(6),
  disagreements: z.array(z.string().trim().min(1).max(800)).max(6).default([]),
  risks: z.array(z.string().trim().min(1).max(800)).max(6).default([]),
});

export interface BoardAgreement {
  title: string;
  detail: string;
  owner: BoardMember;
  dueInDays?: number;
}

export interface BoardMinutes {
  summary: string;
  agreements: BoardAgreement[];
  disagreements: string[];
  risks: string[];
}

/**
 * Lee el acta que escribió el modelo: acepta el JSON solo o envuelto en texto
 * o en un bloque de código. Un responsable que no está en la sesión queda a
 * cargo del gerente general. Lanza si no hay un acta válida.
 */
export function parseBoardMinutes(text: string, members: readonly BoardMember[]): BoardMinutes {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new BoardError('El acta no vino en el formato esperado');
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new BoardError('El acta no vino en el formato esperado');
  }
  const parsed = minutesSchema.safeParse(raw);
  if (!parsed.success) throw new BoardError('El acta no trae un resumen y al menos un acuerdo');
  const chair = members[0] ?? BOARD_CHAIR;
  return {
    summary: parsed.data.summary,
    agreements: parsed.data.agreements.map((agreement) => {
      const owner = agreement.owner.toUpperCase();
      return {
        title: agreement.title,
        detail: agreement.detail,
        owner: isBoardMember(owner) && members.includes(owner) ? owner : chair,
        ...(agreement.dueInDays ? { dueInDays: agreement.dueInDays } : {}),
      };
    }),
    disagreements: parsed.data.disagreements,
    risks: parsed.data.risks,
  };
}

/** Lee un acta guardada (JSON de la base); `null` si no hay o no calza. */
export function readStoredMinutes(value: unknown): BoardMinutes | null {
  if (!value || typeof value !== 'object') return null;
  try {
    return parseBoardMinutes(JSON.stringify(value), BOARD_MEMBERS);
  } catch {
    return null;
  }
}

/** Cupo mensual: `BOARD_MONTHLY_SESSIONS` (entero ≥ 0) o el valor por defecto. */
export function boardMonthlyQuota(env: Record<string, string | undefined> = process.env): number {
  const raw = env.BOARD_MONTHLY_SESSIONS?.trim();
  if (!raw) return DEFAULT_BOARD_MONTHLY_SESSIONS;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_BOARD_MONTHLY_SESSIONS;
}

/** Inicio del mes calendario de Santiago que contiene `now`, en UTC. */
export function boardMonthStart(now: Date): Date {
  const { year, month } = santiagoDateParts(now);
  return santiagoMidnightUtc(year, month, 1);
}

export interface TranscriptEntry {
  member: BoardMember;
  round: number;
  content: string;
}

export interface TurnPromptInput {
  topic: string;
  turn: BoardTurn;
  members: readonly BoardMember[];
  /** Antecedentes por integrante (texto ya armado con datos reales). */
  briefings: Partial<Record<BoardMember, string>>;
  transcript: readonly TranscriptEntry[];
  /** Línea de `agentModuleGuard`: qué módulos usa la empresa. */
  moduleGuard: string;
  /** Criterios profesionales del rol (bases de conocimiento de los agentes). */
  knowledge?: string;
  /** Rubro declarado de la empresa (Perfil de Empresa), si se conoce. */
  industry?: string;
}

const RULES = [
  'Reglas:',
  '- Usa SOLO las cifras de tus antecedentes o las que otro gerente citó de los suyos. Si falta un dato, dilo y propone cómo conseguirlo: nunca inventes cifras, productos, proveedores ni plazos.',
  '- No escribas nombres de clientes ni otros datos personales.',
  '- Habla en primera persona, en español de Chile, en tono profesional y directo, como en una reunión real. Dirígete a tus colegas por su cargo.',
  '- Si no estás de acuerdo con otro gerente, dilo y explica por qué con tus datos.',
  '- Nada de lo que se acuerde se ejecuta solo: los acuerdos quedan para que una persona de la empresa los apruebe.',
].join('\n');

function transcriptText(transcript: readonly TranscriptEntry[]): string {
  if (transcript.length === 0) return '(Todavía no habla nadie.)';
  return transcript.map((entry) => `${BOARD_MEMBER_LABELS[entry.member]}: ${entry.content}`).join('\n\n');
}

function briefingText(member: BoardMember, briefings: TurnPromptInput['briefings']): string {
  return briefings[member]?.trim() || 'Sin antecedentes con datos para tu área en este momento.';
}

/** Instrucción y mensaje de un turno. */
export function buildTurnPrompt(input: TurnPromptInput): { system: string; user: string } {
  const { turn, members, topic } = input;
  const areas = members.filter((member) => member !== turn.member);
  const system = [
    `Eres el ${BOARD_MEMBER_LABELS[turn.member]} virtual de una empresa${input.industry ? ` del rubro ${input.industry}` : ''} en una sesión de directorio con: ${areas.map((member) => BOARD_MEMBER_LABELS[member]).join(', ')}.`,
    `Tu foco: ${BOARD_MEMBER_FOCUS[turn.member]}.`,
    input.moduleGuard,
    input.knowledge ? `\n${input.knowledge}` : '',
    '',
    RULES,
  ].join('\n');

  const header = `Tema de la sesión (lo planteó una persona de la empresa): «${topic}»`;
  if (turn.kind === 'opening') {
    const all = members.map((member) => `${BOARD_MEMBER_LABELS[member]}:\n${briefingText(member, input.briefings)}`).join('\n\n');
    return {
      system,
      user: [
        header,
        '',
        'Antecedentes de cada área (datos reales de la empresa):',
        all,
        '',
        `Abre la sesión en no más de 120 palabras: plantea el objetivo y haz UNA pregunta concreta a cada uno (${areas.map((member) => BOARD_MEMBER_LABELS[member]).join(', ')}).`,
      ].join('\n'),
    };
  }

  if (turn.kind === 'statement') {
    const ask =
      turn.round === 1
        ? 'Responde la pregunta del gerente general y da tu posición sobre el tema desde tu área, con 1 a 3 propuestas concretas apoyadas en tus cifras. Máximo 170 palabras.'
        : 'Responde a tus colegas: qué propuestas apoyas, cuáles objetas y por qué, y ajusta la tuya. No repitas lo que ya dijiste. Máximo 150 palabras.';
    return {
      system,
      user: [header, '', 'Tus antecedentes (datos reales de la empresa):', briefingText(turn.member, input.briefings), '', 'Lo dicho en la sesión hasta ahora:', transcriptText(input.transcript), '', ask].join('\n'),
    };
  }

  const keys = members.map((member) => `${member} (${BOARD_MEMBER_LABELS[member]})`).join(', ');
  return {
    system,
    user: [
      header,
      '',
      'Lo dicho en la sesión:',
      transcriptText(input.transcript),
      '',
      'Cierra la sesión redactando el acta. Devuelve SOLO un objeto JSON, sin texto antes ni después, con esta forma:',
      '{"summary": "resumen de la discusión en 3 a 6 frases", "agreements": [{"title": "acuerdo corto", "detail": "qué se hará y cómo se medirá", "owner": "CLAVE", "dueInDays": 14}], "disagreements": ["punto en que no hubo acuerdo"], "risks": ["riesgo a vigilar"]}',
      `Entre 1 y 6 acuerdos, solo de lo que se conversó. "owner" es la clave del responsable, una de: ${keys}. "dueInDays" es opcional.`,
    ].join('\n'),
  };
}
