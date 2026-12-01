import { CHILE, isCountryCode } from '@/lib/country';
import { defaultDocumentKind, validateIdentity } from '@/lib/identity/documents';

export interface CompanyTaxIdInput {
  /** País de la empresa (ISO alfa-2); sin valor, Chile. */
  countryCode?: string;
  /** Tipo del identificador (clave de `identity/documents`); sin valor, el principal del país. */
  taxIdType?: string;
  /** Fuera de Chile puede faltar: la empresa nace sin identificador tributario (nunca se inventa uno). */
  rut?: string;
}

export type CompanyTaxIdResult =
  | { ok: true; countryCode: string; taxIdType: string | null; formatted: string | null }
  | { ok: false; error: string };

/**
 * Identificador tributario de una empresa nueva según su país. Lo comparten el
 * esquema del alta, `createTenant` y la orden `empresa.crear`, para que los tres
 * normalicen igual (la búsqueda de «ya existe» usa el mismo texto que se guarda).
 */
export function resolveCompanyTaxId(input: CompanyTaxIdInput): CompanyTaxIdResult {
  const countryCode = input.countryCode || CHILE;
  if (!isCountryCode(countryCode)) return { ok: false, error: 'País de la empresa no reconocido' };
  if (!input.rut?.trim() && countryCode !== CHILE) return { ok: true, countryCode, taxIdType: null, formatted: null };
  const taxIdType = input.taxIdType || defaultDocumentKind(countryCode, 'COMPANY').type;
  const result = validateIdentity(countryCode, 'COMPANY', taxIdType, input.rut ?? '');
  if (!result.ok) {
    return { ok: false, error: countryCode === CHILE && taxIdType === 'RUT' ? 'El RUT de la empresa no es válido' : result.error };
  }
  return { ok: true, countryCode, taxIdType: result.type, formatted: result.formatted };
}
