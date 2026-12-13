import { santiagoDateParts, santiagoMidnightUtc } from '@/lib/chile/timezone';

/** Cambios programados pendientes que puede tener un producto a la vez. */
export const MAX_PENDING_SCHEDULES_PER_PRODUCT = 10;
/** Hasta cuántos días adelante se puede programar un precio. */
export const MAX_SCHEDULE_DAYS_AHEAD = 366;

export type ScheduleDateResult = { ok: true; effectiveAt: Date } | { ok: false; error: string };

/**
 * Convierte el día elegido (`AAAA-MM-DD`, calendario de Santiago) en el
 * instante desde el que rige: la medianoche de ese día en Santiago. Solo
 * acepta desde mañana (para hoy se edita el precio directamente) y hasta un año.
 */
export function scheduleEffectiveAt(date: string, now: Date = new Date()): ScheduleDateResult {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return { ok: false, error: 'Elige una fecha válida' };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return { ok: false, error: 'Elige una fecha válida' };
  }
  const today = santiagoDateParts(now);
  const todayIndex = Date.UTC(today.year, today.month - 1, today.day);
  const days = Math.round((check.getTime() - todayIndex) / 86_400_000);
  if (days < 1) return { ok: false, error: 'La fecha debe ser desde mañana. Para hoy, cambia el precio en la ficha.' };
  if (days > MAX_SCHEDULE_DAYS_AHEAD) return { ok: false, error: 'Solo se puede programar hasta un año adelante' };
  return { ok: true, effectiveAt: santiagoMidnightUtc(year, month, day) };
}

export interface DueSchedule {
  id: string;
  effectiveAt: Date;
  createdAt: Date;
}

/**
 * De los cambios ya vencidos de UN producto, cuál se aplica: el de fecha más
 * reciente (a igual fecha, el último programado). Los demás quedan
 * reemplazados: aplicar uno viejo después de uno nuevo dejaría el precio mal.
 */
export function pickScheduleToApply<T extends DueSchedule>(due: T[]): { apply: T | null; superseded: T[] } {
  if (due.length === 0) return { apply: null, superseded: [] };
  const sorted = [...due].sort(
    (a, b) => b.effectiveAt.getTime() - a.effectiveAt.getTime() || b.createdAt.getTime() - a.createdAt.getTime()
  );
  const [apply, ...superseded] = sorted;
  return { apply: apply ?? null, superseded };
}
