import { prisma } from '@/lib/prisma';

/**
 * Auditoría 2026-11-28: el cheque recibido de una venta que después se anuló
 * no se podía registrar como protestado ni anular (la anulación ya reversó su
 * cobro y `reversePayment` se negaba a hacerlo de nuevo).
 */

jest.mock('@/modules/treasury/services/treasury.service', () => ({
  registerSalesPayment: jest.fn(),
  registerPurchasePayment: jest.fn(),
  reversePayment: jest.fn(),
}));

import { reversePayment } from '@/modules/treasury/services/treasury.service';
import { bounceCheque, voidCheque } from '@/modules/treasury/services/cheques.service';

function fakeTx(documentStatus: 'ISSUED' | 'CANCELLED') {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    cheque: {
      findFirst: jest.fn().mockResolvedValue({ id: 'ch1', number: '123', direction: 'RECEIVED', status: 'PORTFOLIO', paymentId: 'pay1', notes: null }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    payment: { findFirst: jest.fn().mockResolvedValue({ salesDocumentId: 'd1', purchaseDocumentId: null }) },
    salesDocument: { findFirst: jest.fn().mockResolvedValue({ status: documentStatus }) },
    purchaseDocument: { findFirst: jest.fn() },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

afterEach(() => jest.clearAllMocks());
afterAll(() => jest.restoreAllMocks());

describe('cheques de un documento anulado', () => {
  it('se protesta sin volver a reversar el cobro', async () => {
    const tx = fakeTx('CANCELLED');
    await bounceCheque('c1', 'u1', 'ch1', 'Sin fondos');
    expect(reversePayment).not.toHaveBeenCalled();
    expect(tx.cheque.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'BOUNCED' }) }));
  });

  it('se anula sin volver a reversar el cobro', async () => {
    const tx = fakeTx('CANCELLED');
    await voidCheque('c1', 'u1', 'ch1', 'Devuelto al cliente');
    expect(reversePayment).not.toHaveBeenCalled();
    expect(tx.cheque.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'VOIDED' }) }));
  });

  it('con el documento vigente, el protesto reversa el cobro', async () => {
    fakeTx('ISSUED');
    await bounceCheque('c1', 'u1', 'ch1', 'Sin fondos');
    expect(reversePayment).toHaveBeenCalledWith(expect.anything(), 'c1', 'pay1', expect.stringContaining('protestado'), 'u1');
  });
});
