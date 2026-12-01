import { CHILE, isCountryCode } from '@/lib/country';
import { defaultDocumentKind, validateIdentity, type DocumentSubject } from './documents';

/** Lo que llega de un formulario con ficha de identidad (todo opcional). */
export interface IdentityInput {
  residenceCountry?: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
}

/** Lo que se guarda: los tres campos juntos o los tres vacíos. */
export interface IdentityValue {
  residenceCountry: string | null;
  documentType: string | null;
  /** Normalizado (sin puntos ni guiones); se muestra con el formato del tipo. */
  documentNumber: string | null;
}

export type IdentityResolution = { ok: true; value: IdentityValue } | { ok: false; error: string };

const EMPTY: IdentityValue = { residenceCountry: null, documentType: null, documentNumber: null };

/**
 * Valida la ficha de identidad de UNA persona o empresa. Sin número = ficha vacía
 * (se puede llenar después); con número exige país y tipo coherentes. El país
 * por omisión es Chile y el tipo por omisión el primero de su país.
 */
export function resolveIdentity(subject: DocumentSubject, input: IdentityInput): IdentityResolution {
  const country = input.residenceCountry?.trim() || null;
  if (country && !isCountryCode(country)) return { ok: false, error: 'Selecciona un país de residencia válido' };

  const number = input.documentNumber?.trim() ?? '';
  if (!number) return { ok: true, value: { ...EMPTY, residenceCountry: country } };

  const effectiveCountry = country ?? CHILE;
  const type = input.documentType?.trim() || defaultDocumentKind(effectiveCountry, subject).type;
  const result = validateIdentity(effectiveCountry, subject, type, number);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, value: { residenceCountry: effectiveCountry, documentType: result.type, documentNumber: result.clean } };
}
