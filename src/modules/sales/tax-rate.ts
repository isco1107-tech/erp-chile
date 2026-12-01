import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { DEFAULT_TAX_RATE_BPS } from './calc';

export interface CompanyMoneySettings {
  /** Moneda base: en su unidad menor está guardado todo. */
  baseCurrency: string;
  /** Tasa del impuesto a las ventas en basis points (1900 = 19%). */
  taxRateBps: number;
}

/**
 * Moneda base y tasa de impuesto de la empresa. Chile siempre usa el IVA; otro
 * país usa la tasa que la empresa configuró. Se lee dentro de la misma
 * transacción del documento, nunca del navegador.
 */
export async function getCompanyMoneySettings(companyId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<CompanyMoneySettings> {
  const settings = await db.companySettings.findUnique({ where: { companyId }, select: { countryCode: true, baseCurrency: true, taxRateBps: true } });
  if (!settings) return { baseCurrency: 'CLP', taxRateBps: DEFAULT_TAX_RATE_BPS };
  return { baseCurrency: settings.baseCurrency, taxRateBps: settings.countryCode === 'CL' ? DEFAULT_TAX_RATE_BPS : settings.taxRateBps };
}

/** Solo la tasa del impuesto (ver `getCompanyMoneySettings`). */
export async function getCompanyTaxRateBps(companyId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<number> {
  return (await getCompanyMoneySettings(companyId, db)).taxRateBps;
}
