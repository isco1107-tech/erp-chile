import { isChileCountry } from '@/lib/country';
import {
  genericIndicators,
  parseArgentinaIndicators,
  parseChileIndicators,
  type MarketIndicator,
} from '@/lib/currency/market-indicators';
import { getRateBook } from './rates.service';

/**
 * URLs fijas (nunca salen de una entrada del usuario). mindicador.cl publica
 * los valores oficiales del día (UF, dólar observado, euro, UTM); dolarapi.com
 * cotiza el dólar argentino varias veces al día.
 */
const CHILE_URL = 'https://mindicador.cl/api';
const ARGENTINA_URL = 'https://dolarapi.com/v1/dolares';
const FETCH_TIMEOUT_MS = 8_000;
/** Caché del servidor: el dato de Chile cambia una vez al día; el de Argentina, en minutos. */
const CHILE_REVALIDATE_S = 1800;
const ARGENTINA_REVALIDATE_S = 120;

async function fetchJson(url: string, revalidate: number): Promise<unknown | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'error', next: { revalidate } });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export interface CompanyIndicators {
  countryCode: string;
  indicators: MarketIndicator[];
}

/**
 * Indicadores según el país de la empresa: Chile → UF, dólar, euro y UTM;
 * Argentina → dólar oficial, blue, MEP y CCL; otros países → dólar y euro en su
 * moneda base (tabla diaria). Si el proveedor falla, la lista viene vacía: no
 * se inventa ni se arrastra un valor viejo sin fecha.
 */
export async function getCompanyIndicators(companyId: string, countryCode: string, baseCurrency: string): Promise<CompanyIndicators> {
  if (isChileCountry(countryCode)) {
    return { countryCode, indicators: parseChileIndicators(await fetchJson(CHILE_URL, CHILE_REVALIDATE_S)) };
  }
  if (countryCode === 'AR') {
    return { countryCode, indicators: parseArgentinaIndicators(await fetchJson(ARGENTINA_URL, ARGENTINA_REVALIDATE_S)) };
  }
  const book = await getRateBook(companyId, baseCurrency);
  return { countryCode, indicators: genericIndicators(baseCurrency, book.ratePerUnit, book.providerUpdatedAt) };
}
