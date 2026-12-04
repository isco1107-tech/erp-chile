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

export interface SaveCountryCurrencyOptions {
  /** Quién cambia: queda en el historial de cambios de moneda base. */
  userId?: string;
  userEmail?: string;
  /**
   * Confirmó que el historial queda en la moneda anterior (congelado, sin
   * convertir). Sin esto, cambiar la moneda base de una empresa con datos se rechaza.
   */
  acceptFrozenHistory?: boolean;
}

/** Cambiar la moneda base de una empresa con datos exige confirmar que el historial queda congelado. */
export class BaseCurrencyConfirmationRequiredError extends Error {
  constructor() {
    super('Esta empresa ya tiene documentos, pagos, asientos o productos con precio. Si cambias la moneda base, lo ya registrado queda en la moneda anterior (no se convierte) y solo lo nuevo se guarda en la moneda nueva. Confirma el cambio para continuar.');
  }
}

/**
 * Guarda país, moneda base e impuesto. En Chile el impuesto es el IVA del SII y no se edita.
 *
 * Cambiar la moneda base con datos ya guardados es posible, pero NO convierte
 * nada: lo registrado hasta ese momento queda congelado en la moneda anterior
 * (`BaseCurrencyChange`) y se muestra así; lo nuevo se guarda en la nueva. El
 * cambio y el registro del hito van en la misma transacción.
 */
export async function saveCountryCurrency(companyId: string, input: CountryCurrencyInput, options: SaveCountryCurrencyOptions = {}): Promise<{ frozenFrom: string | null }> {
  const settings = await prisma.companySettings.findUnique({ where: { companyId }, select: { baseCurrency: true } });
  const currentBase = settings?.baseCurrency ?? 'CLP';
  const changesBase = input.baseCurrency !== currentBase;
  const hasData = changesBase && (await companyHasMoneyData(companyId));
  if (hasData && !options.acceptFrozenHistory) throw new BaseCurrencyConfirmationRequiredError();

  const isChile = input.countryCode === CHILE;
  const data = {
    countryCode: input.countryCode,
    baseCurrency: input.baseCurrency,
    taxName: isChile ? 'IVA' : input.taxName,
    taxRateBps: isChile ? 1900 : Math.round(input.taxRatePercent * 100),
  };
  await prisma.$transaction(async (tx) => {
    if (hasData) {
      // Solo se registra el hito si había datos que congelar; en una empresa vacía no hay historial.
      await tx.baseCurrencyChange.create({
        data: {
          companyId,
          fromCurrency: currentBase,
          toCurrency: input.baseCurrency,
          changedByUserId: options.userId ?? null,
          changedByEmail: options.userEmail ?? null,
        },
      });
    }
    await tx.companySettings.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
  });
  return { frozenFrom: hasData ? currentBase : null };
}
