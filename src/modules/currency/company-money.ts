import { buildDisplayMoney } from '@/lib/currency/display';
import { getCompanyMoneySettings } from '@/modules/sales/tax-rate';

/** Moneda base de la empresa (sin configuración: pesos chilenos). */
export async function getCompanyBaseCurrency(companyId: string): Promise<string> {
  return (await getCompanyMoneySettings(companyId)).baseCurrency;
}

/** Formateador de un monto guardado (unidad menor) en la moneda base de la empresa: para correos, PDF y mensajes del servidor. */
export function baseMoneyFormatter(baseCurrency: string): (stored: number) => string {
  return buildDisplayMoney(baseCurrency, baseCurrency, null).formatBase;
}

export async function getCompanyMoneyFormatter(companyId: string): Promise<(stored: number) => string> {
  return baseMoneyFormatter(await getCompanyBaseCurrency(companyId));
}
