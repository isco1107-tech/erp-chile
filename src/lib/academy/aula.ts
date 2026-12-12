import { daysBetween } from './calendar';

/**
 * Lógica pura de Aether Aula (`/aula`): agrupar las clases por día y
 * rotular cada día respecto de «hoy» (el día del navegador, como en el
 * calendario del panel; nunca el del servidor, que corre en UTC).
 */

export interface AulaSession {
  id: string;
  /** "YYYY-MM-DD". */
  date: string;
  startTime: string;
  groupName: string;
}

export interface AulaDay<S extends AulaSession> {
  date: string;
  sessions: S[];
}

/** Días en orden y, dentro de cada día, clases por hora de inicio y luego por grupo. */
export function groupSessionsByDay<S extends AulaSession>(sessions: readonly S[]): AulaDay<S>[] {
  const byDay = new Map<string, S[]>();
  for (const session of sessions) {
    const list = byDay.get(session.date) ?? [];
    list.push(session);
    byDay.set(session.date, list);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, list]) => ({
      date,
      sessions: [...list].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.groupName.localeCompare(b.groupName, 'es')),
    }));
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «hoy, viernes 11 de diciembre», «mañana, sábado 12 de diciembre» o «lunes 14 de diciembre». */
export function aulaDayLabel(date: string, today: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
  const base = `${WEEKDAYS[weekday]} ${day} de ${MONTHS[month! - 1]}`;
  const diff = daysBetween(today, date);
  if (diff === 0) return `hoy, ${base}`;
  if (diff === 1) return `mañana, ${base}`;
  return base;
}
