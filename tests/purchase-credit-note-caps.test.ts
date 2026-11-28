import { prisma } from '@/lib/prisma';

/**
 * Auditoría 2026-11-28: notas de crédito de proveedor.
 * - Repetir el producto en dos líneas no duplica lo devolvible (N-05, ya
 *   corregido en ventas; compras había quedado atrás).
 * - Lo acreditado contra la compra original no supera su total.
 * - La compra original se bloquea antes de leerla.
 */

jest.mock('@/modules/inventory/services/stock.service', () => ({
  lockProductsInOrder: jest.fn(),
  applyStockIn: jest.fn(),
  applyStockOut: jest.fn(),
}));
jest.mock('@/modules/inventory/services/consignment-guards', () => ({ assertProductsNotConsigned: jest.fn() }));
jest.mock('@/lib/workflows/engine', () => ({ emitWorkflowEvent: jest.fn() }));
jest.mock('@/modules/accounting/posting-rules/purchases-posting', () => ({
  postPurchaseDocumentIssued: jest.fn(),
  postPurchaseCreditNoteIssued: jest.fn(),
  reversePurchaseDocumentPosting: jest.fn(),
}));

import { applyStockOut } from '@/modules/inventory/services/stock.service';
import { createPurchaseDocument } from '@/modules/purchases/services/purchases.service';
import type { PurchaseDocumentCreateInput } from '@/modules/purchases/schema';

const STOP = 'STOP_ANTES_DE_CREAR';

const facturaOriginal = {
  id: 'fac1',
  companyId: 'c1',
  contactId: 'sup1',
  documentType: 'FACTURA',
  folio: '100',
  totalAmount: 119000,
  paidAmount: 0,
  // El mismo producto en dos líneas: 3 + 2 = 5 unidades compradas.
  items: [
    { productId: 'p1', quantity: 3 },
    { productId: 'p1', quantity: 2 },
  ],
};

function fakeTx(findMany: jest.Mock = jest.fn().mockResolvedValue([])) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    contact: { findFirst: jest.fn().mockResolvedValue({ id: 'sup1', isSupplier: true }) },
    warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'w1', isDefault: true }) },
    product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', isTrackable: true }) },
    purchaseDocument: {
      findFirst: jest.fn().mockResolvedValue(facturaOriginal),
      findMany,
      create: jest.fn().mockRejectedValue(new Error(STOP)),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    companySettings: { findUnique: jest.fn().mockResolvedValue({ purchaseApprovalThreshold: null }) },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

function creditNote(lines: { quantity: number; unitCost: number; productId?: string }[]): PurchaseDocumentCreateInput {
  return {
    contactId: 'sup1',
    documentType: 'NOTA_CREDITO',
    folio: '900',
    referenceFolio: '100',
    issueDate: '2026-11-20',
    warehouseId: 'w1',
    items: lines.map((line) => ({ description: 'Devolución', ...line })),
  } as PurchaseDocumentCreateInput;
}

afterEach(() => jest.clearAllMocks());
afterAll(() => jest.restoreAllMocks());

describe('nota de crédito de proveedor', () => {
  it('cuenta todas las líneas del original: devolver 5 de 5 en una línea es válido', async () => {
    fakeTx();
    await expect(createPurchaseDocument('c1', creditNote([{ productId: 'p1', quantity: 5, unitCost: 1000 }]), 'ISSUED')).rejects.toThrow(STOP);
    expect(applyStockOut).toHaveBeenCalledTimes(1);
  });

  it('repetir el producto en dos líneas no permite devolver más de lo comprado', async () => {
    fakeTx();
    const note = creditNote([
      { productId: 'p1', quantity: 4, unitCost: 1000 },
      { productId: 'p1', quantity: 4, unitCost: 1000 },
    ]);
    await expect(createPurchaseDocument('c1', note, 'ISSUED')).rejects.toThrow('No se puede devolver 4 unidades');
    expect(applyStockOut).toHaveBeenCalledTimes(1);
  });

  it('una nota sin producto no acredita más que el total de la compra', async () => {
    fakeTx();
    await expect(createPurchaseDocument('c1', creditNote([{ quantity: 1, unitCost: 200000 }]), 'ISSUED')).rejects.toThrow(
      'supera lo que queda por acreditar'
    );
  });

  it('el tope descuenta las notas previas contra el mismo original', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { id: 'nc-prev', contactId: 'sup1', documentType: 'NOTA_CREDITO', referenceFolio: '100', totalAmount: 100000, items: [] },
    ]);
    fakeTx(findMany);
    // Quedan 19.000: una nota de 23.800 (20.000 + IVA) no cabe.
    await expect(createPurchaseDocument('c1', creditNote([{ quantity: 1, unitCost: 20000 }]), 'ISSUED')).rejects.toThrow(
      'quedan $19.000 disponibles'
    );
  });

  it('bloquea la compra original antes de leerla', async () => {
    const tx = fakeTx();
    await expect(createPurchaseDocument('c1', creditNote([{ quantity: 1, unitCost: 1000 }]), 'ISSUED')).rejects.toThrow(STOP);
    const lockCall = tx.$queryRaw.mock.calls.findIndex((call) => (call[0] as string[]).join('?').includes('FOR UPDATE'));
    expect(lockCall).toBeGreaterThanOrEqual(0);
    expect(tx.$queryRaw.mock.invocationCallOrder[lockCall]).toBeLessThan(tx.purchaseDocument.findFirst.mock.invocationCallOrder[0]!);
  });
});
