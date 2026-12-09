import { MODULE_KEYS, type CompanyFeatureFlags } from '@/lib/auth/modules';
import {
  BOARD_CHAIR,
  BoardError,
  boardMonthStart,
  boardMonthlyQuota,
  boardStartSchema,
  boardTurnPlan,
  buildTurnPrompt,
  DEFAULT_BOARD_MONTHLY_SESSIONS,
  parseBoardMinutes,
  readStoredMinutes,
  visibleBoardMembers,
} from '@/modules/agents/board/core';

const NONE = Object.fromEntries(MODULE_KEYS.map((key) => [key, false])) as CompanyFeatureFlags;
const features = (overrides: Partial<CompanyFeatureFlags>): CompanyFeatureFlags => ({ ...NONE, ...overrides });

describe('Directorio IA: quiénes se sientan', () => {
  it('un supermercado con caja e inventario tiene los cinco gerentes, con el general primero', () => {
    expect(visibleBoardMembers(features({ hasPos: true, hasInventory: true }))).toEqual(['GERENTE_GENERAL', 'FINANZAS', 'OPERACIONES', 'LOGISTICA', 'COMERCIAL']);
  });

  it('sin inventario no hay operaciones ni logística: no tendrían datos', () => {
    expect(visibleBoardMembers(features({ hasDteBilling: true }))).toEqual(['GERENTE_GENERAL', 'FINANZAS', 'COMERCIAL']);
  });

  it('solo tesorería: el general y finanzas', () => {
    expect(visibleBoardMembers(features({ hasTreasury: true }))).toEqual(['GERENTE_GENERAL', 'FINANZAS']);
  });

  it('sin ninguna área con datos no hay directorio (ni siquiera el gerente general solo)', () => {
    expect(visibleBoardMembers(features({}))).toEqual([]);
  });
});

describe('Directorio IA: orden de los turnos', () => {
  const members = ['GERENTE_GENERAL', 'FINANZAS', 'OPERACIONES'] as const;

  it('abre el general, cada ronda hablan las áreas y cierra el general con el acta', () => {
    const plan = boardTurnPlan(members, 2);
    expect(plan.map((turn) => [turn.turn, turn.round, turn.member, turn.kind])).toEqual([
      [0, 0, 'GERENTE_GENERAL', 'opening'],
      [1, 1, 'FINANZAS', 'statement'],
      [2, 1, 'OPERACIONES', 'statement'],
      [3, 2, 'FINANZAS', 'statement'],
      [4, 2, 'OPERACIONES', 'statement'],
      [5, 3, 'GERENTE_GENERAL', 'minutes'],
    ]);
  });

  it('sin áreas no hay plan', () => {
    expect(boardTurnPlan(['GERENTE_GENERAL'], 2)).toEqual([]);
    expect(boardTurnPlan([], 2)).toEqual([]);
  });
});

describe('Directorio IA: lo que escribe la persona', () => {
  it('exige un tema de al menos 10 caracteres y rondas entre 1 y 3 (2 por defecto)', () => {
    expect(boardStartSchema.safeParse({ topic: 'corto' }).success).toBe(false);
    expect(boardStartSchema.parse({ topic: '  Bajar las mermas de verdulería  ' })).toEqual({ topic: 'Bajar las mermas de verdulería', rounds: 2 });
    expect(boardStartSchema.safeParse({ topic: 'Bajar las mermas de verdulería', rounds: 4 }).success).toBe(false);
    expect(boardStartSchema.safeParse({ topic: 'Bajar las mermas de verdulería', rounds: 0 }).success).toBe(false);
    expect(boardStartSchema.safeParse({ topic: 'x'.repeat(1501) }).success).toBe(false);
  });
});

