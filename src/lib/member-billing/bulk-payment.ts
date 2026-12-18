/**
 * Socios y Cobros: UN pago repartido en varios cobros de la misma persona
 * (ponerse al día con cuotas atrasadas o pagar por adelantado).
 *
 * Lógica pura: la usa la vista previa del navegador y el servidor la vuelve a
 * calcular con los cobros bloqueados, así lo que se ve es lo que se guarda.
 *
 * - Primero se salda todo lo que ya existe, del cobro que vence primero al que
 *   vence después. Si el monto no alcanza para el último, ese queda con abono.
 * - Solo lo que sobra puede ir a mensualidades futuras que aún no se generan
 *   (las suscripciones materializan hasta hoy + 35 días). Se generan solo las
 *   que el pago alcanza, y nunca más allá de `ADVANCE_MAX_MONTHS`.
 */

import { addMonthsKeepingDay, subscriptionDueDates } from './calc';

/** Hasta cuántos meses hacia adelante se puede adelantar una mensualidad. */
export const ADVANCE_MAX_MONTHS = 24;

/** Clave de una mensualidad ya generada: misma forma que usa el reporte. */
export const subscriptionDueKey = (subscriptionId: string, dueIso: string) => `${subscriptionId}|${dueIso}`;

export interface OpenChargeLike {
  id: string;
  dueIso: string;
  /** Lo que falta por cobrar (monto − pagado). */
  pending: number;
}

export interface AdvanceSubscriptionLike {
  id: string;
  concept: string;
  amount: number;
  dayOfMonth: number;
  startsOn: string;
  endsOn: string | null;
}

export interface AdvanceDue {
  subscriptionId: string;
  concept: string;
  dueIso: string;
  amount: number;
}

/**
 * Mensualidades futuras (vencen después de hoy) de las suscripciones dadas que
 * todavía no existen como cobro, hasta `maxMonths` meses desde hoy. Una
 * mensualidad anulada existe: no se vuelve a ofrecer. Ordenadas por vencimiento.
 */
export function advanceDues(
  subscriptions: readonly AdvanceSubscriptionLike[],
  existing: ReadonlySet<string>,
  today: string,
  maxMonths: number = ADVANCE_MAX_MONTHS
): AdvanceDue[] {
  const until = addMonthsKeepingDay(today, maxMonths, Number(today.slice(8, 10)));
  const out: AdvanceDue[] = [];
  for (const sub of subscriptions) {
    for (const dueIso of subscriptionDueDates({ startsOn: sub.startsOn, endsOn: sub.endsOn, dayOfMonth: sub.dayOfMonth }, until)) {
      if (dueIso <= today || existing.has(subscriptionDueKey(sub.id, dueIso))) continue;
      out.push({ subscriptionId: sub.id, concept: sub.concept, dueIso, amount: sub.amount });
    }
  }
  return out.sort((a, b) => a.dueIso.localeCompare(b.dueIso));
}

export type BulkTarget =
  | { kind: 'CHARGE'; chargeId: string; dueIso: string; pending: number }
  | { kind: 'ADVANCE'; subscriptionId: string; concept: string; dueIso: string; pending: number };

export interface BulkApplication {
  target: BulkTarget;
  amount: number;
  /** El cobro queda pagado completo con esta parte. */
  settles: boolean;
}

export interface BulkPlan {
  applications: BulkApplication[];
  /** Lo que sobra tras pagar todo lo posible. Si es mayor a 0, el pago no se acepta. */
  leftover: number;
  /** Total que falta de los cobros que ya existen. */
  owed: number;
  /** Mensualidades futuras que este pago genera. */
  advanced: number;
}

/**
 * Reparte `amount` sobre los cobros abiertos (del que vence primero al que
 * vence después) y, con lo que sobre, sobre las mensualidades por adelantar.
 * Con `advance` vacío no se adelanta nada. Nunca deja un cobro pagado de más.
 */
export function planBulkPayment(input: { open: readonly OpenChargeLike[]; advance: readonly AdvanceDue[]; amount: number }): BulkPlan {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('El monto debe ser un número entero mayor a 0');
  // `sort` es estable: a igual vencimiento se respeta el orden en que llegaron.
  const open = input.open.filter((c) => c.pending > 0).slice().sort((a, b) => a.dueIso.localeCompare(b.dueIso));
  const targets: BulkTarget[] = [
    ...open.map((c): BulkTarget => ({ kind: 'CHARGE', chargeId: c.id, dueIso: c.dueIso, pending: c.pending })),
    ...input.advance
      .slice()
      .sort((a, b) => a.dueIso.localeCompare(b.dueIso))
      .map((d): BulkTarget => ({ kind: 'ADVANCE', subscriptionId: d.subscriptionId, concept: d.concept, dueIso: d.dueIso, pending: d.amount })),
  ];

  const applications: BulkApplication[] = [];
  let left = input.amount;
  for (const target of targets) {
    if (left === 0) break;
    if (target.pending <= 0) continue;
    const take = Math.min(left, target.pending);
    applications.push({ target, amount: take, settles: take === target.pending });
    left -= take;
  }

  return {
    applications,
    leftover: left,
    owed: open.reduce((sum, c) => sum + c.pending, 0),
    advanced: applications.filter((a) => a.target.kind === 'ADVANCE').length,
  };
}
