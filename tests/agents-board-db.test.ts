/**
 * Directorio IA contra PostgreSQL real, con el modelo reemplazado por una
 * función de prueba. Solo se habilita sobre una base LOCAL desechable
 * terminada en `_test`; nunca usa la DATABASE_URL del .env (producción).
 *
 * WAREHOUSE_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/erp_test \
 *   npx jest tests/agents-board-db.test.ts --runInBand
 */
import type { PrismaClient } from '@prisma/client';
import type { BoardGenerate } from '@/modules/agents/board/llm';

const TEST_URL = process.env.WAREHOUSE_TEST_DATABASE_URL;
const safeDatabase = (url: string | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)
      && /_test$/.test(parsed.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
};
const describeDb = safeDatabase(TEST_URL) ? describe : describe.skip;

// guards → session → jose (ESM): el servicio solo usa getCompanyFeatures, que lee la base.
jest.mock('jose', () => ({ jwtVerify: jest.fn(), SignJWT: jest.fn() }));

jest.setTimeout(60_000);

const MINUTES = JSON.stringify({
  summary: 'Se acordó atacar las mermas de verdulería con la cadena de frío y precios de liquidación.',
  agreements: [
    { title: 'Revisar la cadena de frío', detail: 'Medir temperatura dos veces al día.', owner: 'LOGISTICA', dueInDays: 14 },
    { title: 'Liquidar a las 18:00', detail: 'Rebaja de 30% en lo que vence mañana.', owner: 'COMERCIAL' },
  ],
  disagreements: ['Cuánto bajar las compras de fin de semana'],
  risks: ['Quiebre de stock el sábado'],
});

/** Modelo de prueba: responde según el turno y anota cada llamada. */
function fakeModel() {
  const calls: { system: string; user: string; json: boolean }[] = [];
  const generate: BoardGenerate = async (system, user, options) => {
    calls.push({ system, user, json: Boolean(options?.json) });
    return options?.json ? `Acta:\n${MINUTES}` : `Intervención ${calls.length}: propongo medir antes de decidir.`;
  };
  return { calls, generate };
}

