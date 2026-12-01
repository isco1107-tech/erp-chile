import { BASE_CURRENCY, formatMoney, type CurrencyCode } from './codes';
import { convertAmount } from './convert';

/**
 * Vista de montos en otra moneda. Todo lo guardado está en pesos; esto solo
 * cambia cómo se MUESTRA. Sin tipo de cambio para la moneda elegida, vuelve a
 * pesos en vez de mostrar un número inventado.
 */
export interface DisplayMoney {
  /** Moneda en que realmente se muestra (CLP si no había tipo de cambio). */
  currency: CurrencyCode;
  /** Pesos por unidad de `currency` (1 si es CLP). */
  clpPerUnit: number;
  /** Misma firma que `formatCurrency` de `lib/chile/tax`: recibe pesos. */
  formatCurrency: (clp: number) => string;
}

export function buildDisplayMoney(requested: CurrencyCode, clpPerUnit: number | null): DisplayMoney {
  if (requested === BASE_CURRENCY || clpPerUnit === null || !(clpPerUnit > 0)) {
    return { currency: BASE_CURRENCY, clpPerUnit: 1, formatCurrency: (clp) => formatMoney(clp, BASE_CURRENCY) };
  }
  const rates = { [requested]: clpPerUnit };
  return {
    currency: requested,
    clpPerUnit,
    formatCurrency: (clp) => {
      const converted = convertAmount(clp, BASE_CURRENCY, requested, rates);
      return converted === null ? formatMoney(clp, BASE_CURRENCY) : formatMoney(converted, requested);
    },
  };
}
