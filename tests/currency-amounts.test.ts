import { baseMinorToForeignMinor, foreignMinorToBaseMinor, resolveForeignPayment } from '@/lib/currency/amounts';

describe('montos en otra moneda', () => {
  it('convierte entre unidades menores de monedas con distintos decimales', () => {
    // 12,50 USD a 1.031,5 pesos = 12.894 pesos (CLP no tiene centavos)
    expect(foreignMinorToBaseMinor(1250, 'USD', 'CLP', 1031.5)).toBe(12894);
    // y de vuelta: 12.894 pesos → 12,50 USD
    expect(baseMinorToForeignMinor(12894, 'CLP', 'USD', 1031.5)).toBe(1250);
    // base con centavos: 10,00 EUR a 1,0825 USD = 10,83 USD = 1083 centavos
    expect(foreignMinorToBaseMinor(1000, 'EUR', 'USD', 1.0825)).toBe(1083);
  });

  it('pagar en la moneda del documento usa su tipo de cambio congelado y salda exacto', () => {
    // Documento de 100,00 USD congelado a 1.031,5 → 103.150 pesos pendientes.
    const full = resolveForeignPayment({ pendingBase: 103_150, base: 'CLP', currency: 'USD', foreignMinor: 10_000, rate: 1031.5, isDocumentCurrency: true });
    expect(full).toEqual({ amountBase: 103_150, settles: true });
    const half = resolveForeignPayment({ pendingBase: 103_150, base: 'CLP', currency: 'USD', foreignMinor: 5_000, rate: 1031.5, isDocumentCurrency: true });
    expect(half).toEqual({ amountBase: 51_575, settles: false });
  });

  it('el redondeo no deja saldo fantasma al pagar lo que falta en la moneda del documento', () => {
    // Saldo en pesos que no es múltiplo exacto del tipo de cambio.
    const result = resolveForeignPayment({ pendingBase: 51_576, base: 'CLP', currency: 'USD', foreignMinor: 5_000, rate: 1031.5, isDocumentCurrency: true });
    expect(result.settles).toBe(true);
    expect(result.amountBase).toBe(51_576);
  });

  it('no deja pagar más que el saldo', () => {
    expect(() => resolveForeignPayment({ pendingBase: 103_150, base: 'CLP', currency: 'USD', foreignMinor: 10_001, rate: 1031.5, isDocumentCurrency: true })).toThrow('supera el saldo');
    expect(() => resolveForeignPayment({ pendingBase: 100_000, base: 'CLP', currency: 'USD', foreignMinor: 10_000, rate: 1031.5, isDocumentCurrency: false })).toThrow('supera el saldo');
  });

  it('pagar en otra moneda distinta de la del documento usa el tipo de cambio vigente', () => {
    const result = resolveForeignPayment({ pendingBase: 200_000, base: 'CLP', currency: 'USD', foreignMinor: 10_000, rate: 1000, isDocumentCurrency: false });
    expect(result).toEqual({ amountBase: 100_000, settles: false });
    const exact = resolveForeignPayment({ pendingBase: 100_000, base: 'CLP', currency: 'USD', foreignMinor: 10_000, rate: 1000, isDocumentCurrency: false });
    expect(exact.settles).toBe(true);
  });

  it('rechaza montos vacíos, no enteros o sin tipo de cambio', () => {
    const base = { pendingBase: 1000, base: 'CLP', currency: 'USD', rate: 1000, isDocumentCurrency: false };
    expect(() => resolveForeignPayment({ ...base, foreignMinor: 0 })).toThrow();
    expect(() => resolveForeignPayment({ ...base, foreignMinor: 1.5 })).toThrow();
    expect(() => resolveForeignPayment({ ...base, foreignMinor: 100, rate: 0 })).toThrow('tipo de cambio');
  });
});
