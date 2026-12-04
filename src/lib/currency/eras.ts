import type { CurrencyCode } from './codes';

/**
 * Eras de la moneda base. Los montos guardados no anotan su moneda: lo
 * registrado ANTES de un cambio de moneda base sigue en la unidad menor de la
 * moneda anterior, y se muestra así (congelado, jamás convertido). Cada era es
 * una moneda y el instante en que terminó; la última (`until: null`) es la actual.
 * Se compara contra el `createdAt` del registro, no contra su fecha contable:
 * un documento con fecha retroactiva creado después del cambio ya está en la nueva.
 */
export interface BaseCurrencyEra {
  currency: CurrencyCode;
  /** ISO. Fin de la era (exclusivo); `null` = es la moneda base vigente. */
  until: string | null;
}

export interface BaseCurrencyChangeRow {
  fromCurrency: string;
  toCurrency: string;
  changedAt: Date | string;
}

/**
 * Instante en que se guardó un registro; lo que no se puede leer cuenta como «ahora» (la moneda vigente).
 * A propósito NO acepta números: `lista.map(formatCurrency)` pasaría el índice como segundo argumento.
 */
export type MoneyAt = Date | string | null | undefined;

function toTime(at: MoneyAt): number | null {
  if (at === null || at === undefined) return null;
  const time = at instanceof Date ? at.getTime() : new Date(at).getTime();
  return Number.isFinite(time) ? time : null;
}

/** Eras de la empresa, de la más antigua a la vigente. Sin cambios: una sola era, la base actual. */
export function buildEras(changes: readonly BaseCurrencyChangeRow[], currentBase: CurrencyCode): BaseCurrencyEra[] {
  const sorted = [...changes].sort((a, b) => (toTime(a.changedAt) ?? 0) - (toTime(b.changedAt) ?? 0));
  const eras: BaseCurrencyEra[] = sorted.map((change) => ({
    currency: change.fromCurrency,
    until: new Date(toTime(change.changedAt) ?? 0).toISOString(),
  }));
  eras.push({ currency: currentBase, until: null });
  return eras;
}

/** Moneda en que está guardado un registro creado en `at`. */
export function currencyAt(eras: readonly BaseCurrencyEra[], at: MoneyAt): CurrencyCode {
  const current = eras[eras.length - 1]?.currency ?? 'CLP';
  const time = toTime(at);
  if (time === null) return current;
  for (const era of eras) {
    if (era.until === null) return era.currency;
    if (time < new Date(era.until).getTime()) return era.currency;
  }
  return current;
}

/** ¿Hubo cambios de moneda base? Con una sola era no hay nada que congelar. */
export function hasPastEras(eras: readonly BaseCurrencyEra[]): boolean {
  return eras.length > 1;
}

/** Monedas distintas que aparecen entre `from` y ahora (para avisar que un total mezcla monedas). */
export function currenciesBetween(eras: readonly BaseCurrencyEra[], from: MoneyAt, to: MoneyAt = new Date()): CurrencyCode[] {
  const start = toTime(from) ?? Number.NEGATIVE_INFINITY;
  const end = toTime(to) ?? Number.POSITIVE_INFINITY;
  const found: CurrencyCode[] = [];
  let eraStart = Number.NEGATIVE_INFINITY;
  for (const era of eras) {
    const eraEnd = era.until === null ? Number.POSITIVE_INFINITY : new Date(era.until).getTime();
    if (eraStart <= end && eraEnd > start && !found.includes(era.currency)) found.push(era.currency);
    eraStart = eraEnd;
  }
  return found;
}
