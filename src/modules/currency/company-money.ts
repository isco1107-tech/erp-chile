import { buildDisplayMoney } from '@/lib/currency/display';
import type { MoneyAt } from '@/lib/currency/eras';
import { getCompanyMoneySettings } from '@/modules/sales/tax-rate';
import { getCompanyEras } from './services/eras.service';

/** Moneda base de la empresa (sin configuración: pesos chilenos). */
export async function getCompanyBaseCurrency(companyId: string): Promise<string> {
  return (await getCompanyMoneySettings(companyId)).baseCurrency;
}

/** Formateador de un monto guardado (unidad menor) en la moneda base de la empresa: para correos, PDF y mensajes del servidor. */
export function baseMoneyFormatter(baseCurrency: string): (stored: number, at?: MoneyAt) => string {
  return buildDisplayMoney(baseCurrency, baseCurrency, null).formatBase;
}

/** Con el segundo argumento (cuándo se guardó el registro) respeta los cambios de moneda base de la empresa. */
export async function getCompanyMoneyFormatter(companyId: string): Promise<(stored: number, at?: MoneyAt) => string> {
  const base = await getCompanyBaseCurrency(companyId);
  return buildDisplayMoney(base, base, null, await getCompanyEras(companyId, base)).formatBase;
}
