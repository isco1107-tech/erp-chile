/**
 * Historial de precios de lista y cola de etiquetas de góndola.
 *
 * Funciones puras: el servicio (`price-history.service.ts`) las usa para decidir
 * si un cambio de producto merece una fila en `ProductPriceChange` y para armar
 * la cola de etiquetas por imprimir. Los montos van en la unidad menor de la
 * moneda base, igual que `Product.netPrice`/`grossPrice`.
 */

export interface ListPrice {
  netPrice: number;
  grossPrice: number;
}

export interface PriceChangeValues {
  previousNetPrice: number;
  netPrice: number;
  previousGrossPrice: number;
  grossPrice: number;
}

/**
 * El cambio que hay que anotar, o `null` si el precio de lista quedó igual.
 * Basta con que cambie uno de los dos: marcar un producto como exento cambia el
 * bruto sin tocar el neto, y la etiqueta (que muestra el bruto) queda vieja.
 */
export function priceChangeOf(before: ListPrice, after: ListPrice): PriceChangeValues | null {
  if (before.netPrice === after.netPrice && before.grossPrice === after.grossPrice) return null;
  return {
    previousNetPrice: before.netPrice,
    netPrice: after.netPrice,
    previousGrossPrice: before.grossPrice,
    grossPrice: after.grossPrice,
  };
}

/** Variación del precio bruto en puntos básicos (10.000 = 100 %); `null` si antes era 0. */
export function priceVariationBps(change: Pick<PriceChangeValues, 'previousGrossPrice' | 'grossPrice'>): number | null {
  if (change.previousGrossPrice <= 0) return null;
  return Math.round(((change.grossPrice - change.previousGrossPrice) / change.previousGrossPrice) * 10_000);
}

export interface PendingChange {
  productId: string;
  grossPrice: number;
  previousGrossPrice: number;
  createdAt: Date;
}

export interface PendingLabel {
  productId: string;
  /** Precio que va en la etiqueta nueva: el del último cambio sin imprimir. */
  grossPrice: number;
  /** Precio de la etiqueta que hoy está en la góndola: el anterior al primer cambio sin imprimir. */
  shelfGrossPrice: number;
  changedAt: Date;
}

/**
 * Un producto por fila aunque haya cambiado varias veces desde la última
 * etiqueta: lo que importa es el precio de la góndola (antes del primer cambio
 * pendiente) contra el de hoy (el último). Si después de varios cambios el
 * precio volvió al que ya está impreso, no hace falta etiqueta nueva y el
 * producto no entra a la cola. Orden: el cambio más reciente primero.
 */
export function pendingLabelsFrom(changes: readonly PendingChange[]): PendingLabel[] {
  const byProduct = new Map<string, { first: PendingChange; last: PendingChange }>();
  for (const change of changes) {
    const entry = byProduct.get(change.productId);
    if (!entry) {
      byProduct.set(change.productId, { first: change, last: change });
      continue;
    }
    if (change.createdAt < entry.first.createdAt) entry.first = change;
    if (change.createdAt >= entry.last.createdAt) entry.last = change;
  }
  const pending: PendingLabel[] = [];
  for (const [productId, { first, last }] of byProduct) {
    if (first.previousGrossPrice === last.grossPrice) continue;
    pending.push({ productId, grossPrice: last.grossPrice, shelfGrossPrice: first.previousGrossPrice, changedAt: last.createdAt });
  }
  return pending.sort((a, b) => b.changedAt.getTime() - a.changedAt.getTime());
}

/** Tope de productos que la cola carga de una vez en la pantalla de etiquetas. */
export const MAX_PENDING_LABELS = 500;
