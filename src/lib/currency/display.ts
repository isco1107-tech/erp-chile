import { formatMoney, roundToCurrency, type CurrencyCode } from './codes';
import { fromMinor } from './minor';
import { currencyAt, type BaseCurrencyEra, type MoneyAt } from './eras';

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
  /**
   * Recibe un monto guardado (unidad menor de la base) y lo muestra con su símbolo, en la moneda de visualización.
   * `at` = cuándo se guardó el registro: si fue antes de un cambio de moneda base, se muestra congelado en la
   * moneda de entonces (sin convertir ni aplicar la moneda de visualización).
   */
  formatCurrency: (stored: number, at?: MoneyAt) => string;
  /** Igual, pero SIEMPRE en la moneda base (la de la era del registro si se pasa `at`): para formularios, saldos que se pagan y todo lo que debe cuadrar con el libro. */
  formatBase: (stored: number, at?: MoneyAt) => string;
  /** Moneda en que está guardado un registro creado en `at` (la base vigente si no hubo cambios o no se pasa). */
  currencyOf: (at?: MoneyAt) => CurrencyCode;
}

export function buildDisplayMoney(base: CurrencyCode, requested: CurrencyCode, ratePerUnit: number | null, eras: readonly BaseCurrencyEra[] = []): DisplayMoney {
  // Sin eras (empresa que nunca cambió su moneda base) todo es la base vigente.
  const currencyOf = (at?: MoneyAt): CurrencyCode => (eras.length > 1 && at !== undefined ? currencyAt(eras, at) : base);
  const formatBase = (stored: number, at?: MoneyAt) => {
    const code = currencyOf(at);
    return formatMoney(fromMinor(stored, code), code);
  };
  if (requested === base || ratePerUnit === null || !(ratePerUnit > 0)) {
    return { base, currency: base, ratePerUnit: 1, formatCurrency: formatBase, formatBase, currencyOf };
  }
  return {
    base,
    currency: requested,
    ratePerUnit,
    formatBase,
    currencyOf,
    formatCurrency: (stored, at) => {
      // Un registro de una era anterior ya está en otra moneda: la conversión de hoy no le corresponde.
      if (currencyOf(at) !== base) return formatBase(stored, at);
      return formatMoney(roundToCurrency(fromMinor(stored, base) / ratePerUnit, requested), requested);
    },
  };
}
