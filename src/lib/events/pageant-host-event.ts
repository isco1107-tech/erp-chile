import { z } from 'zod';
import { santiagoDateParts } from '@/lib/chile/timezone';
import { normalizeInstagramHandle } from './pageant-contact';
import { normalizePartnerLink } from './pageant-partners';

/**
 * Evento anfitrión del certamen: el festival, la fiesta o el aniversario del que
 * sale la reina («Miss X se corona en el Festival de X»). Lo escribe la
 * organización en «Sitio público» y el micrositio lo muestra en una franja bajo
 * la portada, con los días que faltan. Sin nombre no aparece: nunca se inventa.
 *
 * Las fechas son días calendario (`AAAA-MM-DD`), sin hora: si el evento no ha
 * publicado a qué hora parte, el sitio tampoco lo insinúa con un reloj.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Un día real del calendario (`2027-02-30` no lo es). */
export function isCalendarDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Máximo de caracteres de cada texto (el mismo en el formulario y en el esquema). */
export const PAGEANT_HOST_EVENT_LIMITS = { name: 90, venue: 120, href: 300, instagram: 100 } as const;

const text = (max: number) => z.string().trim().max(max).catch('').default('');
const day = z.string().refine((value) => value === '' || isCalendarDay(value)).catch('').default('');

export const EMPTY_HOST_EVENT = { name: '', startsOn: '', endsOn: '', venue: '', href: '', instagram: '' };

/** Lectura tolerante: un dato mal escrito queda vacío y el resto del diseño se conserva. */
export const pageantHostEventSchema = z
  .object({
    name: text(PAGEANT_HOST_EVENT_LIMITS.name),
    startsOn: day,
    endsOn: day,
    venue: text(PAGEANT_HOST_EVENT_LIMITS.venue),
    href: text(PAGEANT_HOST_EVENT_LIMITS.href),
    instagram: text(PAGEANT_HOST_EVENT_LIMITS.instagram),
  })
  .catch({ ...EMPTY_HOST_EVENT })
  .prefault({});
export type PageantHostEvent = z.infer<typeof pageantHostEventSchema>;

export interface HostEventView {
  name: string;
  /** «parte del», «parte de la» o «parte de», según cómo empieza el nombre. */
  link: string;
  /** «5 y 6 de febrero de 2027»; `null` sin fecha. */
  dates: string | null;
  /** «5 de febrero»: el primer día, para «Rumbo al…». */
  startLabel: string | null;
  venue: string | null;
  href: string | null;
  /** Cuenta de Instagram del evento, sin @. */
  instagram: string | null;
  /** Días que faltan para el primer día (0 = empezó o ya pasó). */
  daysLeft: number;
  phase: 'undated' | 'upcoming' | 'live' | 'past';
}

const utc = (value: string) => new Date(`${value}T00:00:00Z`);
const format = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CL', { ...options, timeZone: 'UTC' }).format(utc(value));
const dayMonth = (value: string) => format(value, { day: 'numeric', month: 'long' });
const DAY_MS = 86_400_000;

/** «5 de febrero de 2027», «5 y 6 de febrero de 2027», «5 al 9 de febrero…», «30 de enero al 2 de febrero…». */
export function hostEventDates(startsOn: string, endsOn: string): string | null {
  if (!isCalendarDay(startsOn)) return null;
  const year = startsOn.slice(0, 4);
  if (!isCalendarDay(endsOn) || endsOn <= startsOn) return `${dayMonth(startsOn)} de ${year}`;
  if (startsOn.slice(0, 4) !== endsOn.slice(0, 4)) return `${dayMonth(startsOn)} de ${year} al ${dayMonth(endsOn)} de ${endsOn.slice(0, 4)}`;
  const consecutive = utc(endsOn).getTime() - utc(startsOn).getTime() === DAY_MS;
  const joint = consecutive ? 'y' : 'al';
  const sameMonth = startsOn.slice(0, 7) === endsOn.slice(0, 7);
  return `${sameMonth ? format(startsOn, { day: 'numeric' }) : dayMonth(startsOn)} ${joint} ${dayMonth(endsOn)} de ${year}`;
}

/** Primeras palabras con que se sabe el artículo; con cualquier otra queda «parte de», que nunca suena mal. */
const MASCULINE = /^(primer|segundo|tercer|festival|carnaval|aniversario|encuentro|concurso|campeonato|certamen|verano)(?!\p{L})/iu;
const FEMININE = /^(primera|segunda|tercera|fiesta|feria|semana|gala|expo|noche|muestra|celebraci[oó]n)(?!\p{L})/iu;

/** «parte del» Primer Festival, «parte de la» Fiesta de la Vendimia, «parte de» Temuco Suena. */
export function hostEventLink(name: string): string {
  const start = name.trim();
  return MASCULINE.test(start) ? 'parte del' : FEMININE.test(start) ? 'parte de la' : 'parte de';
}

/** Lo que muestra la franja, calculado en el servidor con el «hoy» de Santiago. */
export function hostEventView(event: PageantHostEvent | null | undefined, now: Date): HostEventView | null {
  const name = event?.name.trim();
  if (!event || !name) return null;
  const starts = isCalendarDay(event.startsOn) ? event.startsOn : null;
  const ends = starts && isCalendarDay(event.endsOn) && event.endsOn > starts ? event.endsOn : starts;
  const today = santiagoDateParts(now);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const daysLeft = starts ? Math.max(0, Math.round((utc(starts).getTime() - todayUtc) / DAY_MS)) : 0;
  const phase = !starts || !ends ? 'undated' : daysLeft > 0 ? 'upcoming' : utc(ends).getTime() >= todayUtc ? 'live' : 'past';
  return {
    name,
    link: hostEventLink(name),
    dates: starts ? hostEventDates(event.startsOn, event.endsOn) : null,
    startLabel: starts ? dayMonth(starts) : null,
    venue: event.venue.trim() || null,
    href: normalizePartnerLink(event.href) ?? null,
    instagram: normalizeInstagramHandle(event.instagram),
    daysLeft,
    phase,
  };
}

/** Qué corregir antes de guardar, en palabras de la persona. `null` si está bien. */
export function hostEventProblem(event: PageantHostEvent): string | null {
  const { name, startsOn, endsOn, venue, href, instagram } = event;
  if (!name.trim()) return startsOn || endsOn || venue.trim() || href.trim() || instagram.trim() ? 'Escribe el nombre del evento: sin nombre, la franja no aparece.' : null;
  if (endsOn && !startsOn) return 'Falta el primer día del evento.';
  if (startsOn && endsOn && endsOn < startsOn) return 'El último día es anterior al primero.';
  if (normalizePartnerLink(href) === undefined) return 'El enlace debe ser una dirección web (por ejemplo, festival.cl) o una cuenta de Instagram (@cuenta).';
  if (instagram.trim() && !normalizeInstagramHandle(instagram)) return 'El Instagram debe ser una cuenta (@cuenta) o el enlace de su perfil.';
  return null;
}
