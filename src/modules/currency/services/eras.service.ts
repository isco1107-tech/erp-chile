import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { buildEras, type BaseCurrencyEra } from '@/lib/currency/eras';

/**
 * Eras de la moneda base de la empresa (de la más antigua a la vigente). Una
 * sola consulta indexada; sin cambios devuelve una única era, la base actual.
 */
export const getCompanyEras = cache(async (companyId: string, currentBase: string): Promise<BaseCurrencyEra[]> => {
  const changes = await prisma.baseCurrencyChange.findMany({
    where: { companyId },
    orderBy: { changedAt: 'asc' },
    select: { fromCurrency: true, toCurrency: true, changedAt: true },
  });
  return buildEras(changes, currentBase);
});
