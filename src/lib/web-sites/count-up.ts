/**
 * Cifras que «cuentan» al aparecer (sección «Cifras» con `theme.counters`).
 * Puro: toma el texto que escribió la persona ("+1.200", "98%", "4,9",
 * "15 años", "US$ 2.5M") y dice qué número animar y cómo volver a escribirlo
 * igual en cada cuadro. Si el texto no tiene un número claro, `null`: se pinta
 * tal cual, sin animar. Nunca inventa una cifra: el último cuadro es
 * exactamente el texto original.
 */

export interface Countable {
  prefix: string;
  suffix: string;
  /** Valor final. */
  target: number;
  decimals: number;
  /** Separador de miles que usó la persona ('' si no usó). */
  thousands: string;
  decimal: string;
}

const NUMBER_RE = /\d[\d.,]*/;

export function parseCountable(text: string): Countable | null {
  const match = NUMBER_RE.exec(text);
  if (!match || match.index === undefined) return null;
  // Un segundo número ("24/7", "1-2 días") se pinta tal cual: no hay una sola cifra que contar.
  if (NUMBER_RE.test(text.slice(match.index + match[0].length))) return null;
  const raw = match[0].replace(/[.,]+$/, '');
  const prefix = text.slice(0, match.index);
  const suffix = text.slice(match.index + raw.length);
  const dots = (raw.match(/\./g) ?? []).length;
  const commas = (raw.match(/,/g) ?? []).length;
  let thousands = '';
  let decimal = ',';
  let digits = raw;
  let decimals = 0;
  const groupsOk = (sep: string) =>
    raw
      .split(sep)
      .slice(1)
      .every((group) => group.length === 3);
  if (dots > 0 && commas > 0) {
    // El último separador es el decimal: "1.234,5" (Chile) o "1,234.5".
    const lastDot = raw.lastIndexOf('.');
    const lastComma = raw.lastIndexOf(',');
    thousands = lastDot > lastComma ? ',' : '.';
    decimal = lastDot > lastComma ? '.' : ',';
    const [whole = '', fraction = ''] = raw.split(decimal);
    if (
      !whole
        .split(thousands)
        .slice(1)
        .every((group) => group.length === 3)
    )
      return null;
    digits = `${whole.split(thousands).join('')}.${fraction}`;
    decimals = fraction.length;
  } else if (dots + commas > 0) {
    const sep = dots > 0 ? '.' : ',';
    const count = dots + commas;
    if (count > 1 || (groupsOk(sep) && raw.split(sep)[1]?.length === 3)) {
      // "1.200", "1.200.000" o "12,500": miles.
      if (!groupsOk(sep)) return null;
      thousands = sep;
      digits = raw.split(sep).join('');
    } else {
      // "4,9" o "2.5": decimal.
      decimal = sep;
      const [whole = '', fraction = ''] = raw.split(sep);
      digits = `${whole}.${fraction}`;
      decimals = fraction.length;
    }
  }
  const target = Number(digits);
  if (!Number.isFinite(target) || target <= 0 || decimals > 3) return null;
  // "Desde 1998": un año no se cuenta desde cero.
  if (!thousands && decimals === 0 && /^\d{4}$/.test(raw) && target >= 1900 && target <= 2100) return null;
  return { prefix, suffix, target, decimals, thousands, decimal };
}

/** El texto de un cuadro de la animación (con `value === target`, el texto original). */
export function formatCountable(countable: Countable, value: number): string {
  const fixed = Math.max(0, value).toFixed(countable.decimals);
  const [whole = '0', fraction] = fixed.split('.');
  const grouped = countable.thousands ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, countable.thousands) : whole;
  return `${countable.prefix}${grouped}${fraction !== undefined ? countable.decimal + fraction : ''}${countable.suffix}`;
}

/** Curva de la cuenta: rápida al principio y suave al llegar. `progress` 0–1. */
export function countEase(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return 1 - (1 - p) ** 3;
}
