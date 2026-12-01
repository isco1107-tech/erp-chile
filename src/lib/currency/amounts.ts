import type { CurrencyCode } from './codes';
import { minorFactor } from './minor';

/**
 * Montos de documentos y pagos en una moneda distinta de la base. Todo se
 * guarda en la unidad menor de la moneda base (la contabilidad, la cobranza y
 * los DTE trabajan con eso); el monto en la moneda original y el tipo de cambio
 * congelado se guardan al lado, solo para mostrar y para cobrar en esa moneda.
 */

/** Monto en unidad menor de `foreign` → unidad menor de la base, al tipo de cambio dado (unidades base por unidad `foreign`). */
export function foreignMinorToBaseMinor(foreignMinor: number, foreign: CurrencyCode, base: CurrencyCode, rate: number): number {
  return Math.round((foreignMinor / minorFactor(foreign)) * rate * minorFactor(base));
}

/** Monto en unidad menor de la base → unidad menor de `foreign`. */
export function baseMinorToForeignMinor(baseMinor: number, base: CurrencyCode, foreign: CurrencyCode, rate: number): number {
  return Math.round((baseMinor / minorFactor(base) / rate) * minorFactor(foreign));
}

export interface ForeignPaymentInput {
  /** Saldo pendiente del documento, en unidad menor de la base. */
  pendingBase: number;
  base: CurrencyCode;
  /** Moneda en que se paga. */
  currency: CurrencyCode;
  /** Monto pagado, en unidad menor de `currency`. */
  foreignMinor: number;
  /** Unidades base por unidad de `currency`. */
  rate: number;
  /** `true` si `currency` es la moneda del propio documento y `rate` su tipo de cambio congelado. */
  isDocumentCurrency: boolean;
}

export interface ForeignPaymentResult {
  /** Lo que se abona al documento, en unidad menor de la base. */
  amountBase: number;
  /** `true` si el pago salda el documento por completo. */
  settles: boolean;
}

/**
 * Cuánto abona a un documento un pago en otra moneda.
 *
 * - Pagando en la moneda del documento se valoriza al tipo de cambio CONGELADO
 *   del documento (no hay diferencia de cambio que registrar), y si el pago
 *   cubre el saldo en esa moneda se salda exacto: el redondeo de convertir de
 *   ida y vuelta nunca deja un saldo fantasma de uno o dos centavos.
 * - Pagando en otra moneda se valoriza al tipo de cambio vigente.
 *
 * Lanza si el pago supera el saldo.
 */
export function resolveForeignPayment(input: ForeignPaymentInput): ForeignPaymentResult {
  const { pendingBase, base, currency, foreignMinor, rate, isDocumentCurrency } = input;
  if (!Number.isInteger(foreignMinor) || foreignMinor <= 0) throw new Error('El monto debe ser mayor a cero');
  if (!(rate > 0)) throw new Error(`No hay tipo de cambio para ${currency}`);

  if (isDocumentCurrency) {
    const pendingForeign = baseMinorToForeignMinor(pendingBase, base, currency, rate);
    if (foreignMinor > pendingForeign) throw new Error('El monto supera el saldo pendiente del documento');
    if (foreignMinor === pendingForeign) return { amountBase: pendingBase, settles: true };
    return { amountBase: Math.min(foreignMinorToBaseMinor(foreignMinor, currency, base, rate), pendingBase), settles: false };
  }

  const amountBase = foreignMinorToBaseMinor(foreignMinor, currency, base, rate);
  if (amountBase <= 0) throw new Error('El monto es demasiado pequeño para la moneda base');
  if (amountBase > pendingBase) throw new Error('El monto supera el saldo pendiente del documento');
  return { amountBase, settles: amountBase === pendingBase };
}
