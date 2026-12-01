/**
 * Monedas del mundo (ISO 4217). Nada de esto está escrito a mano: los códigos,
 * los nombres en español, el símbolo y los decimales de cada moneda salen de
 * `Intl`, así que una moneda nueva del estándar aparece sola.
 *
 * La moneda funcional de la empresa es SIEMPRE el peso chileno: el SII, el F29
 * y la contabilidad se llevan en CLP. Las demás monedas son una vista o un
 * atributo del documento/pago (ver `convert.ts`), nunca la base del libro.
 */

export const BASE_CURRENCY = 'CLP';

export type CurrencyCode = string;

const CODE_PATTERN = /^[A-Z]{3}$/;

let supportedCache: ReadonlySet<string> | null = null;

function supported(): ReadonlySet<string> {
  if (!supportedCache) supportedCache = new Set(Intl.supportedValuesOf('currency'));
  return supportedCache;
}

/** `true` si es un código ISO de 3 letras que el motor de formato conoce. */
export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && CODE_PATTERN.test(value) && supported().has(value);
}

/** Todos los códigos de moneda que sabe formatear el entorno, ordenados. */
export function allCurrencyCodes(): string[] {
  return [...supported()].sort();
}

/** Decimales propios de la moneda (CLP y JPY 0, USD 2, KWD 3...). */
export function currencyDecimals(code: CurrencyCode): number {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
}

const namesCache = new Map<string, string>();

/** Nombre en español: «peso argentino», «dólar estadounidense»... */
export function currencyName(code: CurrencyCode): string {
  const cached = namesCache.get(code);
  if (cached) return cached;
  const name = new Intl.DisplayNames('es', { type: 'currency' }).of(code) ?? code;
  namesCache.set(code, name);
  return name;
}

/** Símbolo corto de la moneda (`$`, `€`, `US$`…) en el formato del sistema. */
export function currencySymbol(code: CurrencyCode): string {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((part) => part.type === 'currency')?.value ?? code;
}

/** Redondea al número de decimales de la moneda (aritmético, como el resto del sistema). */
export function roundToCurrency(amount: number, code: CurrencyCode): number {
  const factor = 10 ** currencyDecimals(code);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

/**
 * Formatea un monto en la moneda indicada. El peso chileno conserva su formato
 * histórico (`$1.250.000`, sin espacio); el resto usa su símbolo y sus propios
 * decimales (`US$1.234,50`, `ARS 1.500,00`).
 */
export function formatMoney(amount: number, code: CurrencyCode = BASE_CURRENCY): string {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: currencyDecimals(code),
    maximumFractionDigits: currencyDecimals(code),
  }).format(amount);
}
