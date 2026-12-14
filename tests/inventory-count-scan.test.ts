/**
 * Escaneo en la toma de inventario, incluidas las etiquetas de balanza.
 *
 * Reglas que estos tests protegen:
 *  - un código del catálogo (SKU, EAN, empaque) gana siempre sobre la lectura como etiqueta;
 *  - una etiqueta de peso suma los kilos impresos al producto de su PLU;
 *  - una etiqueta de precio suma precio impreso ÷ precio con IVA del catálogo, al gramo;
 *  - nunca se adivina: dígito verificador malo, PLU fuera del conteo o producto sin precio se rechazan;
 *  - sin formato de balanza configurado, un EAN de prefijo 2x es un código desconocido más;
 *  - las sumas sucesivas no arrastran error de coma flotante.
 */

import { addCounted, buildCountScanIndex, resolveCountScan, type CountScanLine } from '@/lib/inventory/count-scan';
import { buildScaleLabel, type ScaleLabelFormat } from '@/lib/pos/scale-label';

const FORMAT: ScaleLabelFormat = { codeLength: 5, rules: [{ prefix: '20', mode: 'WEIGHT' }, { prefix: '21', mode: 'PRICE' }] };

const LINES: CountScanLine[] = [
  { id: 'l-queso', sku: 'QUESO-01', name: 'Queso gauda', barcode: null, packagings: [], scaleCode: '123', grossPrice: 9990 },
  { id: 'l-pan', sku: 'PAN-01', name: 'Pan amasado', barcode: null, packagings: [], scaleCode: '45', grossPrice: 0 },
  {
    id: 'l-bebida',
    sku: 'BEB-01',
    name: 'Bebida 1,5 L',
    barcode: '7801234567890',
    packagings: [{ barcode: '17801234567897', factor: 6, name: 'Pack x6' }],
    scaleCode: null,
    grossPrice: 1590,
  },
];
const index = buildCountScanIndex(LINES);

describe('resolveCountScan', () => {
  it('SKU, EAN y empaque suman 1 o las unidades del empaque', () => {
    expect(resolveCountScan('beb-01', index, FORMAT)).toMatchObject({ ok: true, lineId: 'l-bebida', quantity: 1 });
    expect(resolveCountScan('7801234567890', index, FORMAT)).toMatchObject({ ok: true, lineId: 'l-bebida', quantity: 1 });
    expect(resolveCountScan('17801234567897', index, FORMAT)).toMatchObject({ ok: true, lineId: 'l-bebida', quantity: 6 });
  });

  it('una etiqueta de peso suma los kilos impresos al producto de su PLU', () => {
    const label = buildScaleLabel('20', '123', 512, 5);
    expect(resolveCountScan(label, index, FORMAT)).toEqual({ ok: true, lineId: 'l-queso', quantity: 0.512, label: 'Queso gauda (balanza 0,512 kg)' });
  });

  it('una etiqueta de precio se convierte a kilos con el precio con IVA del catálogo', () => {
    const label = buildScaleLabel('21', '123', 4995, 5);
    expect(resolveCountScan(label, index, FORMAT)).toMatchObject({ ok: true, lineId: 'l-queso', quantity: 0.5 });
  });

  it('una etiqueta de precio de un producto sin precio se rechaza', () => {
    const result = resolveCountScan(buildScaleLabel('21', '45', 1000, 5), index, FORMAT);
    expect(result.ok).toBe(false);
  });

  it('rechaza el dígito verificador malo y el PLU que no está en el conteo', () => {
    const good = buildScaleLabel('20', '123', 512, 5);
    const bad = `${good.slice(0, 12)}${(Number(good[12]) + 1) % 10}`;
    expect(resolveCountScan(bad, index, FORMAT)).toMatchObject({ ok: false, error: expect.stringContaining('dígito verificador') });
    expect(resolveCountScan(buildScaleLabel('20', '999', 512, 5), index, FORMAT)).toMatchObject({
      ok: false,
      error: expect.stringContaining('PLU 999'),
    });
  });

  it('sin formato de balanza, un EAN 20… es solo un código desconocido', () => {
    expect(resolveCountScan(buildScaleLabel('20', '123', 512, 5), index, null)).toMatchObject({
      ok: false,
      error: expect.stringContaining('no está en este conteo'),
    });
  });

  it('un código del catálogo que parece etiqueta de balanza gana como código', () => {
    const lookalike = buildScaleLabel('20', '123', 512, 5);
    const withBarcode = buildCountScanIndex([{ ...LINES[2]!, barcode: lookalike }, LINES[0]!]);
    expect(resolveCountScan(lookalike, withBarcode, FORMAT)).toMatchObject({ ok: true, lineId: 'l-bebida', quantity: 1 });
  });
});

describe('addCounted', () => {
  it('suma al milésimo sin error de coma flotante', () => {
    expect(addCounted(0.1, 0.2)).toBe(0.3);
    expect(addCounted(null, 0.512)).toBe(0.512);
    expect(addCounted(1.005, 0.512)).toBe(1.517);
  });
});
