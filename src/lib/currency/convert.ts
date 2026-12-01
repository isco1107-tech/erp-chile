import { z } from 'zod';
import { isCurrencyCode, roundToCurrency, type CurrencyCode } from './codes';

/**
 * Tabla de tipos de cambio de UNA empresa: unidades de su moneda BASE por UNA
 * unidad de cada moneda (`USD: 1031.5` en una empresa chilena = un dólar vale
 * 1.031,5 pesos; la moneda base misma vale 1).
 *
 * Convertir entre dos monedas cualesquiera pasa por la base:
 * `monto × base-por-origen ÷ base-por-destino`. Si falta el tipo de cambio de
 * alguna de las dos, NO se inventa uno: la conversión devuelve `null`.
 */
export type RateTable = Readonly<Record<CurrencyCode, number>>;

/** Unidades base por unidad de `code`, o `null` si no hay tipo de cambio válido. */
export function ratePerUnit(code: CurrencyCode, rates: RateTable): number | null {
  const rate = rates[code];
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Convierte `amount` (en unidades mayores) de una moneda a otra, redondeado a los decimales de la de destino. */
export function convertAmount(amount: number, from: CurrencyCode, to: CurrencyCode, rates: RateTable): number | null {
  if (!Number.isFinite(amount)) return null;
  if (from === to) return roundToCurrency(amount, to);
  const fromRate = ratePerUnit(from, rates);
  const toRate = ratePerUnit(to, rates);
  if (fromRate === null || toRate === null) return null;
  return roundToCurrency((amount * fromRate) / toRate, to);
}

/**
 * Equivalente en la moneda base de un monto en moneda extranjera al tipo de
 * cambio dado (el que queda CONGELADO en el documento o pago), en unidades
 * mayores de la base y redondeado a sus decimales.
 */
export function toBaseAmount(foreignAmount: number, exchangeRate: number, base: CurrencyCode): number {
  return roundToCurrency(foreignAmount * exchangeRate, base);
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
  // Sin el pivote (USD) no hay cómo expresar nada.
  if (!perUsd.USD) return null;
  return { providerUpdatedAt: new Date(parsed.data.time_last_update_unix * 1000), perUsd };
}

/**
 * Unidades base por unidad de cada moneda, a partir de la tabla «unidades por
 * dólar». Sin la moneda base en la tabla no hay forma de expresar nada: `{}`.
 */
export function rateTableFromUsdPivot(perUsd: Readonly<Record<CurrencyCode, number>>, base: CurrencyCode): Record<CurrencyCode, number> {
  const basePerDollar = perUsd[base];
  if (!basePerDollar) return {};
  const table: Record<string, number> = {};
  for (const [code, perDollar] of Object.entries(perUsd)) {
    if (perDollar > 0) table[code] = basePerDollar / perDollar;
  }
  table[base] = 1;
  return table;
}

/** Las tasas manuales de la empresa mandan sobre las automáticas, moneda por moneda (la base siempre vale 1). */
export function applyManualRates(auto: RateTable, manual: Readonly<Record<CurrencyCode, number>>, base: CurrencyCode): Record<CurrencyCode, number> {
  const merged: Record<string, number> = { ...auto };
  for (const [code, rate] of Object.entries(manual)) {
    if (code !== base && Number.isFinite(rate) && rate > 0) merged[code] = rate;
  }
  return merged;
}
