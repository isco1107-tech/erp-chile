/**
 * Egresos de Tesorería — reglas puras (sin Prisma ni reloj).
 *
 * Un egreso es plata que salió de la caja o del banco sin un documento de
 * compra detrás: pago de un gasto menor, traspaso a otra cuenta propia,
 * depósito de efectivo. La trazabilidad opcional dice qué cobros de Socios y
 * Cobros financiaron ese egreso y cuánto de cada uno.
 */

export type OutflowKind = 'EXPENSE' | 'TRANSFER';

export const OUTFLOW_KIND_LABELS: Record<OutflowKind, string> = {
  EXPENSE: 'Pago a un tercero',
  TRANSFER: 'Traspaso entre cuentas propias',
};

export interface OutflowShape {
  kind: OutflowKind;
  amount: number;
  method: string;
  fromBankAccountId: string | null;
  toBankAccountId: string | null;
  expenseAccountId: string | null;
}

/** Mensaje de lo que falta o sobra según el tipo, o `null` si la forma es válida. */
export function outflowShapeProblem(o: OutflowShape): string | null {
  if (!Number.isInteger(o.amount) || o.amount <= 0) return 'El monto debe ser un entero mayor a 0';
  if (o.kind === 'EXPENSE') {
    if (o.toBankAccountId) return 'Un pago a un tercero no lleva cuenta de destino propia';
    return null;
  }
  // Traspaso: tiene que llegar a una cuenta propia, y no puede ser la misma de la que salió.
  if (!o.toBankAccountId) return 'Elige la cuenta propia a la que llegó el dinero';
  if (o.fromBankAccountId && o.fromBankAccountId === o.toBankAccountId) return 'La cuenta de origen y la de destino son la misma';
  if (o.method === 'EFECTIVO') return null; // depósito de efectivo: sale de caja, no de una cuenta
  if (!o.fromBankAccountId) return 'Elige la cuenta de la que salió el dinero (o usa «Efectivo» si fue un depósito)';
  return null;
}

export interface OutflowSourceInput {
  billingPaymentId: string;
  amount: number;
}

/**
 * Valida la trazabilidad: cada pago aparece una vez, con un monto entero > 0 que
 * no supera lo que de ese pago aún no se asignó a otro egreso, y el total no
 * supera el egreso. `remaining` es lo disponible por pago (ya descontados los
 * otros egresos activos).
 */
export function allocationProblem(sources: readonly OutflowSourceInput[], remaining: ReadonlyMap<string, number>, outflowAmount: number): string | null {
  const seen = new Set<string>();
  let total = 0;
  for (const s of sources) {
    if (seen.has(s.billingPaymentId)) return 'Un mismo cobro aparece dos veces en la trazabilidad';
    seen.add(s.billingPaymentId);
    if (!Number.isInteger(s.amount) || s.amount <= 0) return 'Cada monto de la trazabilidad debe ser un entero mayor a 0';
    const left = remaining.get(s.billingPaymentId);
    if (left === undefined) return 'Uno de los cobros de la trazabilidad no existe';
    if (s.amount > left) return 'Un cobro de la trazabilidad no tiene tanto saldo disponible';
    total += s.amount;
  }
  if (total > outflowAmount) return 'Lo asignado a cobros supera el monto del egreso';
  return null;
}

/** Lo que de un pago ya salió en egresos activos, y lo que queda sin asignar. */
export function unallocatedOf(paymentAmount: number, allocated: number): number {
  return Math.max(0, paymentAmount - allocated);
}
