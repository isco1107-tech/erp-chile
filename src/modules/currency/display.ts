import { cookies } from 'next/headers';
import { isCurrencyCode, type CurrencyCode } from '@/lib/currency/codes';

/** Cookie con la moneda en que ESTA persona prefiere ver los montos. */
export const DISPLAY_CURRENCY_COOKIE = 'display-currency';

/** Moneda de visualización elegida (la base de la empresa si no hay o no es válida). */
export async function readDisplayCurrency(base: CurrencyCode): Promise<CurrencyCode> {
  const value = (await cookies()).get(DISPLAY_CURRENCY_COOKIE)?.value;
  return isCurrencyCode(value) ? value : base;
}
