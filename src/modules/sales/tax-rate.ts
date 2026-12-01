import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { DEFAULT_TAX_RATE_BPS } from './calc';

/**
 * Tasa del impuesto a las ventas de la empresa en basis points (1900 = 19%).
 * Chile siempre usa la del IVA; otro país usa la que la empresa configuró. Se
 * lee dentro de la misma transacción del documento, nunca del navegador.
 */
export async function getCompanyTaxRateBps(companyId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<number> {
  const settings = await db.companySettings.findUnique({ where: { companyId }, select: { countryCode: true, taxRateBps: true } });
  if (!settings || settings.countryCode === 'CL') return DEFAULT_TAX_RATE_BPS;
  return settings.taxRateBps;
}
