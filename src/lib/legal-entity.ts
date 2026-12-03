/**
 * Forma jurídica de una organización (`Company.legalEntityType`).
 *
 * Es un dato descriptivo, válido en cualquier país: NO enciende ni apaga reglas
 * tributarias (esas salen del país, ver `src/lib/country.ts` y
 * `withCountryRules`). Sirve para que el alta y el perfil de empresa digan qué
 * tipo de organización es, sin forzar a una ONG o a un profesional
 * independiente a declararse "sociedad".
 *
 * Las claves son estables (se guardan en la base): agregar está bien; cambiar o
 * quitar una deja huérfanas a las empresas que la usan.
 */
export const LEGAL_ENTITY_TYPES = [
  'INDIVIDUAL',
  'SOLE_PROPRIETORSHIP',
  'COMPANY',
  'COOPERATIVE',
  'NONPROFIT',
  'FOUNDATION',
  'PUBLIC_INSTITUTION',
  'EDUCATIONAL_INSTITUTION',
  'OTHER',
] as const;

export type LegalEntityType = (typeof LEGAL_ENTITY_TYPES)[number];

export const LEGAL_ENTITY_LABELS: Record<LegalEntityType, string> = {
  INDIVIDUAL: 'Persona natural / profesional independiente',
  SOLE_PROPRIETORSHIP: 'Empresa individual (unipersonal)',
  COMPANY: 'Sociedad (SpA, Ltda., S.A., S.L., LLC…)',
  COOPERATIVE: 'Cooperativa',
  NONPROFIT: 'Organización sin fines de lucro / ONG / asociación',
  FOUNDATION: 'Fundación',
  PUBLIC_INSTITUTION: 'Institución pública',
  EDUCATIONAL_INSTITUTION: 'Institución educacional',
  OTHER: 'Otra',
};

export function isLegalEntityType(value: unknown): value is LegalEntityType {
  return typeof value === 'string' && (LEGAL_ENTITY_TYPES as readonly string[]).includes(value);
}
