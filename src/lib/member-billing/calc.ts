/**
 * Socios y Cobros: lógica pura (sin Prisma ni reloj propio).
 *
 * Todas las fechas viajan como día calendario "YYYY-MM-DD". En la base el
 * vencimiento es la medianoche UTC de ese día (`isoToDueDate`), así que NO hay
 * corrimiento por zona horaria; "hoy" se decide en Santiago (`todayIso`).
 */

import { santiagoDateParts } from '@/lib/chile/timezone';

export const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function todayIso(now: Date = new Date()): string {
  const { year, month, day } = santiagoDateParts(now);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isoToDueDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function dueDateToIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Días entre dos días calendario (b − a). Positivo si `b` es posterior. */
export function diffDays(aIso: string, bIso: string): number {
  return Math.round((isoToDueDate(bIso).getTime() - isoToDueDate(aIso).getTime()) / 86_400_000);
}

function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Suma `months` meses a `startIso` manteniendo `dayOfMonth` (en meses cortos, el último día). */
export function addMonthsKeepingDay(startIso: string, months: number, dayOfMonth: number): string {
  const [y, m] = startIso.split('-').map(Number) as [number, number];
  const total = (m - 1) + months;
  const year = y + Math.floor(total / 12);
  const month = (((total % 12) + 12) % 12) + 1;
  const day = Math.min(dayOfMonth, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Reparte `total` en `count` cuotas sin perder ni inventar un peso (resto en las primeras). */
export function splitInstallments(total: number, count: number): number[] {
  const base = Math.floor(total / count);
  let rest = total - base * count;
  return Array.from({ length: count }, () => (rest-- > 0 ? base + 1 : base));
}

/** Vencimientos mensuales de una cuota en serie: el mismo día cada mes (último día en meses cortos). */
export function monthlyDueDates(firstIso: string, count: number): string[] {
  const dayOfMonth = Number(firstIso.slice(8, 10));
  return Array.from({ length: count }, (_, i) => addMonthsKeepingDay(firstIso, i, dayOfMonth));
}

export interface SubscriptionLike {
  startsOn: string;
  endsOn: string | null;
  dayOfMonth: number;
}

/**
 * Vencimientos de una mensualidad que ya deben existir: desde el primero hasta
 * `untilIso` (inclusive) sin pasar de `endsOn`. Tope de 600 por seguridad.
 */
export function subscriptionDueDates(sub: SubscriptionLike, untilIso: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 600; i++) {
    const due = addMonthsKeepingDay(sub.startsOn, i, sub.dayOfMonth);
    if (due > untilIso) break;
    if (sub.endsOn && due > sub.endsOn) break;
    out.push(due);
  }
  return out;
}

export interface ReminderSettings {
  remindersEnabled: boolean;
  daysBefore: number;
  remindOnDueDay: boolean;
  overdueEveryDays: number;
  overdueMaxReminders: number;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  remindersEnabled: true,
  daysBefore: 3,
  remindOnDueDay: true,
  overdueEveryDays: 7,
  overdueMaxReminders: 4,
};

export type ReminderStage = 'BEFORE' | 'DUE' | `OVERDUE:${number}`;

/**
 * Qué aviso le toca hoy a un cobro impago, o `null`. Es una etapa (no un día
 * exacto): si el cron no corrió un día, igual sale el aviso de la etapa
 * vigente, y el candado `@@unique([chargeId, stage])` evita repetirlo.
 *  - BEFORE: dentro de los `daysBefore` días previos al vencimiento.
 *  - DUE: el día del vencimiento.
 *  - OVERDUE:n: el día siguiente al vencimiento y luego cada `overdueEveryDays`.
 */
export function reminderStageFor(dueIso: string, today: string, settings: ReminderSettings): ReminderStage | null {
  if (!settings.remindersEnabled) return null;
  const daysUntil = diffDays(today, dueIso);
  if (daysUntil > 0) return settings.daysBefore > 0 && daysUntil <= settings.daysBefore ? 'BEFORE' : null;
  if (daysUntil === 0) return settings.remindOnDueDay ? 'DUE' : null;
  if (settings.overdueEveryDays <= 0) return null;
  const n = Math.floor((-daysUntil - 1) / settings.overdueEveryDays) + 1;
  return n <= settings.overdueMaxReminders ? `OVERDUE:${n}` : null;
}

export type ChargeState = 'PAID' | 'CANCELLED' | 'OVERDUE' | 'DUE_SOON' | 'PENDING';

/** Estado para mostrar: vencido si impago y el día ya pasó; "por vencer" dentro de 7 días. */
export function chargeState(input: { dueIso: string; today: string; paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID'; cancelled: boolean }): ChargeState {
  if (input.cancelled) return 'CANCELLED';
  if (input.paymentStatus === 'PAID') return 'PAID';
  const daysUntil = diffDays(input.today, input.dueIso);
  if (daysUntil < 0) return 'OVERDUE';
  return daysUntil <= 7 ? 'DUE_SOON' : 'PENDING';
}

/** Resultado de abonar `amount` a un cobro: nuevo pagado y estado. Lanza si no cabe. */
export function applyPayment(charge: { amount: number; paidAmount: number }, amount: number): { paidAmount: number; paymentStatus: 'PARTIAL' | 'PAID' } {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('El monto debe ser un número entero mayor a 0');
  const pending = charge.amount - charge.paidAmount;
  if (amount > pending) throw new Error(`El pago supera lo que falta por cobrar (${pending})`);
  const paidAmount = charge.paidAmount + amount;
  return { paidAmount, paymentStatus: paidAmount >= charge.amount ? 'PAID' : 'PARTIAL' };
}
