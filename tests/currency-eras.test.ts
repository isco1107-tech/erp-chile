import { buildEras, currenciesBetween, currencyAt, hasPastEras } from '@/lib/currency/eras';
import { buildDisplayMoney } from '@/lib/currency/display';

const CAMBIO = '2026-12-01T12:00:00.000Z';
const eras = buildEras([{ fromCurrency: 'CLP', toCurrency: 'USD', changedAt: CAMBIO }], 'USD');

describe('eras de la moneda base', () => {
  it('sin cambios hay una sola era, la base actual', () => {
    const solo = buildEras([], 'CLP');
    expect(solo).toEqual([{ currency: 'CLP', until: null }]);
    expect(hasPastEras(solo)).toBe(false);
    expect(currencyAt(solo, '2020-01-01')).toBe('CLP');
  });

  it('lo creado antes del cambio sigue en la moneda anterior y lo de después en la nueva', () => {
    expect(currencyAt(eras, new Date('2026-11-30T23:59:59Z'))).toBe('CLP');
    expect(currencyAt(eras, CAMBIO)).toBe('USD');
    expect(currencyAt(eras, new Date('2026-12-02'))).toBe('USD');
  });

  it('una fecha ilegible o ausente cuenta como la moneda vigente', () => {
    expect(currencyAt(eras, undefined)).toBe('USD');
    expect(currencyAt(eras, null)).toBe('USD');
    expect(currencyAt(eras, 'no-es-fecha')).toBe('USD');
  });

  it('con varios cambios ordena por fecha aunque lleguen desordenados', () => {
    const tres = buildEras(
      [
        { fromCurrency: 'USD', toCurrency: 'EUR', changedAt: '2027-06-01T00:00:00Z' },
        { fromCurrency: 'CLP', toCurrency: 'USD', changedAt: '2026-12-01T00:00:00Z' },
      ],
      'EUR'
    );
    expect(currencyAt(tres, '2026-01-01')).toBe('CLP');
    expect(currencyAt(tres, '2027-01-01')).toBe('USD');
    expect(currencyAt(tres, '2027-07-01')).toBe('EUR');
  });

  it('lista las monedas que caen en un rango', () => {
    expect(currenciesBetween(eras, '2026-01-01', '2026-11-01')).toEqual(['CLP']);
    expect(currenciesBetween(eras, '2026-12-05', '2027-01-01')).toEqual(['USD']);
    expect(currenciesBetween(eras, '2026-11-15', '2026-12-15')).toEqual(['CLP', 'USD']);
    expect(currenciesBetween(eras, undefined, undefined)).toEqual(['CLP', 'USD']);
  });
});

describe('formateo congelado por era', () => {
  const money = buildDisplayMoney('USD', 'USD', null, eras);

  it('$1.500 CLP guardado antes del cambio NO se lee como 15,00 USD', () => {
    expect(money.formatBase(1500, '2026-11-01')).toBe('$1.500');
    expect(money.formatBase(1500, '2026-12-10')).toContain('15,00');
    expect(money.currencyOf('2026-11-01')).toBe('CLP');
  });

  it('sin fecha usa la moneda base vigente (comportamiento de siempre)', () => {
    expect(money.formatBase(1500)).toContain('15,00');
    expect(buildDisplayMoney('CLP', 'CLP', null).formatBase(1250000)).toBe('$1.250.000');
  });

  it('un registro anterior no se convierte con el tipo de cambio de hoy', () => {
    const conversion = buildDisplayMoney('USD', 'CLP', 1 / 1000, eras);
    expect(conversion.formatCurrency(1500, '2026-11-01')).toBe('$1.500');
    expect(conversion.formatCurrency(1_000_000, '2026-12-10')).toBe('$10.000.000');
  });

  it('una empresa que nunca cambió ignora la fecha', () => {
    const nunca = buildDisplayMoney('CLP', 'CLP', null, buildEras([], 'CLP'));
    expect(nunca.formatBase(1500, '1999-01-01')).toBe('$1.500');
  });
});
