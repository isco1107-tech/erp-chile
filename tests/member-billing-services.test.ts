/**
 * Servicios de Socios y Cobros con Prisma simulado.
 *  - multi-tenant: toda consulta lleva `companyId`;
 *  - el pago toma candado de fila y no deja pagar de más ni un cobro anulado;
 *  - un recordatorio sale UNA vez por (cobro, etapa) aunque el cron corra dos veces o se pisen;
 *  - si el correo falla, la reserva se libera para reintentar mañana.
 */
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/email/mailer', () => ({ sendEmail: jest.fn() }));
jest.mock('@/modules/accounting/posting-rules/member-billing-posting', () => {
  const actual = jest.requireActual('@/modules/accounting/posting-rules/member-billing-posting');
  return { postMemberPaymentEntry: jest.fn(actual.postMemberPaymentEntry) };
});

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email/mailer';
import { JournalError } from '@/modules/accounting/services/journal.service';
import { postMemberPaymentEntry } from '@/modules/accounting/posting-rules/member-billing-posting';
import { BillingError, registerPayment, cancelCharge } from '@/modules/member-billing/services/member-billing.service';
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
});
afterEach(() => jest.restoreAllMocks());

describe('registerPayment', () => {
  function setup(charge: Record<string, unknown> | null) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      billingCharge: { findFirst: jest.fn().mockResolvedValue(charge), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      billingPayment: { create: jest.fn().mockResolvedValue({ id: 'bp1', amount: 10_000, method: 'TRANSFERENCIA', paidOn: new Date('2026-12-01T00:00:00.000Z') }) },
      // Sin Contabilidad activa: el pago no genera asiento.
      companyFeatures: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    jest.spyOn(prisma, '$transaction').mockImplementation((async (fn: (t: unknown) => unknown) => fn(tx)) as never);
    return tx;
  }
  const data = { amount: 10_000, method: 'TRANSFERENCIA' as const, paidOn: '2026-12-01', note: undefined };

  it('abona, deja el cobro parcial y filtra por empresa', async () => {
    const tx = setup({ id: 'c1', personId: 'p1', amount: 30_000, paidAmount: 0, paymentStatus: 'UNPAID', cancelledAt: null });
    await expect(registerPayment(COMPANY, 'u1', 'c1', data)).resolves.toEqual({ paymentStatus: 'PARTIAL' });
    expect(tx.billingCharge.findFirst).toHaveBeenCalledWith({ where: { id: 'c1', companyId: COMPANY } });
    expect(tx.billingCharge.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'c1', companyId: COMPANY }, data: expect.objectContaining({ paidAmount: 10_000, paymentStatus: 'PARTIAL' }) }));
    expect(tx.billingPayment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ companyId: COMPANY, personId: 'p1', amount: 10_000, createdById: 'u1' }) });
  });

  it('pasa el pago y el concepto del cobro a Contabilidad, en la misma transacción', async () => {
    setup({ id: 'c1', personId: 'p1', concept: 'Cuota diciembre', amount: 30_000, paidAmount: 0, paymentStatus: 'UNPAID', cancelledAt: null });
    await registerPayment(COMPANY, 'u1', 'c1', data);
    expect(postMemberPaymentEntry).toHaveBeenCalledWith(expect.anything(), COMPANY, expect.objectContaining({ id: 'bp1' }), 'Cuota diciembre', { createdByUserId: 'u1' });
  });

  it('si Contabilidad rechaza el asiento (período cerrado), el pago falla con su mensaje y no se registra aparte', async () => {
    setup({ id: 'c1', personId: 'p1', concept: 'Cuota', amount: 30_000, paidAmount: 0, paymentStatus: 'UNPAID', cancelledAt: null });
    jest.mocked(postMemberPaymentEntry).mockRejectedValueOnce(new JournalError('El período 12/2026 está cerrado: no admite nuevos asientos'));
    await expect(registerPayment(COMPANY, 'u1', 'c1', data)).rejects.toThrow(/No se pudo registrar el pago: El período 12\/2026 está cerrado/);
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
