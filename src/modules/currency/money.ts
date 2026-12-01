import { cache } from 'react';
import { moduleEnabled, type CompanyFeatureFlags } from '@/lib/auth/modules';
import { BASE_CURRENCY } from '@/lib/currency/codes';
import { buildDisplayMoney, type DisplayMoney } from '@/lib/currency/display';
import { readDisplayCurrency } from './display';
import { getRateBook } from './services/rates.service';

/**
 * Moneda en que esta persona ve los montos, para páginas del servidor. Sin el
 * módulo Multimoneda encendido (o sin elegir otra moneda) es el peso de
 * siempre, y no se consulta nada.
 */
export const getDisplayMoney = cache(async (companyId: string, features: CompanyFeatureFlags): Promise<DisplayMoney> => {
  if (!moduleEnabled(features, 'hasMultiCurrency')) return buildDisplayMoney(BASE_CURRENCY, null);
  const requested = await readDisplayCurrency();
  if (requested === BASE_CURRENCY) return buildDisplayMoney(BASE_CURRENCY, null);
  const book = await getRateBook(companyId);
  return buildDisplayMoney(requested, book.clpPerUnit[requested] ?? null);
});
