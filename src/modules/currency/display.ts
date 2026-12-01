import { cookies } from 'next/headers';
import { BASE_CURRENCY, isCurrencyCode, type CurrencyCode } from '@/lib/currency/codes';

/** Cookie con la moneda en que ESTA persona prefiere ver los montos. */
export const DISPLAY_CURRENCY_COOKIE = 'display-currency';

/** Moneda de visualización elegida (peso chileno si no hay o no es válida). */
export async function readDisplayCurrency(): Promise<CurrencyCode> {
  const value = (await cookies()).get(DISPLAY_CURRENCY_COOKIE)?.value;
  return isCurrencyCode(value) ? value : BASE_CURRENCY;
}
