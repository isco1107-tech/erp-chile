/**
 * Sesión única por usuario: una licencia no se traspasa, así que cada persona
 * solo puede tener UN dispositivo activo (gana el último inicio de sesión).
 *
 * Tres capas, cada una con su prueba:
 *  1. `recordSession` cierra las demás sesiones en la misma transacción que crea
 *     la nueva, con la fila del usuario bloqueada.
 *  2. La base tiene un índice único parcial (migración) como última barrera.
 *  3. `getAuthContext` exige la fila viva y falla CERRADO (sin fila, no se entra).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

type SessionsModule = typeof import('../src/lib/auth/sessions');
type GuardsModule = typeof import('../src/lib/auth/guards');

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const inOneHour = () => new Date(Date.now() + 60 * 60 * 1000);
const anHourAgo = () => new Date(Date.now() - 60 * 60 * 1000);

describe('recordSession cierra las demás sesiones de la persona', () => {
  const steps: string[] = [];
  let existing: { ipAddress: string | null; userAgent: string | null; lastSeenAt: Date; expiresAt: Date }[];
  let tx: { $queryRaw: jest.Mock; userSession: { findMany: jest.Mock; updateMany: jest.Mock; create: jest.Mock } };
  let transaction: jest.Mock;
  let createAuditLog: jest.Mock;
  let recordSession: SessionsModule['recordSession'];

  beforeEach(() => {
    jest.resetModules();
    steps.length = 0;
    existing = [];
    tx = {
      $queryRaw: jest.fn(async () => {
        steps.push('lock');
        return [];
      }),
      userSession: {
        findMany: jest.fn(async () => existing),
        updateMany: jest.fn(async ({ data }: { data: { revokedReason: string } }) => {
          steps.push(`revoke:${data.revokedReason}`);
          return { count: 1 };
        }),
        create: jest.fn(async () => {
          steps.push('create');
          return {};
        }),
      },
    };
    transaction = jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx));
    createAuditLog = jest.fn(async () => undefined);

    jest.doMock('@/lib/prisma', () => ({
      prisma: {
        $transaction: (...args: unknown[]) => transaction(...args),
        user: { findUnique: jest.fn(async () => ({ email: 'ana@empresa.cl' })) },
        userSession: { count: jest.fn(async () => 0) },
      },
    }));
    jest.doMock('@/lib/email/mailer', () => ({ sendEmail: jest.fn() }));
    jest.doMock('@/lib/email/templates', () => ({ buildNewLoginNoticeEmail: jest.fn() }));
    jest.doMock('@/lib/observability', () => ({ captureException: jest.fn() }));
    jest.doMock('@/lib/auth/audit', () => ({ createAuditLog: (...args: unknown[]) => createAuditLog(...args) }));

    recordSession = (require('../src/lib/auth/sessions') as SessionsModule).recordSession;
  });

  afterEach(() => {
    for (const name of ['@/lib/prisma', '@/lib/email/mailer', '@/lib/email/templates', '@/lib/observability', '@/lib/auth/audit']) {
      jest.dontMock(name);
    }
  });

  const login = { userId: 'u1', companyId: 'c1', token: 'token-nuevo', userAgent: 'Chrome', ipAddress: null };

  it('bloquea al usuario, cierra las demás y SOLO ENTONCES crea la nueva, todo en una transacción', async () => {
    existing = [{ ipAddress: '10.0.0.1', userAgent: 'Firefox', lastSeenAt: new Date(), expiresAt: inOneHour() }];

    await recordSession(login);

    expect(transaction).toHaveBeenCalledTimes(1);
    // El orden importa: el índice único parcial rechazaría crear antes de cerrar.
    expect(steps).toEqual(['lock', 'revoke:DISPLACED', 'create']);
    // Cierra las de ESTA persona, vivas, y nunca las de otra.
    expect(tx.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', revokedAt: null }, data: expect.objectContaining({ revokedReason: 'DISPLACED' }) })
    );
    expect(tx.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: 'u1', companyId: 'c1', tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/) }) })
    );
  });

  it('deja huella de quién perdió la sesión y desde dónde (señal de licencia compartida)', async () => {
    existing = [{ ipAddress: '10.0.0.1', userAgent: 'Firefox', lastSeenAt: new Date(), expiresAt: inOneHour() }];

    await recordSession({ ...login, ipAddress: '200.1.1.1' });

    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'c1',
        userId: 'u1',
        entity: 'UserSession',
        metadata: expect.objectContaining({
          reason: 'displaced_by_new_login',
          displaced: [expect.objectContaining({ ipAddress: '10.0.0.1', userAgent: 'Firefox' })],
        }),
      })
    );
  });

  it('el primer inicio de sesión no desplaza a nadie ni deja aviso', async () => {
    await recordSession(login);

    expect(steps).toEqual(['lock', 'create']);
    expect(createAuditLog).not.toHaveBeenCalled();
  });

  it('una fila vencida que nunca se cerró se limpia, pero no cuenta como dispositivo desplazado', async () => {
    existing = [{ ipAddress: '10.0.0.1', userAgent: 'Firefox', lastSeenAt: anHourAgo(), expiresAt: anHourAgo() }];

    await recordSession(login);

    expect(steps).toEqual(['lock', 'revoke:DISPLACED', 'create']);
    expect(createAuditLog).not.toHaveBeenCalled();
  });

  it('cambiar de empresa o de contraseña reemplaza la sesión del MISMO dispositivo: no la cuenta como desplazada', async () => {
    await recordSession({ ...login, replacesToken: 'token-anterior' });

    // Las demás se buscan EXCLUYENDO el token propio, y ese se cierra como reemplazo.
    expect(tx.userSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', revokedAt: null, tokenHash: { not: expect.stringMatching(/^[0-9a-f]{64}$/) } } })
    );
    expect(steps).toEqual(['lock', 'revoke:REPLACED', 'create']);
    expect(createAuditLog).not.toHaveBeenCalled();
  });

  it('FALLA CERRADO: si no puede registrar, lanza (el login no debe poner cookie con un token sin fila)', async () => {
    transaction.mockRejectedValueOnce(new Error('db caída'));

    await expect(recordSession(login)).rejects.toThrow('db caída');
  });

  it('si la sesión nueva no se puede crear, la transacción falla entera y no queda a medias', async () => {
    tx.userSession.create.mockRejectedValueOnce(new Error('UserSession_one_live_per_user'));
    existing = [{ ipAddress: null, userAgent: null, lastSeenAt: new Date(), expiresAt: inOneHour() }];

    await expect(recordSession(login)).rejects.toThrow('UserSession_one_live_per_user');
    // Al estar todo dentro de UNA transacción, el cierre de la anterior se deshace con el error.
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(createAuditLog).not.toHaveBeenCalled();
  });
});

describe('getSessionState falla cerrado', () => {
  let findUnique: jest.Mock;
  let getSessionState: SessionsModule['getSessionState'];

  beforeEach(() => {
    jest.resetModules();
    findUnique = jest.fn();
    jest.doMock('@/lib/prisma', () => ({ prisma: { userSession: { findUnique: (...args: unknown[]) => findUnique(...args) } } }));
    jest.doMock('@/lib/email/mailer', () => ({ sendEmail: jest.fn() }));
    jest.doMock('@/lib/email/templates', () => ({ buildNewLoginNoticeEmail: jest.fn() }));
    jest.doMock('@/lib/observability', () => ({ captureException: jest.fn() }));
    jest.doMock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
    getSessionState = (require('../src/lib/auth/sessions') as SessionsModule).getSessionState;
  });

  afterEach(() => {
    for (const name of ['@/lib/prisma', '@/lib/email/mailer', '@/lib/email/templates', '@/lib/observability', '@/lib/auth/audit']) {
      jest.dontMock(name);
    }
  });

  const row = (overrides: Record<string, unknown> = {}) => ({ userId: 'u1', revokedAt: null, revokedReason: null, expiresAt: inOneHour(), ...overrides });

  it('sin fila NO pasa (antes un token sin fila se dejaba pasar)', async () => {
    findUnique.mockResolvedValue(null);
    expect(await getSessionState('t', 'u1')).toBe('missing');
  });

  it('la fila de OTRA persona no vale para este usuario', async () => {
    findUnique.mockResolvedValue(row({ userId: 'otro' }));
    expect(await getSessionState('t', 'u1')).toBe('missing');
  });

  it('distingue la sesión desplazada por otro inicio de sesión de un cierre manual', async () => {
    findUnique.mockResolvedValue(row({ revokedAt: new Date(), revokedReason: 'DISPLACED' }));
    expect(await getSessionState('t', 'u1')).toBe('displaced');
    findUnique.mockResolvedValue(row({ revokedAt: new Date(), revokedReason: null }));
    expect(await getSessionState('t', 'u1')).toBe('revoked');
  });

  it('una fila vencida no vale aunque nadie la haya cerrado', async () => {
    findUnique.mockResolvedValue(row({ expiresAt: anHourAgo() }));
    expect(await getSessionState('t', 'u1')).toBe('expired');
  });

  it('solo una fila de esta persona, viva y vigente es activa', async () => {
    findUnique.mockResolvedValue(row());
    expect(await getSessionState('t', 'u1')).toBe('active');
  });

  it('si la base no responde, lanza: nunca se deja pasar por error', async () => {
    findUnique.mockRejectedValue(new Error('db caída'));
    await expect(getSessionState('t', 'u1')).rejects.toThrow('db caída');
  });
});

describe('getAuthContext exige la sesión viva', () => {
  const userFindUnique = jest.fn();
  const getSessionState = jest.fn();
  let guards: GuardsModule;

  beforeEach(() => {
    jest.resetModules();
    userFindUnique.mockReset();
    getSessionState.mockReset();
    jest.doMock('next/headers', () => ({
      cookies: jest.fn().mockResolvedValue({ get: () => ({ value: 'token-abc' }) }),
      headers: jest.fn().mockResolvedValue({ get: () => null }),
    }));
    jest.doMock('@/lib/auth/session', () => ({ verifySessionToken: jest.fn().mockResolvedValue({ userId: 'u1', sessionVersion: 0 }) }));
    jest.doMock('@/lib/auth/sessions', () => ({
      getSessionState: (...args: unknown[]) => getSessionState(...args),
      touchSession: jest.fn(),
    }));
    jest.doMock('@/lib/prisma', () => ({ prisma: { user: { findUnique: (...args: unknown[]) => userFindUnique(...args) } } }));
    guards = require('../src/lib/auth/guards') as GuardsModule;
  });

  afterEach(() => {
    for (const name of ['next/headers', '@/lib/auth/session', '@/lib/auth/sessions', '@/lib/prisma']) jest.dontMock(name);
  });

  it('la sesión desplazada por otro dispositivo se distingue y explica el motivo (401)', async () => {
    getSessionState.mockResolvedValue('displaced');

    const error = await guards.getAuthContext().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(guards.SessionDisplacedError);
    expect(error).toBeInstanceOf(guards.AuthError);
    expect((error as InstanceType<GuardsModule['AuthError']>).status).toBe(401);
    expect((error as Error).message).toMatch(/otro dispositivo/);
    // Cortó antes de tocar ningún dato de la empresa.
    expect(userFindUnique).not.toHaveBeenCalled();
  });

  it.each(['missing', 'expired', 'revoked'] as const)('estado %s: no se entra y no se consulta nada más', async (state) => {
    getSessionState.mockResolvedValue(state);

    const error = await guards.getAuthContext().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(guards.AuthError);
    expect(error).not.toBeInstanceOf(guards.SessionDisplacedError);
    expect((error as InstanceType<GuardsModule['AuthError']>).status).toBe(401);
    expect(userFindUnique).not.toHaveBeenCalled();
  });

  it('se consulta la sesión con el token y la persona del JWT', async () => {
    getSessionState.mockResolvedValue('missing');
    await guards.getAuthContext().catch(() => undefined);
    expect(getSessionState).toHaveBeenCalledWith('token-abc', 'u1');
  });
});

describe('la política no depende de que alguien se acuerde', () => {
  it('la migración deja una sola sesión viva por persona y crea el índice único parcial', () => {
    const sql = read('prisma/migrations/20261201140000_single_active_session/migration.sql');
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS "UserSession_one_live_per_user" ON "UserSession"\("userId"\) WHERE "revokedAt" IS NULL/);
    // Cierra las sobrantes ANTES de crear el índice, o el índice no se podría crear.
    expect(sql.indexOf('UPDATE "UserSession"')).toBeGreaterThan(-1);
    expect(sql.indexOf('UPDATE "UserSession"')).toBeLessThan(sql.indexOf('CREATE UNIQUE INDEX'));
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "revokedReason"/);
    // Aditiva: nada de borrar columnas ni tablas en la base compartida con producción.
    expect(sql).not.toMatch(/DROP (COLUMN|TABLE)/i);
  });

  it('el esquema declara el motivo del cierre', () => {
    expect(read('prisma/schema.prisma')).toMatch(/model UserSession[\s\S]*?revokedReason\s+String\?/);
  });

  it('todo archivo que emite un token de sesión también lo registra (un token sin fila no sirve)', () => {
    const { execSync } = require('node:child_process') as typeof import('node:child_process');
    const files = execSync("grep -rl 'createSessionToken(' src --include=*.ts --include=*.tsx", { encoding: 'utf8' })
      .split('\n')
      .filter((file) => file && !file.endsWith('src/lib/auth/session.ts'));
    expect(files.length).toBeGreaterThan(0);
    const unregistered = files.filter((file) => !read(file).includes('recordSession('));
    expect(unregistered).toEqual([]);
  });

  it('cada token es único aunque dos inicios de sesión ocurran en el mismo segundo (jti)', () => {
    expect(read('src/lib/auth/session.ts')).toMatch(/\.setJti\(randomUUID\(\)\)/);
  });
});
