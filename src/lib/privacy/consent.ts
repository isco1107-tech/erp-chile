/**
 * Consentimiento (arts. 12 y 16 quáter, Ley 21.719): finalidades con constancia y
 * quién debe darlo según la edad. Son reglas puras: las usan los formularios
 * públicos y el servidor, nunca el navegador como única barrera.
 */

export const CONSENT_PURPOSES = {
  CANDIDATE_APPLICATION: 'Postulación a un certamen o evento',
  ACADEMY_ENROLLMENT: 'Inscripción en una academia',
  MARKETING: 'Comunicaciones comerciales',
  IMAGE_USE: 'Uso de imagen y fotografías',
} as const;

export type ConsentPurpose = keyof typeof CONSENT_PURPOSES;

/** Menores de esta edad: siempre consienten su padre, madre o tutor. */
export const GUARDIAN_ALWAYS_UNDER = 14;
/** Entre 14 y esta edad: consienten solos salvo datos sensibles (salud, biometría, situación socioeconómica…). */
export const GUARDIAN_FOR_SENSITIVE_UNDER = 16;

export type ConsentGiver = 'SUBJECT' | 'GUARDIAN';

/** Edad cumplida en `now` (fecha de nacimiento y hoy comparadas por día calendario UTC). */
export function ageOn(birthDate: Date, now: Date = new Date()): number {
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday = now.getUTCMonth() < birthDate.getUTCMonth() || (now.getUTCMonth() === birthDate.getUTCMonth() && now.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * Quién debe dar el consentimiento. Sin fecha de nacimiento no se puede saber:
 * se pide el del padre, madre o tutor solo si hay otro indicio de minoría; aquí
 * se devuelve `UNKNOWN` para que el llamador pida la fecha en vez de asumir.
 */
export function consentRequirement(input: { birthDate: Date | null | undefined; sensitive: boolean; now?: Date }): ConsentGiver | 'UNKNOWN' {
  if (!input.birthDate) return 'UNKNOWN';
  const age = ageOn(input.birthDate, input.now);
  if (age < GUARDIAN_ALWAYS_UNDER) return 'GUARDIAN';
  if (age < GUARDIAN_FOR_SENSITIVE_UNDER && input.sensitive) return 'GUARDIAN';
  return 'SUBJECT';
}
