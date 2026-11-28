import { prisma } from '@/lib/prisma';

/**
 * Auditoría 2026-11-28: integridad entre un documento y los que lo referencian.
 * - Un documento referenciado por otro vigente (guía formalizada, factura con
 *   nota de crédito) no se anula antes que ese otro: reponía stock dos veces.
 * - La emisión con referencia bloquea la fila del original antes de leerla.
 * - Anular una nota de crédito revierte solo lo que esa nota saldó.
 */

jest.mock('@/modules/inventory/services/stock.service', () => ({
  lockProductsInOrder: jest.fn(),
  applyStockIn: jest.fn(async (_tx: unknown, _companyId: string, params: { unitCost: number }) => ({ unitCost: params.unitCost })),
  applyStockOut: jest.fn(async () => ({ unitCost: 1000 })),
}));
jest.mock('@/modules/dte/services/stamping.service', () => ({
  assignSalesFolio: jest.fn().mockResolvedValue({ folio: 900, stamping: null }),
  stampDocument: jest.fn(),
}));
jest.mock('@/modules/accounting/posting-rules/sales-posting', () => ({
  postCreditNoteIssued: jest.fn(),
  postSalesDocumentIssued: jest.fn(),
  reverseSalesDocumentPosting: jest.fn(),
}));
jest.mock('@/modules/accounting/posting-rules/shared', () => ({
  reverseDocumentEntries: jest.fn(),
}));
jest.mock('@/lib/workflows/engine', () => ({ emitWorkflowEvent: jest.fn() }));

import { applyStockIn } from '@/modules/inventory/services/stock.service';
import { cancelSalesDocument, createSalesDocument } from '@/modules/sales/services/sales.service';
import { paidAfterCreditNoteCancel } from '@/modules/sales/cancellation';
import type { SalesDocumentCreateInput } from '@/modules/sales/schema';

const STOP = 'STOP_ANTES_DE_CREAR';

