import { computeDocument, taxOnNet } from '@/modules/sales/calc';

describe('impuesto configurable por empresa', () => {
  it('por defecto es el IVA de Chile (19%) y reproduce el cálculo de siempre', () => {
    const { totals } = computeDocument([{ unitPrice: 1001, quantity: 3 }]);
    expect(totals).toEqual({ netAmount: 3003, exemptAmount: 0, ivaAmount: 571, totalAmount: 3574 });
  });

  it('usa la tasa del país cuando la empresa la configura', () => {
    // México 16%: 100,00 USD-equivalentes guardados en centavos.
    const { totals, items } = computeDocument([{ unitPrice: 10_000, quantity: 1 }], 1600);
    expect(totals.ivaAmount).toBe(1600);
    expect(totals.totalAmount).toBe(11_600);
    expect(items[0]!.iva).toBe(1600);
  });

  it('tasa 0 (sin impuesto) no suma nada y las líneas exentas siguen exentas', () => {
    const { totals } = computeDocument([{ unitPrice: 5000, quantity: 2 }, { unitPrice: 300, quantity: 1, isExempt: true }], 0);
    expect(totals).toEqual({ netAmount: 10_000, exemptAmount: 300, ivaAmount: 0, totalAmount: 10_300 });
  });

  it('el reparto por línea suma exactamente el impuesto del documento', () => {
    const lines = [{ unitPrice: 333, quantity: 1 }, { unitPrice: 333, quantity: 1 }, { unitPrice: 334, quantity: 1 }];
    const { items, totals } = computeDocument(lines, 2100);
    expect(items.reduce((sum, line) => sum + line.iva, 0)).toBe(totals.ivaAmount);
    expect(totals.ivaAmount).toBe(taxOnNet(1000, 2100));
  });
});
