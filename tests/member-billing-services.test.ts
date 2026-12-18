/**
 * Servicios de Socios y Cobros con Prisma simulado.
 *  - multi-tenant: toda consulta lleva `companyId`;
 *  - el pago toma candado de fila y no deja pagar de más ni un cobro anulado;
 *  - un recordatorio sale UNA vez por (cobro, etapa) aunque el cron corra dos veces o se pisen;
 *  - si el correo falla, la reserva se libera para reintentar mañana.
 */
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/email/mailer', () => ({ sendEmail: jest.fn() }));

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email/mailer';
import { BillingError, registerPayment, registerBulkPayment, cancelCharge } from '@/modules/member-billing/services/member-billing.service';
import { runBillingRemindersCron } from '@/modules/member-billing/services/reminders-cron.service';

type Mock = jest.Mock;
const spy = (model: string, method: string): Mock =>
  jest.spyOn((prisma as unknown as Record<string, Record<string, (...a: never[]) => unknown>>)[model]!, method).mockImplementation(() => {
    throw new Error(`Consulta no prevista: ${model}.${method}`);
  }) as unknown as Mock;

const COMPANY = 'company-a';
const p2002 = () => new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' });

// La moneda base de la empresa (sin configuración: pesos chilenos) se lee para formatear los montos de los mensajes y correos.
beforeEach(() => {
  jest.spyOn(prisma.companySettings, 'findUnique').mockResolvedValue(null as never);
  // Y sus cambios de moneda base (ninguno): el formateador de montos respeta las eras.
  jest.spyOn(prisma.baseCurrencyChange, 'findMany').mockResolvedValue([] as never);
});
afterEach(() => jest.restoreAllMocks());

describe('registerPayment', () => {
  function setup(charge: Record<string, unknown> | null) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      billingCharge: { findFirst: jest.fn().mockResolvedValue(charge), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      billingPayment: { create: jest.fn().mockResolvedValue({ id: 'pay1' }) },
      billingSettings: { upsert: jest.fn().mockResolvedValue({ nextReceiptNo: 8 }) },
    };
    jest.spyOn(prisma, '$transaction').mockImplementation((async (fn: (t: unknown) => unknown) => fn(tx)) as never);
    return tx;
  }
  const data = { amount: 10_000, method: 'TRANSFERENCIA' as const, paidOn: '2026-12-01', note: undefined };

  it('abona, deja el cobro parcial y filtra por empresa', async () => {
    const tx = setup({ id: 'c1', personId: 'p1', amount: 30_000, paidAmount: 0, paymentStatus: 'UNPAID', cancelledAt: null });
    await expect(registerPayment(COMPANY, 'u1', 'c1', data)).resolves.toEqual({ paymentStatus: 'PARTIAL', paymentId: 'pay1', receiptNo: 7 });
    expect(tx.billingCharge.findFirst).toHaveBeenCalledWith({ where: { id: 'c1', companyId: COMPANY } });
    expect(tx.billingCharge.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c1', companyId: COMPANY }, data: expect.objectContaining({ paidAmount: 10_000, paymentStatus: 'PARTIAL' }) }));
    expect(tx.billingPayment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ companyId: COMPANY, personId: 'p1', amount: 10_000, createdById: 'u1', receiptNo: 7 }) }));
  });

  it('rechaza pagar de más, un cobro ajeno, anulado o ya pagado', async () => {
    setup({ id: 'c1', personId: 'p1', amount: 30_000, paidAmount: 25_000, paymentStatus: 'PARTIAL', cancelledAt: null });
    await expect(registerPayment(COMPANY, 'u1', 'c1', data)).rejects.toThrow(/supera/);
    setup(null);
    await expect(registerPayment(COMPANY, 'u1', 'x', data)).rejects.toBeInstanceOf(BillingError);
    setup({ id: 'c1', personId: 'p1', amount: 30_000, paidAmount: 0, paymentStatus: 'UNPAID', cancelledAt: new Date() });
    await expect(registerPayment(COMPANY, 'u1', 'c1', data)).rejects.toThrow(/anulado/);
    setup({ id: 'c1', personId: 'p1', amount: 30_000, paidAmount: 30_000, paymentStatus: 'PAID', cancelledAt: null });
    await expect(registerPayment(COMPANY, 'u1', 'c1', data)).rejects.toThrow(/ya está pagado/);
  });
});

