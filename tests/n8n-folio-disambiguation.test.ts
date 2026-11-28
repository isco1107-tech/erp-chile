/**
 * Auditoría 2026-11-28: el cobro de n8n buscaba el documento solo por folio y
 * tomaba el primero: la Factura #120 y la Boleta #120 (o las facturas #500 de
 * dos proveedores) comparten número, así que el pago podía caer en otro.
 */

jest.mock('@/modules/treasury/services/treasury.service', () => ({
  registerSalesPayment: jest.fn(async () => ({ id: 'pay1' })),
  registerPurchasePayment: jest.fn(async () => ({ id: 'pay2' })),
}));

import type { Prisma } from '@prisma/client';
import { registerPurchasePayment, registerSalesPayment } from '@/modules/treasury/services/treasury.service';
import { handleN8nWebhookEvent, InvalidEventPayloadError, DocumentNotFoundError } from '@/modules/webhooks/services/n8n-handler.service';

function tx(sales: { id: string }[], purchases: { id: string }[] = []) {
  return {
    salesDocument: { findMany: jest.fn().mockResolvedValue(sales) },
    purchaseDocument: { findMany: jest.fn().mockResolvedValue(purchases) },
  };
}

afterEach(() => jest.clearAllMocks());

describe('payment.confirmed: un folio, un documento', () => {
  it('con un solo documento vigente aplica el cobro a ese', async () => {
    const db = tx([{ id: 'fac120' }]);
    await handleN8nWebhookEvent('c1', 'payment.confirmed', { documentType: 'sales', folio: '120', amount: 1000 }, db as unknown as Prisma.TransactionClient);
    expect(registerSalesPayment).toHaveBeenCalledWith('c1', 'fac120', expect.objectContaining({ amount: 1000 }), db);
    const where = db.salesDocument.findMany.mock.calls[0]![0].where;
    expect(where).toEqual(expect.objectContaining({ companyId: 'c1', folio: 120, status: 'ISSUED' }));
  });

  it('si el folio calza con dos ventas, rechaza en vez de adivinar', async () => {
    const db = tx([{ id: 'fac120' }, { id: 'bol120' }]);
    await expect(
      handleN8nWebhookEvent('c1', 'payment.confirmed', { documentType: 'sales', folio: '120', amount: 1000 }, db as unknown as Prisma.TransactionClient)
    ).rejects.toBeInstanceOf(InvalidEventPayloadError);
    expect(registerSalesPayment).not.toHaveBeenCalled();
  });

  it('con dteType filtra por ese tipo', async () => {
    const db = tx([{ id: 'bol120' }]);
    await handleN8nWebhookEvent('c1', 'payment.confirmed', { documentType: 'sales', folio: '120', dteType: 'BOLETA_39', amount: 1000 }, db as unknown as Prisma.TransactionClient);
    expect(db.salesDocument.findMany.mock.calls[0]![0].where.dteType).toBe('BOLETA_39');
  });

  it('en compras, dos proveedores con el mismo folio exigen contactRut', async () => {
    const db = tx([], [{ id: 'a500' }, { id: 'b500' }]);
    await expect(
      handleN8nWebhookEvent('c1', 'payment.confirmed', { documentType: 'purchase', folio: '500', amount: 1000 }, db as unknown as Prisma.TransactionClient)
    ).rejects.toThrow('contactRut');
    expect(registerPurchasePayment).not.toHaveBeenCalled();
  });

  it('con contactRut busca solo las compras de ese proveedor', async () => {
    const db = tx([], [{ id: 'a500' }]);
    await handleN8nWebhookEvent('c1', 'payment.confirmed', { documentType: 'purchase', folio: '500', contactRut: '76.192.083-9', amount: 1000 }, db as unknown as Prisma.TransactionClient);
    expect(db.purchaseDocument.findMany.mock.calls[0]![0].where.contact).toEqual({ rutClean: '761920839' });
    expect(registerPurchasePayment).toHaveBeenCalledWith('c1', 'a500', expect.anything(), db);
  });

  it('sin documentos vigentes con ese folio, no encontrado', async () => {
    const db = tx([]);
    await expect(
      handleN8nWebhookEvent('c1', 'payment.confirmed', { documentType: 'sales', folio: '999', amount: 1000 }, db as unknown as Prisma.TransactionClient)
    ).rejects.toBeInstanceOf(DocumentNotFoundError);
  });
});
