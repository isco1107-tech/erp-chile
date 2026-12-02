import { genericIndicators, parseArgentinaIndicators, parseChileIndicators } from '@/lib/currency/market-indicators';

describe('indicadores de mercado', () => {
  it('Chile: toma UF, dólar, euro y UTM y omite lo ausente', () => {
    const out = parseChileIndicators({
      uf: { valor: 41446.78, fecha: '2026-12-01T03:00:00.000Z' },
      dolar: { valor: 1034.97, fecha: '2026-12-01T03:00:00.000Z' },
      utm: { valor: 0, fecha: '2026-12-01T03:00:00.000Z' },
    });
    expect(out.map((i) => i.key)).toEqual(['uf', 'dolar']);
    expect(out[0].unit).toBe('CLP');
  });

  it('Chile: una respuesta ilegible da lista vacía', () => {
    expect(parseChileIndicators('basura')).toEqual([]);
    expect(parseChileIndicators({ uf: { valor: 'x' } })).toEqual([]);
  });

  it('Argentina: oficial, blue, MEP y CCL con compra y venta', () => {
    const out = parseArgentinaIndicators([
      { casa: 'oficial', nombre: 'Oficial', compra: 1590, venta: 1640, fechaActualizacion: '2026-12-01T18:00:00.000Z' },
      { casa: 'blue', nombre: 'Blue', compra: 1645, venta: 1665, fechaActualizacion: '2026-12-01T20:57:00.000Z' },
      { casa: 'cripto', nombre: 'Cripto', compra: 1, venta: 1, fechaActualizacion: '2026-12-01T20:57:00.000Z' },
    ]);
    expect(out.map((i) => i.key)).toEqual(['oficial', 'blue']);
    expect(out[1]).toMatchObject({ value: 1665, buy: 1645, unit: 'ARS' });
  });

  it('otros países: sin tasa o sin fecha no se inventa nada', () => {
    expect(genericIndicators('MXN', { USD: 18.5 }, null)).toEqual([]);
    const out = genericIndicators('MXN', { USD: 18.5, MXN: 1 }, new Date());
    expect(out.map((i) => i.key)).toEqual(['USD']);
  });
});
