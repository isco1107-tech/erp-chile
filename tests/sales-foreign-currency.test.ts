import { prisma } from '@/lib/prisma';

/**
 * Documento emitido en otra moneda: el precio de cada línea llega en la unidad
 * menor de ESA moneda y el servidor lo convierte a la moneda base con SU tipo
 * de cambio (el navegador nunca lo fija), que queda congelado en el documento.
 * IVA, totales y líneas se calculan y guardan en la base.
 */

jest.mock('@/modules/inventory/services/stock.service', () => ({ applyStockIn: jest.fn(), applyStockOut: jest.fn().mockResolvedValue({ unitCost: 0 }) }));
jest.mock('@/modules/dte/services/stamping.service', () => ({
  assignSalesFolio: jest.fn().mockResolvedValue({ folio: 900, stamping: null }),
  stampDocument: jest.fn(),
}));
jest.mock('@/modules/accounting/posting-rules/sales-posting', () => ({
  postCreditNoteIssued: jest.fn(),
  postSalesDocumentIssued: jest.fn(),
  reverseSalesDocumentPosting: jest.fn(),
}));
jest.mock('@/modules/accounting/posting-rules/shared', () => ({ reverseDocumentEntries: jest.fn() }));
jest.mock('@/lib/workflows/engine', () => ({ emitWorkflowEvent: jest.fn() }));
jest.mock('@/modules/currency/services/rates.service', () => ({
  getRateBook: jest.fn().mockResolvedValue({ base: 'CLP', ratePerUnit: { CLP: 1, USD: 1000 }, manual: [], providerUpdatedAt: null }),
}));

import { createSalesDocument } from '@/modules/sales/services/sales.service';
import type { SalesDocumentCreateInput } from '@/modules/sales/schema';
import { getRateBook } from '@/modules/currency/services/rates.service';

const STOP = 'STOP_ANTES_DE_CREAR';

function fakeTx(settings: { countryCode: string; baseCurrency: string; taxRateBps: number } | null = { countryCode: 'CL', baseCurrency: 'CLP', taxRateBps: 1900 }) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    contact: { findFirst: jest.fn().mockResolvedValue({ id: 'cli1', creditLimit: null }) },
    warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'w1' }) },
    product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', costPricePMP: 0, isExempt: false, isTrackable: true }), findMany: jest.fn().mockResolvedValue([]) },
    salesDocument: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockRejectedValue(new Error(STOP)),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    company: { findUnique: jest.fn().mockResolvedValue(null) },
    companySettings: { findUnique: jest.fn().mockResolvedValue(settings) },
    payment: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

function sale(overrides: Partial<SalesDocumentCreateInput> = {}): SalesDocumentCreateInput {
  return {
    contactId: 'cli1',
    warehouseId: 'w1',
    dteType: 'FACTURA_33',
    paymentMethod: 'CREDITO_30',
    // 12,50 USD por unidad, 2 unidades (unitPrice en centavos de dólar)
    items: [{ productId: 'p1', description: 'Servicio', quantity: 2, unitPrice: 1250 }],
    ...overrides,
  } as SalesDocumentCreateInput;
}

afterEach(() => jest.clearAllMocks());
afterAll(() => jest.restoreAllMocks());

describe('documento en otra moneda', () => {
  it('convierte el precio al tipo de cambio de la empresa y congela moneda y tipo de cambio', async () => {
    const tx = fakeTx();
    await expect(createSalesDocument('c1', sale({ currency: 'USD' }), 'ISSUED')).rejects.toThrow(STOP);

    const { data } = tx.salesDocument.create.mock.calls[0][0];
    // 12,50 USD × 1.000 = 12.500 pesos por unidad; 2 unidades = 25.000 neto; IVA 19% = 4.750.
    expect(data.currency).toBe('USD');
    expect(data.exchangeRate).toBe(1000);
    expect(data.netAmount).toBe(25_000);
    expect(data.ivaAmount).toBe(4_750);
    expect(data.totalAmount).toBe(29_750);
    expect(data.items.create[0].unitPrice).toBe(12_500);
  });

  it('un documento en la moneda base no guarda moneda ni tipo de cambio y no consulta tipos de cambio', async () => {
    const tx = fakeTx();
    await expect(createSalesDocument('c1', sale({ items: [{ productId: 'p1', description: 'Servicio', quantity: 1, unitPrice: 20_000 }] as SalesDocumentCreateInput['items'] }), 'ISSUED')).rejects.toThrow(STOP);
    const { data } = tx.salesDocument.create.mock.calls[0][0];
    expect(data.currency).toBeUndefined();
    expect(data.exchangeRate).toBeUndefined();
    expect(data.netAmount).toBe(20_000);
    expect(getRateBook).not.toHaveBeenCalled();
  });

  it('pedir la moneda base explícitamente es lo mismo que no pedir ninguna', async () => {
    const tx = fakeTx();
    await expect(createSalesDocument('c1', sale({ currency: 'CLP', items: [{ productId: 'p1', description: 'x', quantity: 1, unitPrice: 5000 }] as SalesDocumentCreateInput['items'] }), 'ISSUED')).rejects.toThrow(STOP);
    expect(tx.salesDocument.create.mock.calls[0][0].data.currency).toBeUndefined();
    expect(tx.salesDocument.create.mock.calls[0][0].data.netAmount).toBe(5000);
  });

  it('rechaza una moneda sin tipo de cambio en vez de inventar uno', async () => {
    fakeTx();
    await expect(createSalesDocument('c1', sale({ currency: 'GBP' }), 'ISSUED')).rejects.toThrow('No hay tipo de cambio para GBP');
  });

  it('empresa de otro país: base en centavos e impuesto propio, convirtiendo desde otra moneda', async () => {
    (getRateBook as jest.Mock).mockResolvedValueOnce({ base: 'USD', ratePerUnit: { USD: 1, EUR: 1.1 }, manual: [], providerUpdatedAt: null });
    const tx = fakeTx({ countryCode: 'MX', baseCurrency: 'USD', taxRateBps: 1600 });
    // 10,00 EUR por unidad a 1,10 USD = 11,00 USD = 1.100 centavos; IVA 16% = 176.
    await expect(createSalesDocument('c1', sale({ currency: 'EUR', items: [{ productId: 'p1', description: 'x', quantity: 1, unitPrice: 1000 }] as SalesDocumentCreateInput['items'] }), 'ISSUED')).rejects.toThrow(STOP);
    const { data } = tx.salesDocument.create.mock.calls[0][0];
    expect(data.currency).toBe('EUR');
    expect(data.items.create[0].unitPrice).toBe(1100);
    expect(data.netAmount).toBe(1100);
    expect(data.ivaAmount).toBe(176);
    expect(data.totalAmount).toBe(1276);
  });
});
