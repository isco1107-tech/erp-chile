import { prisma } from '@/lib/prisma';

/**
 * Cobro en otra moneda: el servidor valoriza el pago (al tipo de cambio
 * congelado del documento si se cobra en su moneda; al vigente si no) y abona
 * al documento el equivalente en la moneda base. El navegador nunca fija el
 * tipo de cambio ni el equivalente.
 */

jest.mock('@/modules/accounting/posting-rules/treasury-posting', () => ({ postSalesPaymentEntry: jest.fn(), postPurchasePaymentEntry: jest.fn() }));
jest.mock('@/modules/currency/services/rates.service', () => ({
  getRateBook: jest.fn().mockResolvedValue({ base: 'CLP', ratePerUnit: { CLP: 1, USD: 1000, EUR: 1100 }, manual: [], providerUpdatedAt: null }),
}));

import { registerSalesPayment } from '@/modules/treasury/services/treasury.service';

function fakeTx(doc: Record<string, unknown>) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    salesDocument: { findFirst: jest.fn().mockResolvedValue({ status: 'ISSUED', contactId: 'cli1', id: 'd1', ...doc }), update: jest.fn() },
    companySettings: { findUnique: jest.fn().mockResolvedValue({ countryCode: 'CL', baseCurrency: 'CLP', taxRateBps: 1900 }) },
    bankAccount: { findFirst: jest.fn() },
    payment: { create: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'pay1', ...data })) },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

afterEach(() => jest.clearAllMocks());
afterAll(() => jest.restoreAllMocks());

describe('cobro en otra moneda', () => {
  it('en la moneda del documento usa su tipo de cambio congelado, no el de hoy', async () => {
    // Documento de 100 USD congelado a 1.031,5; hoy el dólar vale 1.000.
    const tx = fakeTx({ totalAmount: 103_150, paidAmount: 0, currency: 'USD', exchangeRate: 1031.5 });
    await registerSalesPayment('c1', 'd1', { currency: 'USD', foreignAmount: 5_000, paymentMethod: 'TRANSFERENCIA' });
    const { data } = tx.payment.create.mock.calls[0][0];
    expect(data.amount).toBe(51_575);
    expect(data).toMatchObject({ currency: 'USD', foreignAmount: 5_000, exchangeRate: 1031.5 });
    expect(tx.salesDocument.update.mock.calls[0][0].data).toMatchObject({ paidAmount: 51_575, paymentStatus: 'PARTIAL' });
  });

  it('cobrar todo el saldo en la moneda del documento lo deja pagado exacto', async () => {
    const tx = fakeTx({ totalAmount: 103_150, paidAmount: 0, currency: 'USD', exchangeRate: 1031.5 });
    await registerSalesPayment('c1', 'd1', { currency: 'USD', foreignAmount: 10_000, paymentMethod: 'TRANSFERENCIA' });
    expect(tx.salesDocument.update.mock.calls[0][0].data).toMatchObject({ paidAmount: 103_150, paymentStatus: 'PAID' });
  });

  it('un documento en la moneda base cobrado en dólares se valoriza al tipo de cambio vigente', async () => {
    const tx = fakeTx({ totalAmount: 200_000, paidAmount: 0, currency: null, exchangeRate: null });
    await registerSalesPayment('c1', 'd1', { currency: 'USD', foreignAmount: 10_000, paymentMethod: 'EFECTIVO' });
    const { data } = tx.payment.create.mock.calls[0][0];
    expect(data.amount).toBe(100_000);
    expect(data.exchangeRate).toBe(1000);
  });

  it('no deja cobrar más que el saldo ni inventa un tipo de cambio', async () => {
    fakeTx({ totalAmount: 50_000, paidAmount: 0, currency: null, exchangeRate: null });
    await expect(registerSalesPayment('c1', 'd1', { currency: 'USD', foreignAmount: 10_000, paymentMethod: 'EFECTIVO' })).rejects.toThrow('supera el saldo');
    fakeTx({ totalAmount: 50_000, paidAmount: 0, currency: null, exchangeRate: null });
    await expect(registerSalesPayment('c1', 'd1', { currency: 'GBP', foreignAmount: 100, paymentMethod: 'EFECTIVO' })).rejects.toThrow('No hay tipo de cambio para GBP');
  });

  it('un cobro en la moneda base funciona como siempre', async () => {
    const tx = fakeTx({ totalAmount: 50_000, paidAmount: 0, currency: null, exchangeRate: null });
    await registerSalesPayment('c1', 'd1', { amount: 20_000, paymentMethod: 'EFECTIVO' });
    const { data } = tx.payment.create.mock.calls[0][0];
    expect(data.amount).toBe(20_000);
    expect(data.currency).toBeUndefined();
  });
});
