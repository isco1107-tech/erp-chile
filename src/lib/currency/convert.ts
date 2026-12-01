import { z } from 'zod';
import { BASE_CURRENCY, isCurrencyCode, roundToCurrency, type CurrencyCode } from './codes';

/**
 * Tabla de tipos de cambio: pesos chilenos por UNA unidad de cada moneda
 * (`USD: 1031.5` = un dólar vale 1.031,5 pesos). `CLP` siempre vale 1.
 *
 * Convertir entre dos monedas cualesquiera pasa por el peso:
 * `monto × CLP-por-origen ÷ CLP-por-destino`. Si falta el tipo de cambio de
 * alguna de las dos, NO se inventa uno: la conversión devuelve `null`.
 */
export type ClpRateTable = Readonly<Record<CurrencyCode, number>>;

/** Pesos por unidad de `code`, o `null` si no hay tipo de cambio válido. */
export function clpPerUnit(code: CurrencyCode, rates: ClpRateTable): number | null {
  if (code === BASE_CURRENCY) return 1;
  const rate = rates[code];
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Convierte `amount` de una moneda a otra y lo redondea a los decimales de la de destino. */
export function convertAmount(amount: number, from: CurrencyCode, to: CurrencyCode, rates: ClpRateTable): number | null {
  if (!Number.isFinite(amount)) return null;
  if (from === to) return roundToCurrency(amount, to);
  const fromRate = clpPerUnit(from, rates);
  const toRate = clpPerUnit(to, rates);
  if (fromRate === null || toRate === null) return null;
  return roundToCurrency((amount * fromRate) / toRate, to);
}

/** Pesos chilenos → moneda de visualización. `null` si falta el tipo de cambio. */
export function fromClp(clp: number, to: CurrencyCode, rates: ClpRateTable): number | null {
  return convertAmount(clp, BASE_CURRENCY, to, rates);
}

/**
 * Equivalente en pesos de un monto en moneda extranjera al tipo de cambio dado
 * (el que queda CONGELADO en el documento o pago). CLP entero, como todo monto
 * contable del sistema.
 */
export function toClp(foreignAmount: number, exchangeRate: number): number {
  return Math.round(foreignAmount * exchangeRate);
}

/** Respuesta de la API pública de tipos de cambio (base USD), validada. */
const providerResponseSchema = z.object({
  result: z.literal('success'),
  time_last_update_unix: z.number().int().positive(),
  rates: z.record(z.string(), z.number()),
});

export interface ParsedRates {
  /** Instante en que el proveedor actualizó sus tasas. */
  providerUpdatedAt: Date;
  /** Unidades de cada moneda por 1 USD (el pivote), solo códigos y valores válidos. */
  perUsd: Record<CurrencyCode, number>;
}

/** Valida la respuesta del proveedor; descarta lo ilegible en vez de aceptarlo. `null` si no sirve. */
export function parseProviderRates(payload: unknown): ParsedRates | null {
  const parsed = providerResponseSchema.safeParse(payload);
  if (!parsed.success) return null;
  const perUsd: Record<string, number> = {};
  for (const [code, value] of Object.entries(parsed.data.rates)) {
    if (isCurrencyCode(code) && Number.isFinite(value) && value > 0) perUsd[code] = value;
  }
  // Sin USD ni CLP no hay cómo expresar nada en pesos.
  if (!perUsd.USD || !perUsd[BASE_CURRENCY]) return null;
  return { providerUpdatedAt: new Date(parsed.data.time_last_update_unix * 1000), perUsd };
}

/** Pesos por unidad de cada moneda, a partir de la tabla «unidades por dólar». */
export function clpTableFromUsdPivot(perUsd: Readonly<Record<CurrencyCode, number>>): Record<CurrencyCode, number> {
  const clp = perUsd[BASE_CURRENCY];
  if (!clp) return {};
  const table: Record<string, number> = {};
  for (const [code, perDollar] of Object.entries(perUsd)) {
    if (perDollar > 0) table[code] = clp / perDollar;
  }
  table[BASE_CURRENCY] = 1;
  return table;
}

/** Las tasas manuales de la empresa mandan sobre las automáticas, moneda por moneda. */
export function applyManualRates(auto: ClpRateTable, manual: Readonly<Record<CurrencyCode, number>>): Record<CurrencyCode, number> {
  const merged: Record<string, number> = { ...auto };
  for (const [code, rate] of Object.entries(manual)) {
    if (code !== BASE_CURRENCY && Number.isFinite(rate) && rate > 0) merged[code] = rate;
  }
  return merged;
}
