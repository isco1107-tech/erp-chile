import { prisma } from '@/lib/prisma';
import { CHILE } from '@/lib/country';

export interface CountryCurrencyInput {
  countryCode: string;
  baseCurrency: string;
  taxName: string;
  taxRatePercent: number;
}

/**
 * ¿La empresa ya tiene montos guardados? Todo monto está en la unidad menor de
 * la moneda base: cambiarla con datos reinterpretaría cada cifra (1.500 pesos
 * pasarían a ser 15,00 dólares). Por eso la moneda base solo se cambia en una
 * empresa que todavía no tiene movimientos ni precios.
 */
export async function companyHasMoneyData(companyId: string): Promise<boolean> {
  const [sales, purchases, payments, journal, products, expenses] = await Promise.all([
    prisma.salesDocument.count({ where: { companyId } }),
    prisma.purchaseDocument.count({ where: { companyId } }),
    prisma.payment.count({ where: { companyId } }),
    prisma.journalEntry.count({ where: { companyId } }),
    prisma.product.count({ where: { companyId, OR: [{ grossPrice: { gt: 0 } }, { costPricePMP: { gt: 0 } }] } }),
    prisma.expenseReport.count({ where: { companyId } }),
  ]);
  return sales + purchases + payments + journal + products + expenses > 0;
}

export class BaseCurrencyLockedError extends Error {
  constructor() {
    super('No se puede cambiar la moneda base: tu empresa ya tiene documentos, pagos, asientos o productos con precio guardados en la moneda actual. Se elige al partir, antes de registrar movimientos.');
  }
}

/** Guarda país, moneda base e impuesto. En Chile el impuesto es el IVA del SII y no se edita. */
export async function saveCountryCurrency(companyId: string, input: CountryCurrencyInput): Promise<void> {
  const settings = await prisma.companySettings.findUnique({ where: { companyId }, select: { baseCurrency: true } });
  const currentBase = settings?.baseCurrency ?? 'CLP';
  if (input.baseCurrency !== currentBase && (await companyHasMoneyData(companyId))) throw new BaseCurrencyLockedError();

  const isChile = input.countryCode === CHILE;
  const data = {
    countryCode: input.countryCode,
    baseCurrency: input.baseCurrency,
    taxName: isChile ? 'IVA' : input.taxName,
    taxRateBps: isChile ? 1900 : Math.round(input.taxRatePercent * 100),
  };
  await prisma.companySettings.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
}