describe('registerBulkPayment (un pago repartido en varios cobros)', () => {
  const NOW = new Date('2026-12-18T15:00:00Z');
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const base = { method: 'TRANSFERENCIA' as const, paidOn: '2026-12-18', note: undefined, bankAccountId: null, operationRef: undefined };

  function setup(opts: { person?: { id: string; isActive: boolean } | null; open?: unknown[]; subs?: unknown[]; generated?: unknown[] } = {}) {
    let receipt = 7;
    let created = 0;
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce(opts.person === null ? [] : [opts.person ?? { id: 'p1', isActive: true }]).mockResolvedValue([]),
      billingCharge: {
        findMany: jest.fn().mockResolvedValueOnce(opts.open ?? []).mockResolvedValueOnce(opts.generated ?? []),
        create: jest.fn().mockImplementation(async () => ({ id: `nuevo${++created}` })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      billingSubscription: { findMany: jest.fn().mockResolvedValue(opts.subs ?? []) },
      billingPayment: { create: jest.fn().mockImplementation(async () => ({ id: `pay${receipt}` })) },
      billingSettings: { upsert: jest.fn().mockImplementation(async () => ({ nextReceiptNo: ++receipt })) },
    };
    jest.spyOn(prisma, '$transaction').mockImplementation((async (fn: (t: unknown) => unknown) => fn(tx)) as never);
    return tx;
  }

  const open = [
    { id: 'c1', amount: 30_000, paidAmount: 0, dueDate: day('2026-10-05') },
    { id: 'c2', amount: 30_000, paidAmount: 20_000, dueDate: day('2026-11-05') },
    { id: 'c3', amount: 30_000, paidAmount: 0, dueDate: day('2026-12-05') },
  ];

  it('se pone al día del más antiguo al más nuevo, con bloqueo y filtro por empresa', async () => {
    const tx = setup({ open });
    const result = await registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 50_000, allowAdvance: false }, NOW);
    expect(result.payments.map((p) => [p.chargeId, p.amount, p.paymentStatus, p.receiptNo])).toEqual([
      ['c1', 30_000, 'PAID', 7],
      ['c2', 10_000, 'PAID', 8],
      ['c3', 10_000, 'PARTIAL', 9],
    ]);
    expect(result).toMatchObject({ settled: 2, advanced: 0 });
    // Bloquea a la persona (de esta empresa) y luego sus cobros abiertos.
    expect(tx.$queryRaw.mock.calls[0]!.slice(1)).toEqual(['p1', COMPANY]);
    expect(String(tx.$queryRaw.mock.calls[0]![0])).toMatch(/BillingPerson.*FOR UPDATE/);
    expect(String(tx.$queryRaw.mock.calls[1]![0])).toMatch(/BillingCharge.*FOR UPDATE/);
    expect(tx.billingCharge.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ companyId: COMPANY, personId: 'p1', cancelledAt: null }) }));
    expect(tx.billingCharge.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c2', companyId: COMPANY }, data: expect.objectContaining({ paidAmount: 30_000, paymentStatus: 'PAID' }) }));
    expect(tx.billingPayment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ companyId: COMPANY, personId: 'p1', chargeId: 'c3', amount: 10_000, createdById: 'u1' }) }));
    // Sin adelanto no se miran ni se crean mensualidades futuras.
    expect(tx.billingSubscription.findMany).not.toHaveBeenCalled();
    expect(tx.billingCharge.create).not.toHaveBeenCalled();
  });

  it('sin adelanto, un monto mayor a la deuda se rechaza y no guarda nada', async () => {
    const tx = setup({ open });
    await expect(registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 80_000, allowAdvance: false }, NOW)).rejects.toThrow(/supera lo que debe \(\$70\.000\)/);
    expect(tx.billingPayment.create).not.toHaveBeenCalled();
  });

  it('con adelanto, lo que sobra genera y paga mensualidades futuras (solo las que alcanza)', async () => {
    const tx = setup({
      open: [{ id: 'c-ene', amount: 30_000, paidAmount: 0, dueDate: day('2027-01-05') }],
      subs: [{ id: 's1', concept: 'Mensualidad', amount: 30_000, dayOfMonth: 5, startsOn: day('2026-06-05'), endsOn: null }],
      generated: [{ subscriptionId: 's1', dueDate: day('2027-01-05') }],
    });
    const result = await registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 75_000, allowAdvance: true }, NOW);
    expect(result).toMatchObject({ settled: 2, advanced: 2 });
    expect(tx.billingSubscription.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: COMPANY, personId: 'p1', isActive: true } }));
    expect(tx.billingCharge.create.mock.calls.map((c) => [c[0].data.dueDate.toISOString().slice(0, 10), c[0].data.subscriptionId, c[0].data.companyId])).toEqual([
      ['2027-02-05', 's1', COMPANY],
      ['2027-03-05', 's1', COMPANY],
    ]);
    expect(result.payments.map((p) => [p.chargeId, p.amount, p.paymentStatus])).toEqual([
      ['c-ene', 30_000, 'PAID'],
      ['nuevo1', 30_000, 'PAID'],
      ['nuevo2', 15_000, 'PARTIAL'],
    ]);
  });

  it('a una persona de baja no se le adelanta: solo puede ponerse al día', async () => {
    const tx = setup({ person: { id: 'p1', isActive: false }, open });
    await expect(registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 100_000, allowAdvance: true }, NOW)).rejects.toThrow(/no tiene mensualidades activas/);
    expect(tx.billingSubscription.findMany).not.toHaveBeenCalled();
  });

  it('persona ajena o sin nada que pagar', async () => {
    setup({ person: null });
    await expect(registerBulkPayment(COMPANY, 'u1', 'otra', { ...base, amount: 10_000, allowAdvance: false }, NOW)).rejects.toBeInstanceOf(BillingError);
    setup({ open: [] });
    await expect(registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 10_000, allowAdvance: false }, NOW)).rejects.toThrow(/No tiene cobros pendientes/);
  });

  it('rechaza una cuenta bancaria de otra empresa antes de tocar nada', async () => {
    const find = jest.spyOn(prisma.bankAccount, 'findFirst').mockResolvedValue(null as never);
    const tx = setup({ open });
    await expect(registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 10_000, allowAdvance: false, bankAccountId: 'ajena' }, NOW)).rejects.toThrow(/cuenta bancaria/);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ajena', companyId: COMPANY } }));
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('si el cron generó la misma mensualidad a la vez, pide reintentar en vez de fallar mudo', async () => {
    const tx = setup({
      subs: [{ id: 's1', concept: 'Mensualidad', amount: 30_000, dayOfMonth: 5, startsOn: day('2026-06-05'), endsOn: null }],
    });
    tx.billingCharge.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test', meta: { modelName: 'BillingCharge', target: ['subscriptionId', 'dueDate'] } }));
    await expect(registerBulkPayment(COMPANY, 'u1', 'p1', { ...base, amount: 30_000, allowAdvance: true }, NOW)).rejects.toThrow(/Se acaba de generar una mensualidad/);
  });
});

