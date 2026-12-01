import { cache } from 'react';
import { moduleEnabled, type CompanyFeatureFlags } from '@/lib/auth/modules';
import { buildDisplayMoney, type DisplayMoney } from '@/lib/currency/display';
import { readDisplayCurrency } from './display';
import { getRateBook } from './services/rates.service';

/**
 * Moneda en que esta persona ve los montos, para páginas del servidor. Sin el
 * módulo Multimoneda encendido (o sin elegir otra moneda) es la moneda base de
 * la empresa, y no se consulta ningún tipo de cambio.
 */
export const getDisplayMoney = cache(async (companyId: string, features: CompanyFeatureFlags, base: string): Promise<DisplayMoney> => {
  if (!moduleEnabled(features, 'hasMultiCurrency')) return buildDisplayMoney(base, base, null);
  const requested = await readDisplayCurrency(base);
  if (requested === base) return buildDisplayMoney(base, base, null);
  const book = await getRateBook(companyId, base);
  return buildDisplayMoney(base, requested, book.ratePerUnit[requested] ?? null);
});
