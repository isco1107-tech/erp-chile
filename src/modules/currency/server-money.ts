import { getAuthContext } from '@/lib/auth/guards';
import { getDisplayMoney } from './money';
import { buildDisplayMoney } from '@/lib/currency/display';
import { getCompanyEras } from './services/eras.service';

/**
 * Para páginas del servidor: `formatCurrency` en la moneda base de la empresa
 * (lo guardado está en la unidad menor de esa moneda). Para ver el monto en otra
 * moneda de visualización, `getDisplayMoney`.
 */
export async function getBaseMoney() {
  const context = await getAuthContext();
  const eras = await getCompanyEras(context.companyId, context.baseCurrency);
  const money = buildDisplayMoney(context.baseCurrency, context.baseCurrency, null, eras);
  return { base: money.base, formatCurrency: money.formatBase, currencyOf: money.currencyOf, eras };
}

export { getDisplayMoney };
