/** IVA de Chile en basis points. Otro país pasa la tasa que su empresa configuró (`taxRateBps`). */
export const IVA_RATE_BPS = 1900;

export function calculateNeto(total: number, taxRateBps: number = IVA_RATE_BPS): number {
  return Math.round((total * 10_000) / (10_000 + taxRateBps));
}

export function calculateIva(neto: number, taxRateBps: number = IVA_RATE_BPS): number {
  return Math.round((neto * taxRateBps) / 10_000);
}

export function calculateTotal(neto: number, taxRateBps: number = IVA_RATE_BPS): number {
  return neto + calculateIva(neto, taxRateBps);
}

/**
 * Precio de venta al público de un producto del catálogo.
 *
 * Un producto exento no lleva IVA, así que su bruto es su propio neto. Cada
 * punto que persistía `Product.grossPrice` aplicaba `calculateTotal` a ciegas,
 * de modo que un exento quedaba guardado con un 19% que nunca se le cobra: el
 * mostrador del POS exhibía un precio y la boleta cobraba otro.
 */
export function calculateGrossPrice(neto: number, isExempt: boolean, taxRateBps: number = IVA_RATE_BPS): number {
  return isExempt ? neto : calculateTotal(neto, taxRateBps);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(amount);
}

export default { calculateNeto, calculateIva, calculateTotal, formatCurrency };