describeDb('Directorio IA contra PostgreSQL', () => {
  let prisma: PrismaClient;
  let board: typeof import('@/modules/agents/board/board.service');
  let core: typeof import('@/modules/agents/board/core');
  const companyIds: string[] = [];
  const run = Math.random().toString(36).slice(2, 10);
  let fixtureIndex = 0;
  const previousQuota = process.env.BOARD_MONTHLY_SESSIONS;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    (process.env as Record<string, string>).NODE_ENV = 'production';
    delete process.env.BOARD_MONTHLY_SESSIONS;
    ({ prisma } = await import('@/lib/prisma'));
    board = await import('@/modules/agents/board/board.service');
    core = await import('@/modules/agents/board/core');
  });

  afterAll(async () => {
    if (previousQuota === undefined) delete process.env.BOARD_MONTHLY_SESSIONS;
    else process.env.BOARD_MONTHLY_SESSIONS = previousQuota;
    if (!prisma) return;
    try {
      await prisma.$transaction(async (tx) => {
        for (const companyId of companyIds) {
          await tx.agentTask.deleteMany({ where: { companyId } });
          await tx.boardMessage.deleteMany({ where: { companyId } });
          await tx.boardSession.deleteMany({ where: { companyId } });
          await tx.warehouse.deleteMany({ where: { companyId } });
          await tx.user.deleteMany({ where: { companyId } });
          await tx.company.deleteMany({ where: { id: companyId } });
        }
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  async function fixture(features: { hasPos?: boolean; hasInventory?: boolean; hasTreasury?: boolean } = { hasPos: true, hasInventory: true, hasTreasury: true }) {
    const key = `${run}-${++fixtureIndex}`;
    const company = await prisma.company.create({
      data: {
        rut: `board-${key}`,
        businessName: `Directorio prueba ${key}`,
        features: {
          create: {
            hasCrm: true,
            hasAiBoard: true,
            hasPos: features.hasPos ?? false,
            hasInventory: features.hasInventory ?? false,
            hasTreasury: features.hasTreasury ?? false,
            hasDteBilling: false,
          },
        },
        settings: { create: {} },
      },
    });
    companyIds.push(company.id);
    await prisma.warehouse.create({ data: { companyId: company.id, name: 'Sala de ventas', code: 'SALA', isDefault: true } });
    const user = await prisma.user.create({
      data: { companyId: company.id, email: `board-${key}@test.cl`, name: 'Dueña', role: 'OWNER', passwordHash: 'test-not-a-real-password' },
    });
    return { companyId: company.id, userId: user.id };
  }

  it('una sesión completa: cada gerente habla en su turno, el acta queda guardada y sus acuerdos por aprobar', async () => {
    const f = await fixture();
    const { id } = await board.startBoardSession(f.companyId, f.userId, { topic: 'Cómo bajamos las mermas de verdulería', rounds: 1 });
    const stored = await prisma.boardSession.findFirstOrThrow({ where: { id, companyId: f.companyId } });
    expect(stored.members).toEqual(['GERENTE_GENERAL', 'FINANZAS', 'OPERACIONES', 'LOGISTICA', 'COMERCIAL']);
    // Antecedentes congelados por área; el gerente general no tiene los suyos.
    const briefings = stored.briefings as Record<string, string>;
    expect(Object.keys(briefings).sort()).toEqual(['COMERCIAL', 'FINANZAS', 'LOGISTICA', 'OPERACIONES']);
    expect(briefings.LOGISTICA).toContain('Bodegas o locales: 1');

    const model = fakeModel();
    // Apertura + 4 áreas en una ronda + acta.
    const totalTurns = core.boardTurnPlan(core.BOARD_MEMBERS, 1).length;
    expect(totalTurns).toBe(6);
    for (let turn = 0; turn < totalTurns; turn++) {
      const result = await board.advanceBoardSession(f.companyId, id, model.generate);
      expect(result).toMatchObject({ advanced: true, nextTurn: turn + 1, totalTurns });
    }
    // Solo el acta se pide en JSON; cada turno ve lo dicho antes.
    expect(model.calls.map((call) => call.json)).toEqual([false, false, false, false, false, true]);
    expect(model.calls[2]!.user).toContain('Intervención 2');

    const view = await board.getBoardSession(f.companyId, id);
    expect(view).toMatchObject({ status: 'COMPLETED', nextTurn: 6, totalTurns: 6, speaking: null, lastError: null });
    expect(view!.messages.map((message) => [message.turn, message.member])).toEqual([
      [0, 'GERENTE_GENERAL'],
      [1, 'FINANZAS'],
      [2, 'OPERACIONES'],
      [3, 'LOGISTICA'],
      [4, 'COMERCIAL'],
      [5, 'GERENTE_GENERAL'],
    ]);
    expect(view!.minutes!.agreements.map((agreement) => agreement.owner)).toEqual(['LOGISTICA', 'COMERCIAL']);
    expect(view!.agreementTasks.map((task) => [task.index, task.title, task.status])).toEqual([
      [0, 'Revisar la cadena de frío', 'PENDING'],
      [1, 'Liquidar a las 18:00', 'PENDING'],
    ]);
    const tasks = await prisma.agentTask.findMany({ where: { companyId: f.companyId } });
    expect(tasks).toHaveLength(2);
    expect(tasks.every((task) => task.requiresApproval && task.role === 'CEO')).toBe(true);

    // Terminada, no se piden más turnos ni se llama al modelo.
    const calls = model.calls.length;
    expect(await board.advanceBoardSession(f.companyId, id, model.generate)).toMatchObject({ advanced: false, status: 'COMPLETED' });
    expect(model.calls).toHaveLength(calls);
  });

  it('un turno reservado por otro pedido no se repite; una reserva vencida se retoma', async () => {
    const f = await fixture();
    const { id } = await board.startBoardSession(f.companyId, f.userId, { topic: 'Ordenar las compras de fin de mes', rounds: 1 });
    const now = new Date();
    await prisma.boardSession.updateMany({ where: { id, companyId: f.companyId }, data: { turnClaimedAt: now } });
    const model = fakeModel();
    expect(await board.advanceBoardSession(f.companyId, id, model.generate, now)).toMatchObject({ advanced: false, status: 'RUNNING', nextTurn: 0 });
    expect(model.calls).toHaveLength(0);

    const later = new Date(now.getTime() + core.BOARD_TURN_CLAIM_MS + 1_000);
    expect(await board.advanceBoardSession(f.companyId, id, model.generate, later)).toMatchObject({ advanced: true, nextTurn: 1 });
    expect(await prisma.boardMessage.count({ where: { companyId: f.companyId, sessionId: id } })).toBe(1);
  });

  it('dos pedidos simultáneos del mismo turno dejan una sola intervención', async () => {
    const f = await fixture();
    const { id } = await board.startBoardSession(f.companyId, f.userId, { topic: 'Ordenar las compras de fin de mes', rounds: 1 });
    const model = fakeModel();
    const results = await Promise.all([board.advanceBoardSession(f.companyId, id, model.generate), board.advanceBoardSession(f.companyId, id, model.generate)]);
    expect(results.filter((result) => result.advanced)).toHaveLength(1);
    expect(await prisma.boardMessage.count({ where: { companyId: f.companyId, sessionId: id } })).toBe(1);
  });

  it('si el modelo falla o el acta sale ilegible, el turno se libera con el motivo y se puede reintentar', async () => {
    const f = await fixture({ hasTreasury: true });
    const { id } = await board.startBoardSession(f.companyId, f.userId, { topic: 'Cómo pagamos a proveedores este mes', rounds: 1 });
    const failing: BoardGenerate = async () => {
      throw new Error('503 del proveedor');
    };
    await expect(board.advanceBoardSession(f.companyId, id, failing)).rejects.toThrow('503 del proveedor');
    let row = await prisma.boardSession.findFirstOrThrow({ where: { id, companyId: f.companyId } });
    expect(row).toMatchObject({ status: 'RUNNING', nextTurn: 0, turnClaimedAt: null, lastError: 'El modelo no respondió en este turno' });

    const model = fakeModel();
    await board.advanceBoardSession(f.companyId, id, model.generate); // apertura
    await board.advanceBoardSession(f.companyId, id, model.generate); // finanzas
    const garbled: BoardGenerate = async () => 'No pude redactar el acta.';
    await expect(board.advanceBoardSession(f.companyId, id, garbled)).rejects.toThrow(core.BoardError);
    row = await prisma.boardSession.findFirstOrThrow({ where: { id, companyId: f.companyId } });
    expect(row).toMatchObject({ status: 'RUNNING', nextTurn: 2, lastError: 'El acta no vino en el formato esperado', minutes: null });
    expect(await prisma.agentTask.count({ where: { companyId: f.companyId } })).toBe(0);

    expect(await board.advanceBoardSession(f.companyId, id, model.generate)).toMatchObject({ advanced: true, status: 'COMPLETED' });
    row = await prisma.boardSession.findFirstOrThrow({ where: { id, companyId: f.companyId } });
    expect(row.lastError).toBeNull();
  });

  it('una sesión a la vez: otra en curso se rechaza; abandonada 30 minutos, se detiene sola', async () => {
    const f = await fixture();
    const first = await board.startBoardSession(f.companyId, f.userId, { topic: 'Precios de la panadería', rounds: 1 });
    await expect(board.startBoardSession(f.companyId, f.userId, { topic: 'Horario de reposición', rounds: 1 })).rejects.toThrow(/en curso/);

    const later = new Date(Date.now() + core.BOARD_IDLE_MS + 60_000);
    const second = await board.startBoardSession(f.companyId, f.userId, { topic: 'Horario de reposición', rounds: 1 }, later);
    const old = await prisma.boardSession.findFirstOrThrow({ where: { id: first.id, companyId: f.companyId } });
    expect(old).toMatchObject({ status: 'STOPPED', lastError: 'Detenida por inactividad' });
    expect(second.id).not.toBe(first.id);
  });

  it('el cupo del mes se respeta; una sesión detenida antes de que alguien hable no cuenta', async () => {
    process.env.BOARD_MONTHLY_SESSIONS = '2';
    try {
      const f = await fixture();
      const model = fakeModel();
      const a = await board.startBoardSession(f.companyId, f.userId, { topic: 'Tema número uno del mes', rounds: 1 });
      expect(await board.stopBoardSession(f.companyId, a.id)).toBe(true);
      expect(await board.getBoardQuota(f.companyId)).toEqual({ used: 0, limit: 2 });

      const b = await board.startBoardSession(f.companyId, f.userId, { topic: 'Tema número dos del mes', rounds: 1 });
      await board.advanceBoardSession(f.companyId, b.id, model.generate);
      expect(await board.stopBoardSession(f.companyId, b.id)).toBe(true);
      expect(await board.stopBoardSession(f.companyId, b.id)).toBe(false);

      const c = await board.startBoardSession(f.companyId, f.userId, { topic: 'Tema número tres del mes', rounds: 1 });
      expect(await board.getBoardQuota(f.companyId)).toEqual({ used: 2, limit: 2 });
      await board.advanceBoardSession(f.companyId, c.id, model.generate);
      await board.stopBoardSession(f.companyId, c.id);
      await expect(board.startBoardSession(f.companyId, f.userId, { topic: 'Tema número cuatro del mes', rounds: 1 })).rejects.toThrow(/cupo del mes/);
    } finally {
      delete process.env.BOARD_MONTHLY_SESSIONS;
    }
  });

  it('una empresa no ve, no avanza ni detiene la sesión de otra', async () => {
    const owner = await fixture();
    const other = await fixture();
    const { id } = await board.startBoardSession(owner.companyId, owner.userId, { topic: 'Estrategia de la temporada', rounds: 1 });
    const model = fakeModel();
    expect(await board.getBoardSession(other.companyId, id)).toBeNull();
    await expect(board.advanceBoardSession(other.companyId, id, model.generate)).rejects.toThrow('No se encontró la sesión del directorio');
    expect(await board.stopBoardSession(other.companyId, id)).toBe(false);
    expect(await board.listBoardSessions(other.companyId)).toEqual([]);
    expect(model.calls).toHaveLength(0);
    expect((await prisma.boardSession.findFirstOrThrow({ where: { id, companyId: owner.companyId } })).status).toBe('RUNNING');
  });

  it('sin áreas con datos no se puede convocar', async () => {
    const f = await fixture({});
    await expect(board.startBoardSession(f.companyId, f.userId, { topic: 'Estrategia de la temporada', rounds: 1 })).rejects.toThrow(/al menos un gerente/);
  });
});
