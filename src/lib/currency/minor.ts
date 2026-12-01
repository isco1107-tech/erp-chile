import { currencyDecimals, type CurrencyCode } from './codes';

/**
 * Unidad menor. Todo monto guardado en la base está en la unidad menor de la
 * moneda base de su empresa: pesos enteros para CLP (0 decimales), centavos
 * para USD/EUR (2). Estas funciones son el ÚNICO puente entre esa unidad y el
 * número «de verdad» (12,34) que ve y escribe la persona.
 */

/** Cuántas unidades menores hay en una mayor: CLP 1, USD 100, KWD 1000. */
export function minorFactor(code: CurrencyCode): number {
  return 10 ** currencyDecimals(code);
}

/** 12,34 USD → 1234. */
export function toMinor(major: number, code: CurrencyCode): number {
  return Math.round((major + Number.EPSILON * Math.sign(major)) * minorFactor(code));
}

/** 1234 → 12,34 USD. */
export function fromMinor(minor: number, code: CurrencyCode): number {
  return minor / minorFactor(code);
}
