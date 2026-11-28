import { prisma } from '@/lib/prisma';

/**
 * Auditoría 2026-11-28: una cotización emitida a crédito contaba como deuda
 * del cliente (CxC, límite de crédito, alertas) y se podía «cobrar», dejando
 * un asiento contra Clientes sin deuda detrás. La guía tampoco se cobra: la
 * cobra la factura que la formaliza.
 */

jest.mock('@/modules/accounting/posting-rules/treasury-posting', () => ({
  postSalesPaymentEntry: jest.fn(),
  postPurchasePaymentEntry: jest.fn(),
}));

import { getContactOutstandingBalance, registerSalesPayment } from '@/modules/treasury/services/treasury.service';
import { NON_RECEIVABLE_DTE_TYPES } from '@/modules/sales/schema';

afterEach(() => jest.restoreAllMocks());

function fakeTx(dteType: string) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    salesDocument: {
      findFirst: jest.fn().mockResolvedValue({ id: 'd1', dteType, status: 'ISSUED', totalAmount: 10000, paidAmount: 0, contactId: 'cli1' }),
      update: jest.fn(),
    },
    bankAccount: { findFirst: jest.fn() },
    payment: { create: jest.fn() },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

describe('documentos que no son cuenta por cobrar', () => {
  it('la cotización y la guía no se cobran', async () => {
    for (const dteType of ['COTIZACION', 'GUIA_DESPACHO_52']) {
      const tx = fakeTx(dteType);
      await expect(registerSalesPayment('c1', 'd1', { amount: 5000, paymentMethod: 'EFECTIVO' })).rejects.toThrow('no se cobra');
      expect(tx.payment.create).not.toHaveBeenCalled();
    }
  });

  it('una factura sí se cobra', async () => {
    const tx = fakeTx('FACTURA_33');
    tx.payment.create.mockResolvedValue({ id: 'pay1' });
    await registerSalesPayment('c1', 'd1', { amount: 5000, paymentMethod: 'EFECTIVO' });
    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it('la deuda vigente del cliente excluye guías y cotizaciones', async () => {
    const aggregate = jest.fn().mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });
    await getContactOutstandingBalance('c1', 'cli1', { salesDocument: { aggregate } } as never);
    expect(aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ dteType: { notIn: NON_RECEIVABLE_DTE_TYPES } }) })
    );
    expect(NON_RECEIVABLE_DTE_TYPES).toEqual(expect.arrayContaining(['GUIA_DESPACHO_52', 'COTIZACION']));
  });
});
