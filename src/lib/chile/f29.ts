import type { Prisma, TaxPeriod } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { santiagoMidnightUtc } from './timezone';
import { signForSalesDteType, signForPurchaseDocumentType, TAXABLE_SALES_DTE_TYPES, TAXABLE_PURCHASE_DOCUMENT_TYPES } from './document-sign';

export interface F29Result {
  year: number;
  month: number;
  debitVat: number;
  creditVat: number;
  previousRemanent: number;
  remanentCredit: number;
  ppmAmount: number;
  determinedTax: number;
  netSales: number;
  /** Retención de honorarios (2ª categoría) del período. Obligación aparte del IVA/PPM, NO forma parte de `determinedTax`. */
  honorariumRetentionAmount: number;
  /** Tasa de PPM (puntos base) con la que se calculó `ppmAmount`. */
  ppmRateBasisPoints: number;
  /** Congelado al cerrar el período contable: son las cifras guardadas, no un recálculo. */
  frozenAt: Date | null;
}

type F29Db = Prisma.TransactionClient | typeof prisma;

/** Tasa de PPM por defecto (1%) cuando la empresa no tiene una configurada. */
export const DEFAULT_PPM_RATE_BASIS_POINTS = 100;

function fromStored(row: TaxPeriod): F29Result {
  return {
    year: row.year,
    month: row.month,
    debitVat: row.debitVat,
    creditVat: row.creditVat,
    previousRemanent: row.previousRemanent,
    remanentCredit: row.remanentCredit,
    ppmAmount: row.ppmAmount,
    determinedTax: row.determinedTax,
    netSales: row.netSales,
    honorariumRetentionAmount: row.honorariumRetentionAmount,
    ppmRateBasisPoints: row.ppmRateBasisPoints ?? DEFAULT_PPM_RATE_BASIS_POINTS,
    frozenAt: row.frozenAt,
  };
}

/**
 * Auditoría 2026-09-27 (hallazgo FIN-01/TRI-03): los límites del período se
 * calculan en el calendario de Santiago, no en UTC — un documento emitido el
 * 1 de marzo temprano en Chile todavía cae en UTC a fines de febrero, y
 * quedaba fuera del F29 de marzo (o adentro del de febrero).
 *
 * Exportada para poder testear los límites sin necesitar una base de datos.
 */
export function periodBounds(year: number, month: number): { from: Date; to: Date } {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Período F29 inválido');
  }
  const [nextYear, nextMonth] = month === 12 ? [year + 1, 1] : [year, month + 1];
  return {
    from: santiagoMidnightUtc(year, month, 1),
    to: santiagoMidnightUtc(nextYear, nextMonth, 1),
  };
}

/**
 * Calcula el F29 del mes sobre los documentos reales y lo guarda en `TaxPeriod`.
 *
 * Si el mes ya está congelado (su período contable se cerró), devuelve lo
 * guardado tal cual: ni la tasa de PPM actual ni un documento tardío cambian
 * un F29 cerrado. Con `freeze: true` (solo `closeAccountingPeriod`) recalcula
 * una última vez con la tasa vigente y lo deja congelado; `db` permite
 * hacerlo dentro de la transacción del cierre.
 */
export async function calculateAndStoreF29(
  companyId: string,
  year: number,
  month: number,
  options: { freeze?: boolean; db?: F29Db } = {}
): Promise<F29Result> {
  const db = options.db ?? prisma;
  const { from, to } = periodBounds(year, month);
  const previousPeriod = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };

  const current = await db.taxPeriod.findUnique({ where: { companyId_year_month: { companyId, year, month } } });
  if (current?.frozenAt && !options.freeze) return fromStored(current);

  const [settings, previous, sales, purchases, feeDocuments] = await Promise.all([
    db.companySettings.findUnique({ where: { companyId } }),
    db.taxPeriod.findUnique({ where: { companyId_year_month: { companyId, ...previousPeriod } } }),
    db.salesDocument.findMany({
      where: {
        companyId,
        status: 'ISSUED',
        dteType: { in: TAXABLE_SALES_DTE_TYPES },
        issueDate: { gte: from, lt: to },
      },
      select: { dteType: true, netAmount: true, exemptAmount: true, ivaAmount: true },
    }),
    db.purchaseDocument.findMany({
      where: {
        companyId,
        status: 'ISSUED',
        documentType: { in: TAXABLE_PURCHASE_DOCUMENT_TYPES },
        issueDate: { gte: from, lt: to },
      },
      select: { documentType: true, ivaAmount: true },
    }),
    // La obligación de retener nace al PAGAR el honorario (Art. 74 N°2 LIR),
    // no al registrar la boleta — por eso el filtro es paymentDate/PAID, no
    // issueDate/ISSUED como en ventas/compras (que sí devengan al emitir).
    db.feeDocument.findMany({
      where: { companyId, status: 'ISSUED', paymentStatus: 'PAID', paymentDate: { gte: from, lt: to } },
      select: { retentionAmount: true },
    }),
  ]);

  const debitVat = sales.reduce((sum, document) => sum + signForSalesDteType(document.dteType) * document.ivaAmount, 0);
  const netSales = sales.reduce(
    (sum, document) => sum + signForSalesDteType(document.dteType) * (document.netAmount + document.exemptAmount),
    0
  );
  const creditVat = purchases.reduce(
    (sum, document) => sum + signForPurchaseDocumentType(document.documentType) * document.ivaAmount,
    0
  );
  const previousRemanent = previous?.remanentCredit ?? 0;
  const taxableBeforePpm = debitVat - creditVat - previousRemanent;
  const remanentCredit = Math.max(0, -taxableBeforePpm);
  const ppmRateBasisPoints = settings?.ppmRateBasisPoints ?? DEFAULT_PPM_RATE_BASIS_POINTS;
  const ppmAmount = Math.round((netSales * ppmRateBasisPoints) / 10000);
  const determinedTax = Math.max(0, taxableBeforePpm) + ppmAmount;
  // Obligación de 2ª categoría, separada del IVA/PPM: NO se suma a `determinedTax`.
  const honorariumRetentionAmount = feeDocuments.reduce((sum, d) => sum + d.retentionAmount, 0);

  const persisted = {
    year,
    month,
    debitVat,
    creditVat,
    previousRemanent,
    remanentCredit,
    ppmAmount,
    determinedTax,
    netSales,
    honorariumRetentionAmount,
    ppmRateBasisPoints,
    frozenAt: options.freeze ? new Date() : null,
    calculatedAt: new Date(),
  };

  if (!current) {
    const created = await db.taxPeriod.upsert({
      where: { companyId_year_month: { companyId, year, month } },
      update: options.freeze ? persisted : {},
      create: { companyId, ...persisted },
    });
    return fromStored(created);
  }

  // Un recálculo normal solo escribe si el mes sigue sin congelar: si un
  // cierre se confirmó mientras se calculaba, gana lo congelado.
  await db.taxPeriod.updateMany({
    where: { companyId, year, month, ...(options.freeze ? {} : { frozenAt: null }) },
    data: persisted,
  });
  const stored = await db.taxPeriod.findUnique({ where: { companyId_year_month: { companyId, year, month } } });
  return fromStored(stored ?? { ...current, ...persisted });
}