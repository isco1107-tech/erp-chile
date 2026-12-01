import { allCurrencyCodes, currencyDecimals, currencyName, formatMoney, isCurrencyCode, roundToCurrency } from '@/lib/currency/codes';
import { applyManualRates, convertAmount, parseProviderRates, rateTableFromUsdPivot, toBaseAmount } from '@/lib/currency/convert';
import { buildDisplayMoney } from '@/lib/currency/display';
import { fromMinor, minorFactor, toMinor } from '@/lib/currency/minor';

const RATES = { CLP: 1, USD: 1000, ARS: 0.8, EUR: 1100, JPY: 6.5, KWD: 3300 };

describe('catálogo de monedas', () => {
  it('reconoce códigos ISO y rechaza basura', () => {
    expect(isCurrencyCode('USD')).toBe(true);
    expect(isCurrencyCode('ARS')).toBe(true);
    expect(isCurrencyCode('usd')).toBe(false);
    expect(isCurrencyCode('XXXX')).toBe(false);
    expect(isCurrencyCode(null)).toBe(false);
    expect(allCurrencyCodes().length).toBeGreaterThan(100);
  });

  it('usa los decimales propios de cada moneda', () => {
    expect(currencyDecimals('CLP')).toBe(0);
    expect(currencyDecimals('JPY')).toBe(0);
    expect(currencyDecimals('USD')).toBe(2);
    expect(currencyDecimals('KWD')).toBe(3);
    expect(roundToCurrency(1.005, 'USD')).toBe(1.01);
  });

  it('da el nombre en español y mantiene el formato del peso chileno', () => {
    expect(currencyName('ARS')).toBe('peso argentino');
    expect(formatMoney(1250000)).toBe('$1.250.000');
    expect(formatMoney(1234.5, 'USD')).toContain('1.234,50');
  });
});

describe('conversión', () => {
  it('convierte pasando por el peso, con los decimales del destino', () => {
    expect(convertAmount(1_031_000, 'CLP', 'USD', RATES)).toBe(1031);
    expect(convertAmount(1000, 'CLP', 'ARS', RATES)).toBe(1250);
    expect(convertAmount(100, 'USD', 'EUR', RATES)).toBe(90.91);
    expect(convertAmount(100, 'USD', 'CLP', RATES)).toBe(100000);
    expect(convertAmount(1000, 'CLP', 'JPY', RATES)).toBe(154);
  });

  it('no inventa un tipo de cambio que no existe', () => {
    expect(convertAmount(100, 'USD', 'GBP', RATES)).toBeNull();
    expect(convertAmount(1000, 'CLP', 'GBP', RATES)).toBeNull();
    expect(convertAmount(Number.NaN, 'USD', 'CLP', RATES)).toBeNull();
    expect(convertAmount(1, 'USD', 'ARS', { ...RATES, ARS: 0 })).toBeNull();
  });

  it('misma moneda: no cambia el monto', () => {
    expect(convertAmount(12.345, 'USD', 'USD', RATES)).toBe(12.35);
  });

  it('el equivalente en pesos de un monto extranjero es un entero', () => {
    expect(toBaseAmount(1234.56, 1031.37, 'CLP')).toBe(1_273_288);
    expect(Number.isInteger(toBaseAmount(0.01, 1031.37, 'CLP'))).toBe(true);
    expect(toBaseAmount(10, 1.0825, 'USD')).toBe(10.83);
  });
});

describe('tasas del proveedor y manuales', () => {
  const payload = {
    result: 'success',
    time_last_update_unix: 1796083351,
    rates: { USD: 1, CLP: 1000, ARS: 1500, EUR: 0.9, ZZZ: 5, BAD: 7, JPY: -3 },
  };

  it('acepta solo códigos y valores válidos', () => {
    const parsed = parseProviderRates(payload);
    expect(parsed?.perUsd).toEqual({ USD: 1, CLP: 1000, ARS: 1500, EUR: 0.9 });
    expect(parsed?.providerUpdatedAt.toISOString()).toBe('2026-12-01T00:02:31.000Z');
  });

  it('rechaza respuestas rotas o sin pivote', () => {
    expect(parseProviderRates({ result: 'error' })).toBeNull();
    expect(parseProviderRates(null)).toBeNull();
    expect(parseProviderRates({ ...payload, rates: { ARS: 1500 } })).toBeNull();
  });

  it('expresa todo en pesos por unidad', () => {
    const table = rateTableFromUsdPivot({ USD: 1, CLP: 1000, ARS: 1500, EUR: 0.9 }, 'CLP');
    expect(table.CLP).toBe(1);
    expect(table.USD).toBe(1000);
    expect(table.ARS).toBeCloseTo(0.6667, 4);
    expect(table.EUR).toBeCloseTo(1111.11, 2);
  });

  it('la tasa manual de la empresa pisa a la automática y nunca al peso', () => {
    const merged = applyManualRates(RATES, { USD: 1050, CLP: 5, GBP: 0, EUR: -1 }, 'CLP');
    expect(merged.USD).toBe(1050);
    expect(merged.EUR).toBe(1100);
    expect(merged.GBP).toBeUndefined();
    expect(merged.CLP).toBe(1);
  });
});

describe('moneda base de otro país', () => {
  it('la tabla se expresa en la moneda base de la empresa', () => {
    const table = rateTableFromUsdPivot({ USD: 1, CLP: 1000, MXN: 20, EUR: 0.9 }, 'MXN');
    expect(table.MXN).toBe(1);
    expect(table.USD).toBe(20);
    expect(table.CLP).toBe(0.02);
    expect(rateTableFromUsdPivot({ USD: 1, CLP: 1000 }, 'MXN')).toEqual({});
  });

  it('unidad menor: centavos en USD, pesos enteros en CLP', () => {
    expect(minorFactor('USD')).toBe(100);
    expect(minorFactor('CLP')).toBe(1);
    expect(toMinor(12.34, 'USD')).toBe(1234);
    expect(toMinor(19.99, 'USD')).toBe(1999);
    expect(toMinor(1250000, 'CLP')).toBe(1250000);
    expect(fromMinor(1234, 'USD')).toBe(12.34);
  });

  it('muestra lo guardado en la moneda base, o convertido a otra', () => {
    expect(buildDisplayMoney('CLP', 'CLP', null).formatCurrency(1250000)).toBe('$1.250.000');
    expect(buildDisplayMoney('USD', 'USD', null).formatCurrency(123456)).toContain('1.234,56');
    // 10.000,00 USD guardados (1.000.000 centavos) vistos en pesos a 1.000 por dólar.
    expect(buildDisplayMoney('USD', 'CLP', 1 / 1000).formatCurrency(1_000_000)).toBe('$10.000.000');
    // Sin tipo de cambio vuelve a la base.
    expect(buildDisplayMoney('USD', 'ARS', null).currency).toBe('USD');
  });
});
