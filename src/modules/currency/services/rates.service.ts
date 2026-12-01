import { prisma } from '@/lib/prisma';
import { BASE_CURRENCY, isCurrencyCode, type CurrencyCode } from '@/lib/currency/codes';
import { applyManualRates, clpTableFromUsdPivot, parseProviderRates } from '@/lib/currency/convert';

/**
 * Proveedor público de tipos de cambio (sin llave, ~160 monedas, una
 * actualización diaria). Va fijo en el código: nunca sale de una entrada del
 * usuario, así que no hay nada que validar contra SSRF.
 */
const PROVIDER_URL = 'https://open.er-api.com/v6/latest/USD';
const FETCH_TIMEOUT_MS = 15_000;

export interface RefreshResult {
  currencies: number;
  providerUpdatedAt: Date;
}

/**
 * Lee las tasas del proveedor y las guarda (una fila por moneda). Si el
 * proveedor falla o responde algo ilegible NO se toca lo guardado: es mejor
 * mostrar tasas de ayer, con su fecha a la vista, que un valor inventado.
 */
export async function refreshExchangeRates(fetchImpl: typeof fetch = fetch): Promise<RefreshResult> {
  const response = await fetchImpl(PROVIDER_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'error', cache: 'no-store' });
  if (!response.ok) throw new Error(`El proveedor de tipos de cambio respondió ${response.status}`);
  const parsed = parseProviderRates(await response.json());
  if (!parsed) throw new Error('El proveedor de tipos de cambio respondió algo ilegible');

  const fetchedAt = new Date();
  await prisma.$transaction(
    Object.entries(parsed.perUsd).map(([currency, perUsd]) =>
      prisma.exchangeRateSnapshot.upsert({
        where: { currency },
        create: { currency, perUsd, providerUpdatedAt: parsed.providerUpdatedAt, fetchedAt },
        update: { perUsd, providerUpdatedAt: parsed.providerUpdatedAt, fetchedAt },
      }),
    ),
  );
  return { currencies: Object.keys(parsed.perUsd).length, providerUpdatedAt: parsed.providerUpdatedAt };
}

export interface RateBook {
  /** Pesos por unidad de cada moneda, con las tasas manuales de la empresa ya aplicadas. */
  clpPerUnit: Record<CurrencyCode, number>;
  /** Monedas cuya tasa fijó la empresa a mano. */
  manual: CurrencyCode[];
  /** Última actualización del proveedor; `null` si todavía no se ha leído ninguna. */
  providerUpdatedAt: Date | null;
}

/** Tipos de cambio vigentes para una empresa: automáticos + los que ella fijó. */
export async function getRateBook(companyId: string): Promise<RateBook> {
  const [snapshots, overrides] = await Promise.all([
    prisma.exchangeRateSnapshot.findMany(),
    prisma.companyExchangeRate.findMany({ where: { companyId } }),
  ]);
  const perUsd: Record<string, number> = {};
  let providerUpdatedAt: Date | null = null;
  for (const row of snapshots) {
    perUsd[row.currency] = row.perUsd;
    if (!providerUpdatedAt || row.providerUpdatedAt > providerUpdatedAt) providerUpdatedAt = row.providerUpdatedAt;
  }
  const manual: Record<string, number> = {};
  for (const row of overrides) manual[row.currency] = row.clpPerUnit;
  return {
    clpPerUnit: applyManualRates(clpTableFromUsdPivot(perUsd), manual),
    manual: Object.keys(manual).filter((code) => manual[code] > 0),
    providerUpdatedAt,
  };
}

export async function setManualRate(companyId: string, currency: CurrencyCode, clpPerUnit: number): Promise<void> {
  if (currency === BASE_CURRENCY) throw new Error('El peso chileno es la moneda base: su valor siempre es 1');
  if (!isCurrencyCode(currency)) throw new Error('Moneda no reconocida');
  if (!Number.isFinite(clpPerUnit) || clpPerUnit <= 0) throw new Error('El tipo de cambio debe ser mayor que cero');
  await prisma.companyExchangeRate.upsert({
    where: { companyId_currency: { companyId, currency } },
    create: { companyId, currency, clpPerUnit },
    update: { clpPerUnit },
  });
}

/** Vuelve a la tasa automática de esa moneda. */
export async function clearManualRate(companyId: string, currency: CurrencyCode): Promise<void> {
  await prisma.companyExchangeRate.deleteMany({ where: { companyId, currency } });
}
