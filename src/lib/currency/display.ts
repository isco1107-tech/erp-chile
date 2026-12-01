import { formatMoney, roundToCurrency, type CurrencyCode } from './codes';
import { fromMinor } from './minor';

/**
 * Cómo se MUESTRAN los montos. Lo guardado está en la unidad menor de la moneda
 * BASE de la empresa; la moneda de visualización solo cambia la vista. Sin tipo
 * de cambio para la moneda elegida vuelve a la base, nunca a un número inventado.
 */
export interface DisplayMoney {
  /** Moneda base de la empresa (en la que está guardado todo). */
  base: CurrencyCode;
  /** Moneda en que realmente se muestra (la base si no había tipo de cambio). */
  currency: CurrencyCode;
  /** Unidades base por unidad de `currency` (1 si es la base). */
  ratePerUnit: number;
  /** Recibe un monto guardado (unidad menor de la base) y lo muestra con su símbolo, en la moneda de visualización. */
  formatCurrency: (stored: number) => string;
  /** Igual, pero SIEMPRE en la moneda base: para formularios, saldos que se pagan y todo lo que debe cuadrar con el libro. */
  formatBase: (stored: number) => string;
}

export function buildDisplayMoney(base: CurrencyCode, requested: CurrencyCode, ratePerUnit: number | null): DisplayMoney {
  const formatBase = (stored: number) => formatMoney(fromMinor(stored, base), base);
  if (requested === base || ratePerUnit === null || !(ratePerUnit > 0)) {
    return { base, currency: base, ratePerUnit: 1, formatCurrency: formatBase, formatBase };
  }
  return {
    base,
    currency: requested,
    ratePerUnit,
    formatBase,
    formatCurrency: (stored) => formatMoney(roundToCurrency(fromMinor(stored, base) / ratePerUnit, requested), requested),
  };
}
