/**
 * Días hábiles de Chile (lunes a viernes, sin feriados). Lo usan los plazos de la
 * Ley 21.719 que se cuentan en días hábiles (respuesta a un bloqueo temporal:
 * 2 días hábiles; reclamo ante la Agencia: 30 días hábiles).
 *
 * Principio: ante la duda, el calendario tiene MENOS feriados, no más. Con un
 * feriado de menos, un plazo que la empresa debe cumplir vence ANTES, nunca
 * después. Por eso aquí solo van los feriados de fecha fija y los que dependen
 * de la Pascua; los que se corren de día o cambian por ley cada año
 * (San Pedro y San Pablo, 12 de octubre, 31 de octubre, solsticio de junio,
 * elecciones, feriados especiales) se agregan con `extraHolidays` cuando se
 * conocen. Revisar cada enero contra el calendario oficial del Gobierno.
 *
 * Todo en fechas UTC al mediodía: un día calendario no depende de dónde corra el servidor.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Feriados de fecha fija (mes 1-12, día). */
const FIXED_HOLIDAYS: ReadonlyArray<readonly [number, number]> = [
  [1, 1], // Año Nuevo
  [5, 1], // Día del Trabajo
  [5, 21], // Glorias Navales
  [7, 16], // Virgen del Carmen
  [8, 15], // Asunción de la Virgen
  [9, 18], // Independencia
  [9, 19], // Glorias del Ejército
  [11, 1], // Todos los Santos
  [12, 8], // Inmaculada Concepción
  [12, 25], // Navidad
];

const key = (date: Date) => `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
const utcNoon = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day, 12));

/** Domingo de Pascua (algoritmo gregoriano anónimo). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utcNoon(year, month, day);
}

/** Feriados que este calendario conoce para un año (fijos + Viernes y Sábado Santo). */
export function knownHolidays(year: number): Date[] {
  const easter = easterSunday(year);
  return [
    ...FIXED_HOLIDAYS.map(([month, day]) => utcNoon(year, month, day)),
    new Date(easter.getTime() - 2 * DAY_MS), // Viernes Santo
    new Date(easter.getTime() - 1 * DAY_MS), // Sábado Santo
  ];
}

export function isBusinessDay(date: Date, extraHolidays: readonly Date[] = []): boolean {
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const k = key(date);
  if (knownHolidays(date.getUTCFullYear()).some((h) => key(h) === k)) return false;
  return !extraHolidays.some((h) => key(h) === k);
}

/** Fecha que resulta de sumar `days` días hábiles (el día de la recepción no cuenta). */
export function addBusinessDays(from: Date, days: number, extraHolidays: readonly Date[] = []): Date {
  if (!Number.isInteger(days) || days < 0) throw new RangeError('Los días hábiles deben ser un entero no negativo');
  let cursor = utcNoon(from.getUTCFullYear(), from.getUTCMonth() + 1, from.getUTCDate());
  let remaining = days;
  while (remaining > 0) {
    cursor = new Date(cursor.getTime() + DAY_MS);
    if (isBusinessDay(cursor, extraHolidays)) remaining -= 1;
  }
  return cursor;
}
