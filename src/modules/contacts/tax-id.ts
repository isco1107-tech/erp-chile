import { CHILE, isCountryCode } from '@/lib/country';
import { cleanRut, formatRut, validateRut } from '@/lib/chile/rut';
import { defaultDocumentKind, findDocumentKind, validateIdentity, type DocumentSubject } from '@/lib/identity/documents';
import { isBoletaCode } from '@/lib/chile/dte/codes';

/**
 * Identificador tributario de un contacto (cliente, proveedor o seller), según SU país.
 *
 * - **Chile** (o sin país, los contactos anteriores a 2026-12): RUT obligatorio, validado con
 *   Módulo 11. `rut` = `12.345.678-K`, `rutClean` = `12345678K`, `countryCode`/`taxIdType` en
 *   `null` (así un contacto chileno nuevo se guarda igual que uno antiguo).
 * - **Otro país:** el identificador es opcional (un cliente extranjero puede no tener uno a
 *   mano); si viene, se valida con el catálogo de `identity/documents` (CUIT, CNPJ, RUC, EIN…).
 *   `rutClean` = `<PAÍS>-<TIPO>-<número>`: nunca choca con un RUT chileno ni con el mismo número
 *   en otro país, y sigue sirviendo a la unicidad `(companyId, rutClean)`. Sin identificador,
 *   `rut` = '' y `rutClean` = `null` (Postgres permite varios `null` en un índice único).
 *
 * Lo comparten el esquema Zod (navegador y servidor) y el servicio, para que normalicen igual.
 */
export interface ContactTaxIdInput {
  countryCode?: string | null;
  taxIdType?: string | null;
  rut?: string | null;
}

export interface ContactTaxId {
  rut: string;
  rutClean: string | null;
  countryCode: string | null;
  taxIdType: string | null;
}

export type ContactTaxIdResult = ({ ok: true } & ContactTaxId) | { ok: false; error: string; field: 'rut' | 'countryCode' | 'taxIdType' };

const SUBJECTS: readonly DocumentSubject[] = ['COMPANY', 'PERSON'];

export function resolveContactTaxId(input: ContactTaxIdInput): ContactTaxIdResult {
  const country = input.countryCode?.trim().toUpperCase() || CHILE;
  if (!isCountryCode(country)) return { ok: false, error: 'País del contacto no reconocido', field: 'countryCode' };
  const raw = input.rut?.trim() ?? '';

  if (country === CHILE) {
    const clean = cleanRut(raw);
    if (clean.length < 2) return { ok: false, error: 'El RUT es obligatorio', field: 'rut' };
    if (!validateRut(clean)) return { ok: false, error: 'RUT inválido. Verifica que esté bien escrito, ej: 12.345.678-K', field: 'rut' };
    return { ok: true, rut: formatRut(clean), rutClean: clean, countryCode: null, taxIdType: null };
  }

  if (!raw) return { ok: true, rut: '', rutClean: null, countryCode: country, taxIdType: null };
  // Un contacto extranjero puede ser una empresa o una persona: se acepta el tipo de cualquiera de los dos.
  const requested = input.taxIdType?.trim() || defaultDocumentKind(country, 'COMPANY').type;
  const subject = SUBJECTS.find((s) => findDocumentKind(country, s, requested) !== null);
  if (!subject) return { ok: false, error: 'Selecciona un tipo de identificador válido para ese país', field: 'taxIdType' };
  const result = validateIdentity(country, subject, requested, raw);
  if (!result.ok) return { ok: false, error: result.error, field: 'rut' };
  return { ok: true, rut: result.formatted, rutClean: `${country}-${result.type}-${result.clean}`, countryCode: country, taxIdType: result.type };
}

/** ¿El contacto tiene un RUT chileno válido? Es lo que exige el SII para el receptor de una factura. */
export function chileanRutOf(contact: { rutClean: string | null; countryCode: string | null }): string | null {
  if (contact.countryCode && contact.countryCode !== CHILE) return null;
  if (!contact.rutClean || !validateRut(contact.rutClean)) return null;
  return formatRut(contact.rutClean);
}

export const RECEIVER_WITHOUT_RUT_ERROR =
  'Este cliente no tiene RUT chileno y una factura, guía o nota electrónica exige el RUT del receptor. Agrega su RUT en Contactos o emite una boleta.';

interface ReceiverSource {
  rut: string;
  rutClean: string | null;
  countryCode: string | null;
  razonSocial: string;
  giro: string | null;
  address: string | null;
  comuna: string | null;
}

/** ¿Es un contacto sin RUT chileno (extranjero o sin identificador)? Los chilenos de siempre nunca lo son. */
export function lacksChileanRut(contact: { rutClean: string | null; countryCode: string | null }): boolean {
  return contact.rutClean === null || (contact.countryCode != null && contact.countryCode !== CHILE);
}

/**
 * Receptor del XML del DTE. Un contacto chileno va como siempre (su `rut` guardado). Uno sin RUT
 * chileno: en una boleta, `null` (consumidor final 66.666.666-6, que el SII acepta); en factura,
 * guía o nota lanza `RECEIVER_WITHOUT_RUT_ERROR` — se llama dentro de la transacción de la
 * emisión, así que la venta y el folio vuelven atrás en vez de quedar un documento inválido.
 */
export function dteReceiverOf(contact: ReceiverSource, siiCode: number) {
  if (lacksChileanRut(contact)) {
    if (isBoletaCode(siiCode)) return null;
    throw new Error(RECEIVER_WITHOUT_RUT_ERROR);
  }
  return { rut: contact.rut, businessName: contact.razonSocial, giro: contact.giro, address: contact.address, comuna: contact.comuna, ciudad: null };
}
