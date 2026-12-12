import { prisma } from '@/lib/prisma';
import type { Budget, BudgetLine, Prisma } from '@prisma/client';
import { actualsByLine, budgetPeriodRange, executionPercent, type LineActual } from '../vs-actual';
import type {
  BudgetCreateInput,
  BudgetLineCreateInput,
  BudgetLineUpdateInput,
  BudgetUpdateInput,
} from '../schema';

export type BudgetWithLines = Budget & { lines: BudgetLine[] };

export async function createBudget(companyId: string, data: BudgetCreateInput): Promise<Budget> {
  return prisma.budget.create({
    data: {
      companyId,
      name: data.name,
      periodStart: data.periodStart,
      periodEnd: data.periodEnd,
      status: data.status,
      notes: data.notes || undefined,
    },
  });
}

export async function updateBudget(companyId: string, id: string, data: BudgetUpdateInput): Promise<Budget> {
  const result = await prisma.budget.updateMany({
    where: { id, companyId },
    data: {
      name: data.name,
      periodStart: data.periodStart,
      periodEnd: data.periodEnd,
      status: data.status,
      notes: data.notes === '' ? null : data.notes,
    },
  });
  if (result.count === 0) throw new Error('Presupuesto no encontrado');

  const updated = await prisma.budget.findFirst({ where: { id, companyId } });
  if (!updated) throw new Error('Presupuesto no encontrado');
  return updated;
}

export async function deleteBudget(companyId: string, id: string): Promise<void> {
  const result = await prisma.budget.deleteMany({ where: { id, companyId } });
  if (result.count === 0) throw new Error('Presupuesto no encontrado');
}

