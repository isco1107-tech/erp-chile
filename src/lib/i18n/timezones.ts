/**
 * Zonas horarias IANA. La lista sale de `Intl` (la del motor de JavaScript),
 * no de una tabla escrita a mano.
 */
export const DEFAULT_TIME_ZONE = 'America/Santiago';

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function allTimeZones(): string[] {
  const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  // Algunos motores omiten UTC de la lista aunque lo acepten.
  return supported.includes('UTC') ? supported : ['UTC', ...supported];
}

/** Desfase actual, p. ej. «GMT-3», para mostrar junto al nombre de la zona. */
export function timeZoneOffsetLabel(timeZone: string, at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName');
    return part?.value ?? '';
  } catch {
    return '';
  }
}