describe('Directorio IA: el acta', () => {
  const members = ['GERENTE_GENERAL', 'FINANZAS', 'LOGISTICA'] as const;
  const minutes = {
    summary: 'Se acordó revisar la cadena de frío.',
    agreements: [
      { title: 'Revisar la cadena de frío', detail: 'Medir temperatura dos veces al día.', owner: 'logistica', dueInDays: 14 },
      { title: 'Precio de liquidación', detail: 'Rebajar a las 18:00.', owner: 'COMERCIAL' },
    ],
    disagreements: [],
    risks: ['Quiebre de stock el fin de semana'],
  };

  it('lee el JSON aunque venga envuelto en texto o en un bloque de código', () => {
    const parsed = parseBoardMinutes(`Aquí va el acta:\n\`\`\`json\n${JSON.stringify(minutes)}\n\`\`\``, members);
    expect(parsed.summary).toBe('Se acordó revisar la cadena de frío.');
    expect(parsed.agreements[0]).toEqual({ title: 'Revisar la cadena de frío', detail: 'Medir temperatura dos veces al día.', owner: 'LOGISTICA', dueInDays: 14 });
    expect(parsed.risks).toEqual(['Quiebre de stock el fin de semana']);
  });

  it('un responsable que no estuvo en la sesión queda a cargo del gerente general', () => {
    const parsed = parseBoardMinutes(JSON.stringify(minutes), members);
    expect(parsed.agreements[1]!.owner).toBe(BOARD_CHAIR);
    expect(parsed.agreements[1]).not.toHaveProperty('dueInDays');
  });

  it('sin acuerdos, sin resumen o sin JSON no hay acta', () => {
    expect(() => parseBoardMinutes('Conversamos mucho.', members)).toThrow(BoardError);
    expect(() => parseBoardMinutes('{"summary": "x"', members)).toThrow(BoardError);
    expect(() => parseBoardMinutes(JSON.stringify({ ...minutes, agreements: [] }), members)).toThrow(BoardError);
    expect(() => parseBoardMinutes(JSON.stringify({ ...minutes, summary: '' }), members)).toThrow(BoardError);
  });

  it('más de 6 acuerdos se rechaza: el acta es para decidir, no una lista', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ title: `A${i}`, detail: 'd', owner: 'FINANZAS' }));
    expect(() => parseBoardMinutes(JSON.stringify({ ...minutes, agreements: many }), members)).toThrow(BoardError);
  });

  it('un acta guardada se relee; un valor que no calza da null', () => {
    const stored = parseBoardMinutes(JSON.stringify(minutes), members);
    expect(readStoredMinutes(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    expect(readStoredMinutes(null)).toBeNull();
    expect(readStoredMinutes({ summary: 'sin acuerdos' })).toBeNull();
  });
});

describe('Directorio IA: cupo y mes', () => {
  it('el cupo sale de BOARD_MONTHLY_SESSIONS; un valor inválido usa el de por defecto', () => {
    expect(boardMonthlyQuota({})).toBe(DEFAULT_BOARD_MONTHLY_SESSIONS);
    expect(boardMonthlyQuota({ BOARD_MONTHLY_SESSIONS: '5' })).toBe(5);
    expect(boardMonthlyQuota({ BOARD_MONTHLY_SESSIONS: '0' })).toBe(0);
    expect(boardMonthlyQuota({ BOARD_MONTHLY_SESSIONS: '-1' })).toBe(DEFAULT_BOARD_MONTHLY_SESSIONS);
    expect(boardMonthlyQuota({ BOARD_MONTHLY_SESSIONS: '2.5' })).toBe(DEFAULT_BOARD_MONTHLY_SESSIONS);
  });

  it('el mes es el de Santiago: la noche del 31 en Chile sigue siendo ese mes', () => {
    // 1 de diciembre 02:00 UTC = 30 de noviembre 23:00 en Santiago (verano, UTC-3).
    expect(boardMonthStart(new Date('2026-12-01T02:00:00Z')).toISOString()).toBe('2026-11-01T03:00:00.000Z');
    expect(boardMonthStart(new Date('2026-12-01T04:00:00Z')).toISOString()).toBe('2026-12-01T03:00:00.000Z');
  });
});

describe('Directorio IA: lo que se le pide al modelo', () => {
  const members = ['GERENTE_GENERAL', 'FINANZAS', 'LOGISTICA'] as const;
  const plan = boardTurnPlan(members, 1);
  const base = {
    topic: 'Bajar las mermas de verdulería',
    members,
    briefings: { FINANZAS: 'Ventas 30 días: $10.000.000', LOGISTICA: 'Órdenes abiertas: 3' },
    moduleGuard: 'La empresa usa: inventario y caja.',
  };

  it('la apertura ve los antecedentes de todas las áreas', () => {
    const prompt = buildTurnPrompt({ ...base, turn: plan[0]!, transcript: [] });
    expect(prompt.system).toContain('Eres el Gerente general');
    expect(prompt.user).toContain('Ventas 30 días: $10.000.000');
    expect(prompt.user).toContain('Órdenes abiertas: 3');
    expect(prompt.user).toContain('Bajar las mermas de verdulería');
  });

  it('un gerente de área ve sus antecedentes y lo dicho, y se le prohíbe inventar cifras y nombrar clientes', () => {
    const prompt = buildTurnPrompt({ ...base, turn: plan[2]!, transcript: [{ member: 'FINANZAS', round: 1, content: 'Propongo bajar compras.' }] });
    expect(prompt.system).toMatch(/nunca inventes cifras/);
    expect(prompt.system).toMatch(/No escribas nombres de clientes/);
    expect(prompt.user).toContain('Órdenes abiertas: 3');
    expect(prompt.user).not.toContain('Ventas 30 días');
    expect(prompt.user).toContain('Propongo bajar compras.');
  });

  it('el acta pide JSON con las claves de los presentes', () => {
    const prompt = buildTurnPrompt({ ...base, turn: plan[plan.length - 1]!, transcript: [] });
    expect(prompt.user).toContain('"agreements"');
    expect(prompt.user).toContain('GERENTE_GENERAL');
    expect(prompt.user).toContain('LOGISTICA');
    expect(prompt.user).not.toContain('COMERCIAL');
  });
});