export async function listBudgets(companyId: string): Promise<BudgetWithLines[]> {
  return prisma.budget.findMany({
    where: { companyId },
    include: { lines: { orderBy: { createdAt: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getBudgetById(companyId: string, id: string): Promise<BudgetWithLines | null> {
  return prisma.budget.findFirst({
    where: { id, companyId },
    include: { lines: { orderBy: { createdAt: 'asc' } } },
  });
}

export async function addBudgetLine(companyId: string, budgetId: string, data: BudgetLineCreateInput): Promise<BudgetLine> {
  const budget = await prisma.budget.findFirst({ where: { id: budgetId, companyId }, select: { id: true } });
  if (!budget) throw new Error('Presupuesto no encontrado');

  return prisma.budgetLine.create({
    data: {
      companyId,
      budgetId,
      category: data.category,
      plannedAmount: data.plannedAmount,
      notes: data.notes || undefined,
    },
  });
}

export async function updateBudgetLine(companyId: string, id: string, data: BudgetLineUpdateInput): Promise<BudgetLine> {
  // Cambiar lo planificado vuelve a armar el aviso de sobreejecución: si con el
  // monto nuevo la línea sigue (o queda) pasada, se avisa de nuevo.
  const current = data.plannedAmount === undefined ? null : await prisma.budgetLine.findFirst({ where: { id, companyId }, select: { plannedAmount: true } });
  const plannedChanged = current !== null && current.plannedAmount !== data.plannedAmount;
  const result = await prisma.budgetLine.updateMany({
    where: { id, companyId },
    data: {
      category: data.category,
      plannedAmount: data.plannedAmount,
      notes: data.notes === '' ? null : data.notes,
      ...(plannedChanged ? { exceededNotifiedAt: null } : {}),
    },
  });
  if (result.count === 0) throw new Error('Línea de presupuesto no encontrada');

  const updated = await prisma.budgetLine.findFirst({ where: { id, companyId } });
  if (!updated) throw new Error('Línea de presupuesto no encontrada');
  return updated;
}

export async function deleteBudgetLine(companyId: string, id: string): Promise<void> {
  const result = await prisma.budgetLine.deleteMany({ where: { id, companyId } });
  if (result.count === 0) throw new Error('Línea de presupuesto no encontrada');
}

export interface BudgetLineVsActual {
  id: string;
  category: string;
  plannedAmount: number;
  actualAmount: number;
  deviation: number;
  /** Porcentaje ejecutado (puede pasar de 100); `null` sin monto planificado. */
  executionPercent: number | null;
  /** Pagos y rendiciones cargados a la línea (incluye reversas). */
  movementCount: number;
  notes: string | null;
}

export interface BudgetVsActual {
  budget: Budget;
  lines: BudgetLineVsActual[];
  totals: {
    plannedAmount: number;
    actualAmount: number;
    deviation: number;
    executionPercent: number | null;
  };
}

/**
 * Gasto real de cada línea: los `Payment` de Tesorería etiquetados a ella y las
 * rendiciones reembolsadas cargadas a ella (ver `actualsByLine`).
 */
export async function lineActuals(companyId: string, lineIds: string[]): Promise<Map<string, LineActual>> {
  if (lineIds.length === 0) return new Map();
  const [paymentRows, expenseRows] = await Promise.all([
    prisma.payment.groupBy({
      by: ['budgetLineId', 'type'],
      where: { companyId, budgetLineId: { in: lineIds } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.expenseReport.groupBy({
      by: ['budgetLineId'],
      where: { companyId, budgetLineId: { in: lineIds }, status: 'REIMBURSED' },
      _sum: { totalAmount: true },
      _count: { _all: true },
    }),
  ]);
  return actualsByLine(
    paymentRows.flatMap((row) =>
      row.budgetLineId ? [{ budgetLineId: row.budgetLineId, type: row.type, amount: row._sum.amount ?? 0, count: row._count._all }] : []
    ),
    expenseRows.flatMap((row) =>
      row.budgetLineId ? [{ budgetLineId: row.budgetLineId, amount: row._sum.totalAmount ?? 0, count: row._count._all }] : []
    )
  );
}

/**
 * Trae el presupuesto con sus líneas y, para cada línea, su gasto real: los
 * `Payment` de Tesorería etiquetados a ella (`budgetLineId`) y las rendiciones
 * reembolsadas cargadas a ella (ver `actualsByLine`). `deviation` = real -
 * planificado: positivo es sobreejecución, negativo es saldo disponible.
 */
export async function getBudgetVsActual(companyId: string, budgetId: string): Promise<BudgetVsActual | null> {
  const budget = await prisma.budget.findFirst({
    where: { id: budgetId, companyId },
    include: { lines: { orderBy: { createdAt: 'asc' } } },
  });
  if (!budget) return null;

  const actuals = await lineActuals(companyId, budget.lines.map((line) => line.id));

  const lines: BudgetLineVsActual[] = budget.lines.map((line) => {
    const actual = actuals.get(line.id) ?? { actualAmount: 0, movementCount: 0 };
    return {
      id: line.id,
      category: line.category,
      plannedAmount: line.plannedAmount,
      actualAmount: actual.actualAmount,
      deviation: actual.actualAmount - line.plannedAmount,
      executionPercent: executionPercent(line.plannedAmount, actual.actualAmount),
      movementCount: actual.movementCount,
      notes: line.notes,
    };
  });

  const plannedAmount = lines.reduce((sum, line) => sum + line.plannedAmount, 0);
  const actualAmount = lines.reduce((sum, line) => sum + line.actualAmount, 0);

  return {
    budget,
    lines,
    totals: {
      plannedAmount,
      actualAmount,
      deviation: actualAmount - plannedAmount,
      executionPercent: executionPercent(plannedAmount, actualAmount),
    },
  };
}

export interface BudgetLineOption {
  id: string;
  label: string;
}

/**
 * Líneas a las que se puede cargar un pago o una rendición: las de
 * presupuestos que no están cerrados. Solo nombres y categorías (nada de
 * montos), porque la ven quienes pagan aunque no lean presupuestos.
 */
export async function listOpenBudgetLineOptions(companyId: string): Promise<BudgetLineOption[]> {
  const lines = await prisma.budgetLine.findMany({
    where: { companyId, budget: { companyId, status: { not: 'CLOSED' } } },
    select: { id: true, category: true, budget: { select: { name: true } } },
    orderBy: [{ budget: { periodStart: 'desc' } }, { createdAt: 'asc' }],
  });
  return lines.map((line) => ({ id: line.id, label: `${line.budget.name} · ${line.category}` }));
}

/**
 * La línea viene del navegador: se comprueba que sea de esta empresa y de un
 * presupuesto abierto antes de guardarla en un pago o una rendición.
 */
export async function resolveOpenBudgetLineId(
  db: Prisma.TransactionClient | typeof prisma,
  companyId: string,
  budgetLineId: string | undefined
): Promise<string | undefined> {
  if (!budgetLineId) return undefined;
  const line = await db.budgetLine.findFirst({
    where: { id: budgetLineId, companyId, budget: { companyId } },
    select: { id: true, budget: { select: { status: true } } },
  });
  if (!line) throw new Error('Línea de presupuesto no encontrada');
  if (line.budget.status === 'CLOSED') throw new Error('Ese presupuesto está cerrado: elige una línea de un presupuesto abierto');
  return line.id;
}

export interface UnassignedSpendingItem {
  kind: 'payment' | 'expenseReport';
  id: string;
  date: Date;
  description: string;
  /** Neto que sumará a la línea: un pago menos lo ya reversado de él. */
  amount: number;
  /** Monto reversado (cheque protestado o anulado) que se carga junto al pago. */
  reversedAmount: number;
}

/** Qué gastos puede ver y cargar quien abre el presupuesto (según sus permisos). */
export interface SpendingScope {
  /** Pagos a proveedor y de honorarios (`treasury:write`). */
  payments: boolean;
  /** Rendiciones reembolsadas (`expenses:reimburse`). */
  expenseReports: boolean;
}

/** Pagos que se cargan por el panel: a proveedor o de honorarios, nunca una reversa enlazada (va con su pago). */
const ASSIGNABLE_PAYMENT: Prisma.PaymentWhereInput = {
  reversalOfId: null,
  OR: [{ purchaseDocumentId: { not: null } }, { feeDocumentId: { not: null } }],
};

/**
 * Gastos del período del presupuesto que todavía no tienen línea: pagos a
 * proveedor y de honorarios y rendiciones reembolsadas. Permite cargar a una
 * línea lo que se pagó antes de usar Presupuestos, desde una nómina o un
 * cheque, o sin elegirla al pagar. Cada pago trae sus reversas enlazadas,
 * que se cargan con él.
 */
export async function listUnassignedSpending(companyId: string, budgetId: string, scope: SpendingScope): Promise<UnassignedSpendingItem[]> {
  const budget = await prisma.budget.findFirst({ where: { id: budgetId, companyId }, select: { periodStart: true, periodEnd: true } });
  if (!budget) return [];
  const range = budgetPeriodRange(budget.periodStart, budget.periodEnd);

  const [payments, reports] = await Promise.all([
    scope.payments
      ? prisma.payment.findMany({
          where: { companyId, budgetLineId: null, paymentDate: range, ...ASSIGNABLE_PAYMENT },
          select: {
            id: true,
            type: true,
            amount: true,
            paymentDate: true,
            contact: { select: { razonSocial: true } },
            purchaseDocument: { select: { folio: true } },
            feeDocument: { select: { folioNumber: true } },
            reversals: { where: { companyId, budgetLineId: null }, select: { amount: true } },
          },
          orderBy: { paymentDate: 'desc' },
          take: 200,
        })
      : Promise.resolve([]),
    scope.expenseReports
      ? prisma.expenseReport.findMany({
          where: { companyId, budgetLineId: null, status: 'REIMBURSED', reimbursedAt: range },
          select: { id: true, title: true, totalAmount: true, reimbursedAt: true },
          orderBy: { reimbursedAt: 'desc' },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const items: UnassignedSpendingItem[] = [
    ...payments.map((payment) => {
      const document = payment.purchaseDocument
        ? `factura ${payment.purchaseDocument.folio}`
        : payment.feeDocument
          ? `honorarios ${payment.feeDocument.folioNumber}`
          : 'pago';
      // Una reversa sin enlace (anterior a `reversalOfId`) aparece sola y resta.
      const sign = payment.type === 'INCOME' ? -1 : 1;
      const reversedAmount = payment.reversals.reduce((sum, reversal) => sum + reversal.amount, 0);
      return {
        kind: 'payment' as const,
        id: payment.id,
        date: payment.paymentDate,
        description: `${sign < 0 ? 'Reversa de pago' : 'Pago'} · ${payment.contact.razonSocial} · ${document}`,
        amount: sign * (payment.amount - reversedAmount),
        reversedAmount,
      };
    }),
    ...reports.map((report) => ({
      kind: 'expenseReport' as const,
      id: report.id,
      date: report.reimbursedAt ?? new Date(0),
      description: `Rendición reembolsada · ${report.title}`,
      amount: report.totalAmount,
      reversedAmount: 0,
    })),
  ];
  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * Carga a una línea un gasto del período que no tenía (y, si es un pago, sus
 * reversas enlazadas). Solo toca gastos SIN línea (no re-etiqueta en
 * silencio lo que otro ya cargó) y solo líneas de ESTE presupuesto. El
 * presupuesto se bloquea (`FOR UPDATE`) para que nadie lo cierre a mitad.
 */
export async function assignSpendingToLine(
  companyId: string,
  budgetId: string,
  item: { kind: 'payment' | 'expenseReport'; id: string },
  budgetLineId: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Budget" WHERE id = ${budgetId} AND "companyId" = ${companyId} FOR UPDATE`;
    const budget = await tx.budget.findFirst({ where: { id: budgetId, companyId }, select: { status: true, periodStart: true, periodEnd: true } });
    if (!budget) throw new Error('Presupuesto no encontrado');
    if (budget.status === 'CLOSED') throw new Error('El presupuesto está cerrado: reábrelo para cargarle gastos');
    const line = await tx.budgetLine.findFirst({ where: { id: budgetLineId, budgetId, companyId }, select: { id: true } });
    if (!line) throw new Error('Línea de presupuesto no encontrada');
    const range = budgetPeriodRange(budget.periodStart, budget.periodEnd);

    if (item.kind === 'payment') {
      const result = await tx.payment.updateMany({
        where: { id: item.id, companyId, budgetLineId: null, paymentDate: range, ...ASSIGNABLE_PAYMENT },
        data: { budgetLineId: line.id },
      });
      if (result.count === 0) throw new Error('Ese gasto ya tiene línea, no es del período o no existe');
      await tx.payment.updateMany({ where: { reversalOfId: item.id, companyId, budgetLineId: null }, data: { budgetLineId: line.id } });
      return;
    }

    const result = await tx.expenseReport.updateMany({
      where: { id: item.id, companyId, budgetLineId: null, status: 'REIMBURSED', reimbursedAt: range },
      data: { budgetLineId: line.id },
    });
    if (result.count === 0) throw new Error('Ese gasto ya tiene línea, no es del período o no existe');
  });
}
