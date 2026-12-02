import { z } from 'zod';

/**
 * Indicadores de mercado del panel de inicio (UF, dólar, euro, UTM…). Lógica
 * pura: valida lo que responden los proveedores y lo deja en una forma común.
 * Lo que el proveedor no trae o trae ilegible se OMITE, jamás se rellena.
 */
export interface MarketIndicator {
  key: string;
  label: string;
  /** Valor principal (en `unit`). */
  value: number;
  /** Segundo valor cuando hay compra/venta; `value` es la venta. */
  buy?: number;
  /** Moneda en que viene `value` (ISO 4217). */
  unit: string;
  /** Fecha a la que corresponde el dato (UF y dólar observado son del día; el blue es de hace minutos). */
  asOf: Date;
}

const finite = z.number().finite().positive();

/** `https://mindicador.cl/api`: valores oficiales del día (UF, dólar observado, euro, UTM). */
const mindicadorItem = z.object({ valor: finite, fecha: z.string() });
const mindicadorRoot = z.record(z.string(), z.unknown());

const CHILE_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['uf', 'UF'],
  ['dolar', 'Dólar observado'],
  ['euro', 'Euro'],
  ['utm', 'UTM'],
];

export function parseChileIndicators(payload: unknown): MarketIndicator[] {
  const root = mindicadorRoot.safeParse(payload);
  if (!root.success) return [];
  const out: MarketIndicator[] = [];
  for (const [key, label] of CHILE_LABELS) {
    const item = mindicadorItem.safeParse(root.data[key]);
    if (!item.success) continue;
    const asOf = new Date(item.data.fecha);
    if (!Number.isNaN(asOf.getTime())) out.push({ key, label, value: item.data.valor, unit: 'CLP', asOf });
  }
  return out;
}

/** `https://dolarapi.com/v1/dolares`: cotizaciones de Argentina, varias veces al día. */
const dolarapiItem = z.object({
  casa: z.string(),
  nombre: z.string(),
  compra: finite.nullable().optional(),
  venta: finite.nullable().optional(),
  fechaActualizacion: z.string(),
});

const ARGENTINA_HOUSES: ReadonlyArray<readonly [string, string]> = [
  ['oficial', 'Dólar oficial'],
  ['blue', 'Dólar blue'],
  ['bolsa', 'Dólar MEP'],
  ['contadoconliqui', 'Dólar CCL'],
];

export function parseArgentinaIndicators(payload: unknown): MarketIndicator[] {
  const parsed = z.array(dolarapiItem).safeParse(payload);
  if (!parsed.success) return [];
  const out: MarketIndicator[] = [];
  for (const [casa, label] of ARGENTINA_HOUSES) {
    const item = parsed.data.find((row) => row.casa === casa);
    const asOf = item ? new Date(item.fechaActualizacion) : null;
    if (!item || !asOf || Number.isNaN(asOf.getTime())) continue;
    const value = item.venta ?? item.compra;
    if (!value) continue;
    out.push({ key: casa, label, value, buy: item.compra ?? undefined, unit: 'ARS', asOf });
  }
  return out;
}

/** Dólar y euro en la moneda base, desde la tabla diaria de tipos de cambio. Sin tasa, se omite. */
export function genericIndicators(base: string, ratePerUnit: Readonly<Record<string, number>>, asOf: Date | null): MarketIndicator[] {
  if (!asOf) return [];
  const out: MarketIndicator[] = [];
  for (const [code, label] of [['USD', 'Dólar'], ['EUR', 'Euro']] as const) {
    const rate = ratePerUnit[code];
    if (code !== base && Number.isFinite(rate) && rate > 0) out.push({ key: code, label, value: rate, unit: base, asOf });
  }
  return out;
}