function fakeTx(overrides: Record<string, Record<string, jest.Mock>> = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    productSerial: { findMany: jest.fn().mockResolvedValue([]) },
    inventoryMovement: { findMany: jest.fn().mockResolvedValue([]) },
    contact: { findFirst: jest.fn().mockResolvedValue({ id: 'cli1', creditLimit: null }) },
    warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'w1' }) },
    product: {
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', costPricePMP: 1000, isExempt: false, isTrackable: true, consignorId: null }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    salesDocument: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockRejectedValue(new Error(STOP)),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    company: { findUnique: jest.fn().mockResolvedValue(null) },
    payment: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    ...overrides,
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

/** Texto SQL de cada `$queryRaw` (tagged template: el primer argumento son los trozos). */
function rawSql(tx: { $queryRaw: jest.Mock }): string[] {
  return tx.$queryRaw.mock.calls.map((call) => (call[0] as string[]).join('?'));
}

afterEach(() => jest.clearAllMocks());
afterAll(() => jest.restoreAllMocks());

const issuedGuide = {
  id: 'guia1',
  dteType: 'GUIA_DESPACHO_52',
  status: 'ISSUED',
  contactId: 'cli1',
  warehouseId: 'w1',
  folio: 10,
  totalAmount: 40000,
  paidAmount: 0,
  referenceFolio: null,
  referenceType: null,
  salesOrderId: null,
  cashShift: null,
  siiTrackId: null,
  siiStatus: null,
  items: [{ productId: 'p1', quantity: 2, unitCostPMP: 1000, consignorId: null }],
};

describe('anular un documento referenciado por otro vigente', () => {
  it('rechaza anular una guía que ya formalizó una factura, sin reponer stock', async () => {
    const tx = fakeTx({
      salesDocument: {
        findFirst: jest.fn().mockResolvedValue(issuedGuide),
        findMany: jest.fn().mockResolvedValueOnce([{ dteType: 'FACTURA_33', folio: 300 }]),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });

    await expect(cancelSalesDocument('c1', 'guia1')).rejects.toThrow('Factura Electrónica #300');
    expect(applyStockIn).not.toHaveBeenCalled();
    expect(tx.salesDocument.updateMany).not.toHaveBeenCalled();
    expect(tx.salesDocument.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ companyId: 'c1', referenceType: 'GUIA_DESPACHO_52', referenceFolio: 10, status: 'ISSUED' }),
      })
    );
  });

  it('rechaza anular una factura con una nota de crédito vigente', async () => {
    fakeTx({
      salesDocument: {
        findFirst: jest.fn().mockResolvedValue({ ...issuedGuide, id: 'fac1', dteType: 'FACTURA_33', folio: 55 }),
        findMany: jest.fn().mockResolvedValueOnce([{ dteType: 'NOTA_CREDITO_61', folio: 7 }]),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });

    await expect(cancelSalesDocument('c1', 'fac1')).rejects.toThrow('Anula primero ese documento');
    expect(applyStockIn).not.toHaveBeenCalled();
  });

  it('sin documentos que lo referencien, la guía se anula y repone su stock', async () => {
    fakeTx({
      salesDocument: {
        findFirst: jest.fn().mockResolvedValueOnce(issuedGuide).mockResolvedValueOnce({ ...issuedGuide, status: 'CANCELLED' }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });

    await cancelSalesDocument('c1', 'guia1');
    expect(applyStockIn).toHaveBeenCalledTimes(1);
  });
});

describe('la emisión con referencia bloquea el original antes de leerlo', () => {
  it('una nota de crédito toma FOR UPDATE sobre el documento referenciado', async () => {
    const tx = fakeTx({
      salesDocument: {
        findFirst: jest.fn().mockResolvedValue({ ...issuedGuide, id: 'fac1', dteType: 'FACTURA_33', folio: 55, totalAmount: 119000 }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockRejectedValue(new Error(STOP)),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    });
    const note = {
      contactId: 'cli1',
      warehouseId: 'w1',
      dteType: 'NOTA_CREDITO_61',
      paymentMethod: 'CREDITO_30',
      referenceType: 'FACTURA_33',
      referenceFolio: 55,
      items: [{ productId: 'p1', description: 'Polera', quantity: 1, unitPrice: 10000 }],
    } as SalesDocumentCreateInput;

    await expect(createSalesDocument('c1', note, 'ISSUED')).rejects.toThrow(STOP);
    const lockIndex = rawSql(tx).findIndex((sql) => sql.includes('"SalesDocument"') && sql.includes('FOR UPDATE'));
    expect(lockIndex).toBeGreaterThanOrEqual(0);
    // El lock va antes de leer el original (primer findFirst de salesDocument).
    expect(tx.$queryRaw.mock.invocationCallOrder[lockIndex]).toBeLessThan(tx.salesDocument.findFirst.mock.invocationCallOrder[0]!);
  });
});

describe('anular una nota de crédito revierte solo lo que esa nota saldó', () => {
  it('boleta pagada al contado: la nota no saldó nada y la boleta sigue pagada', () => {
    expect(paidAfterCreditNoteCancel({ originalPaidAmount: 100, originalCollected: 100, otherCreditNotesTotal: 0, cancelledNoteTotal: 30 })).toBe(100);
  });

  it('factura a crédito sin cobros: se revierte todo lo que la nota saldó', () => {
    expect(paidAfterCreditNoteCancel({ originalPaidAmount: 30, originalCollected: 0, otherCreditNotesTotal: 0, cancelledNoteTotal: 30 })).toBe(0);
  });

  it('cobro parcial y nota mayor a lo pendiente: se revierte solo lo pendiente que cubrió', () => {
    // Total 100, cobrado 80, nota de 50 saldó 20.
    expect(paidAfterCreditNoteCancel({ originalPaidAmount: 100, originalCollected: 80, otherCreditNotesTotal: 0, cancelledNoteTotal: 50 })).toBe(80);
  });

  it('otra nota vigente sigue aplicada', () => {
    // Total 100, notas de 30 (la anulada) y 20, cobrado 50 después: pagado 100.
    expect(paidAfterCreditNoteCancel({ originalPaidAmount: 100, originalCollected: 50, otherCreditNotesTotal: 20, cancelledNoteTotal: 30 })).toBe(70);
  });

  it('nunca deja un pagado negativo', () => {
    expect(paidAfterCreditNoteCancel({ originalPaidAmount: 10, originalCollected: -5, otherCreditNotesTotal: 0, cancelledNoteTotal: 30 })).toBe(0);
  });

  it('en la anulación usa los cobros del original y las otras notas', async () => {
    const issuedNote = {
      ...issuedGuide,
      id: 'nc1',
      dteType: 'NOTA_CREDITO_61',
      folio: 7,
      totalAmount: 30000,
      paidAmount: 30000,
      referenceType: 'BOLETA_39',
      referenceFolio: 77,
      items: [],
    };
    const paidBoleta = { id: 'bol1', dteType: 'BOLETA_39', folio: 77, totalAmount: 100000, paidAmount: 100000 };
    const tx = fakeTx({
      salesDocument: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(issuedNote)
          // ¿La referencia es una guía vigente? (decide si la nota movió stock propio)
          .mockResolvedValueOnce(paidBoleta)
          // El original que la nota había saldado.
          .mockResolvedValueOnce(paidBoleta)
          .mockResolvedValueOnce({ ...issuedNote, status: 'CANCELLED' }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      payment: {
        findMany: jest
          .fn()
          // Cobros de la boleta original (pagada al contado).
          .mockResolvedValueOnce([{ type: 'INCOME', amount: 100000 }])
          // Pagos ligados a la propia nota (ninguno).
          .mockResolvedValueOnce([]),
        create: jest.fn(),
      },
    });

    await cancelSalesDocument('c1', 'nc1');
    expect(tx.salesDocument.updateMany).toHaveBeenCalledWith({
      where: { id: 'bol1', companyId: 'c1' },
      data: { paidAmount: 100000, paymentStatus: 'PAID' },
    });
  });
});