describe('cancelCharge', () => {
  it('solo anula cobros de la empresa, sin pagos y no anulados', async () => {
    const update = spy('billingCharge', 'updateMany');
    update.mockResolvedValue({ count: 1 });
    await cancelCharge(COMPANY, 'c1');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c1', companyId: COMPANY, paidAmount: 0, cancelledAt: null } }));
    update.mockResolvedValue({ count: 0 });
    await expect(cancelCharge(COMPANY, 'c1')).rejects.toBeInstanceOf(BillingError);
  });
});

describe('recordatorios (cron)', () => {
  const NOW = new Date('2026-12-08T13:00:00Z'); // 10:00 en Santiago
  const charge = (id: string, due: string, extra: Record<string, unknown> = {}) => ({
    id,
    concept: 'Mensualidad',
    installmentNo: null,
    installmentCount: null,
    amount: 30_000,
    paidAmount: 0,
    dueDate: new Date(`${due}T00:00:00Z`),
    person: { id: 'p1', name: 'Ana', email: 'ana@example.cl' },
    reminders: [],
    ...extra,
  });

  function setup(charges: unknown[]) {
    spy('company', 'findMany').mockResolvedValue([{ id: COMPANY, businessName: 'Club', rut: '76.000.000-0', phone: null }]);
    spy('billingSubscription', 'findMany').mockResolvedValue([]);
    spy('billingSettings', 'findUnique').mockResolvedValue(null);
    spy('billingCharge', 'findMany').mockResolvedValue(charges);
    const create = spy('billingReminder', 'create');
    create.mockResolvedValue({});
    const del = spy('billingReminder', 'deleteMany');
    del.mockResolvedValue({ count: 0 });
    (sendEmail as Mock).mockReset().mockResolvedValue({ status: 'sent', provider: 'test' });
    return { create, del };
  }

  it('manda UN correo por persona con todos sus cobros del día y filtra por empresa', async () => {
    const { create } = setup([charge('c1', '2026-12-10'), charge('c2', '2026-12-09')]);
    const result = await runBillingRemindersCron(NOW);
    expect(result.remindersSent).toBe(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledWith({ data: { companyId: COMPANY, chargeId: 'c1', stage: 'BEFORE' } });
    const where = (prisma.billingCharge.findMany as unknown as Mock).mock.calls[0]![0].where;
    expect(where).toMatchObject({ companyId: COMPANY, cancelledAt: null, person: { isActive: true, remindersEnabled: true } });
  });

  it('no repite una etapa ya enviada, ni la que otra corrida reservó primero', async () => {
    const { create } = setup([charge('c1', '2026-12-10', { reminders: [{ stage: 'BEFORE' }] }), charge('c2', '2026-12-09')]);
    create.mockRejectedValueOnce(p2002()); // c2: otra corrida ganó la reserva
    const result = await runBillingRemindersCron(NOW);
    expect(result.remindersSent).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('si el correo falla, libera la reserva para reintentar', async () => {
    const { del } = setup([charge('c1', '2026-12-10')]);
    (sendEmail as Mock).mockResolvedValue({ status: 'failed', provider: 'test', error: 'x' });
    const result = await runBillingRemindersCron(NOW);
    expect(result.remindersSent).toBe(0);
    expect(del).toHaveBeenCalledWith({ where: { companyId: COMPANY, OR: [{ chargeId: 'c1', stage: 'BEFORE' }] } });
  });
});
