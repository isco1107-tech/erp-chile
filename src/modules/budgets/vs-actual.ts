import { santiagoMidnightUtc } from '@/lib/chile/timezone';

/**
 * Cálculo puro de presupuesto versus gasto real. Una línea de presupuesto es
 * siempre de GASTO: suma los pagos a proveedor (`EXPENSE`) etiquetados a ella,
 * resta los movimientos `INCOME` etiquetados (la reversa de un pago —cheque
 * protestado o anulado— copia la etiqueta del pago original) y suma las
 * rendiciones reembolsadas cargadas a la línea.
 */

export interface TaggedPaymentTotal {
  budgetLineId: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  count: number;
}

export interface TaggedExpenseReportTotal {
  budgetLineId: string;
  amount: number;
  count: number;
}

export interface LineActual {
  actualAmount: number;
  movementCount: number;
}

export function actualsByLine(payments: TaggedPaymentTotal[], expenseReports: TaggedExpenseReportTotal[]): Map<string, LineActual> {
  const result = new Map<string, LineActual>();
  const bump = (lineId: string, amount: number, count: number) => {
    const current = result.get(lineId) ?? { actualAmount: 0, movementCount: 0 };
    result.set(lineId, { actualAmount: current.actualAmount + amount, movementCount: current.movementCount + count });
  };
  for (const row of payments) bump(row.budgetLineId, row.type === 'EXPENSE' ? row.amount : -row.amount, row.count);
  for (const row of expenseReports) bump(row.budgetLineId, row.amount, row.count);
  return result;
}

/** Porcentaje ejecutado (entero, sin tope); `null` si no hay monto planificado. */
export function executionPercent(plannedAmount: number, actualAmount: number): number | null {
  if (plannedAmount <= 0) return null;
  return Math.round((actualAmount / plannedAmount) * 100);
}

/**
 * Ventana de fechas de un presupuesto, en días de Santiago y con el término
 * inclusivo. `periodStart`/`periodEnd` se guardan como medianoche UTC del día
 * elegido en el formulario (`z.coerce.date()` sobre "AAAA-MM-DD"), así que el
 * día calendario sale de sus partes UTC.
 */
export function budgetPeriodRange(periodStart: Date, periodEnd: Date): { gte: Date; lt: Date } {
  const dayAfterEnd = new Date(Date.UTC(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth(), periodEnd.getUTCDate() + 1));
  return {
    gte: santiagoMidnightUtc(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, periodStart.getUTCDate()),
    lt: santiagoMidnightUtc(dayAfterEnd.getUTCFullYear(), dayAfterEnd.getUTCMonth() + 1, dayAfterEnd.getUTCDate()),
  };
}

export type BudgetLineAlert = 'NOTIFY' | 'RESET' | 'NONE';

/**
 * Qué hacer con el aviso de sobreejecución de una línea: avisar la primera vez
 * que el gasto real pasa lo planificado, volver a armar el aviso cuando baja
 * (o se igualó), y nada en los demás casos. Una línea sin monto planificado no
 * avisa nunca: no hay contra qué compararla.
 */
export function budgetLineAlert(plannedAmount: number, actualAmount: number, alreadyNotified: boolean): BudgetLineAlert {
  const over = plannedAmount > 0 && actualAmount > plannedAmount;
  if (over && !alreadyNotified) return 'NOTIFY';
  if (!over && alreadyNotified) return 'RESET';
  return 'NONE';
}
