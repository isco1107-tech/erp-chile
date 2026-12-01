/**
 * Documentos de identificación por país (persona y empresa).
 *
 * Regla: el dígito verificador SOLO se valida cuando el algoritmo es público y
 * está comprobado (RUT de Chile, CPF/CNPJ de Brasil, CUIT/CUIL de Argentina,
 * DNI/NIE de España). En los demás tipos se valida el formato (largo y
 * caracteres) y nada más: inventar una verificación que no se probó rechazaría
 * documentos reales. Todo país tiene además «Pasaporte» y «Otro documento».
 *
 * Código puro: lo usan el navegador y el servidor con el mismo resultado.
 */
import { cleanRut, formatRut, validateRut } from '@/lib/chile/rut';
import { CHILE, isCountryCode } from '@/lib/country';

export type DocumentSubject = 'PERSON' | 'COMPANY';

export interface DocumentKind {
  /** Clave estable que se guarda en la base (`User.documentType`). Nunca cambiarla. */
  type: string;
  label: string;
  /** Quién puede tenerlo: una persona, una empresa o ambos. */
  subjects: readonly DocumentSubject[];
  placeholder: string;
  /** Mayúsculas y solo los caracteres que cuentan (sin puntos, guiones ni espacios). */
  normalize: (raw: string) => string;
  /** `clean` ya viene normalizado. */
  isValid: (clean: string) => boolean;
  /** Texto canónico para mostrar (`12.345.678-K`); sin formato propio devuelve `clean`. */
  format: (clean: string) => string;
  /** Qué falló, en español, cuando `isValid` es falso. */
  hint: string;
}

const alnum = (raw: string): string => raw.replace(/[^0-9a-zA-Z]/g, '').toUpperCase();
const digits = (raw: string): string => raw.replace(/\D/g, '');
const identity = (clean: string): string => clean;

function numeric(type: string, label: string, subjects: readonly DocumentSubject[], min: number, max: number, placeholder: string): DocumentKind {
  return {
    type,
    label,
    subjects,
    placeholder,
    normalize: digits,
    isValid: (clean) => clean.length >= min && clean.length <= max,
    format: identity,
    hint: min === max ? `Debe tener ${min} dígitos` : `Debe tener entre ${min} y ${max} dígitos`,
  };
}

function alphanumeric(type: string, label: string, subjects: readonly DocumentSubject[], min: number, max: number, placeholder: string): DocumentKind {
  return {
    type,
    label,
    subjects,
    placeholder,
    normalize: alnum,
    isValid: (clean) => clean.length >= min && clean.length <= max,
    format: identity,
    hint: `Debe tener entre ${min} y ${max} letras o números`,
  };
}

const BOTH = ['PERSON', 'COMPANY'] as const;
const PERSON = ['PERSON'] as const;
const COMPANY = ['COMPANY'] as const;

// ───────────────────────────── Algoritmos con dígito verificador ─────────────────────────────

/** Suma ponderada módulo 11 de los `weights` aplicados de izquierda a derecha. */
function weightedMod11(body: string, weights: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) sum += Number(body[i]) * weights[i]!;
  return sum % 11;
}

export function isValidCpf(clean: string): boolean {
  if (!/^\d{11}$/.test(clean) || /^(\d)\1{10}$/.test(clean)) return false;
  const check = (len: number): number => {
    let sum = 0;
    for (let i = 0; i < len; i += 1) sum += Number(clean[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(clean[9]) && check(10) === Number(clean[10]);
}

export function isValidCnpj(clean: string): boolean {
  if (!/^\d{14}$/.test(clean) || /^(\d)\1{13}$/.test(clean)) return false;
  const check = (len: number): number => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i += 1) sum += Number(clean[i]) * weights[i]!;
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return check(12) === Number(clean[12]) && check(13) === Number(clean[13]);
}

/** CUIT/CUIL argentino: 11 dígitos, verificador módulo 11 con pesos 5,4,3,2,7,6,5,4,3,2. */
export function isValidCuit(clean: string): boolean {
  if (!/^\d{11}$/.test(clean)) return false;
  const rest = weightedMod11(clean, [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]);
  const expected = rest === 0 ? 0 : rest === 1 ? 9 : 11 - rest;
  return expected === Number(clean[10]);
}

const SPANISH_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

/** DNI (8 dígitos + letra) o NIE (X/Y/Z + 7 dígitos + letra) de España. */
export function isValidSpanishPersonId(clean: string): boolean {
  const dni = /^(\d{8})([A-Z])$/.exec(clean);
  if (dni) return SPANISH_LETTERS[Number(dni[1]) % 23] === dni[2];
  const nie = /^([XYZ])(\d{7})([A-Z])$/.exec(clean);
  if (nie) return SPANISH_LETTERS[Number(`${'XYZ'.indexOf(nie[1]!)}${nie[2]}`) % 23] === nie[3];
  return false;
}

// ───────────────────────────── Tipos reutilizables ─────────────────────────────

const RUT_KIND: DocumentKind = {
  type: 'RUT',
  label: 'RUT',
  subjects: BOTH,
  placeholder: '12.345.678-K',
  normalize: cleanRut,
  isValid: validateRut,
  format: formatRut,
  hint: 'El RUT no es válido (revisa el dígito verificador)',
};

const PASSPORT_KIND = alphanumeric('PASSPORT', 'Pasaporte', PERSON, 5, 15, 'Número de pasaporte');
const OTHER_PERSON_KIND = alphanumeric('OTHER', 'Otro documento', PERSON, 4, 20, 'Número del documento');
const OTHER_COMPANY_KIND = alphanumeric('OTHER', 'Otro identificador tributario', COMPANY, 4, 20, 'Identificador tributario');

const CPF_KIND: DocumentKind = {
  type: 'CPF',
  label: 'CPF',
  subjects: PERSON,
  placeholder: '123.456.789-09',
  normalize: digits,
  isValid: isValidCpf,
  format: (c) => (c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c),
  hint: 'El CPF no es válido (revisa los dígitos verificadores)',
};

const CNPJ_KIND: DocumentKind = {
  type: 'CNPJ',
  label: 'CNPJ',
  subjects: COMPANY,
  placeholder: '12.345.678/0001-95',
  normalize: digits,
  isValid: isValidCnpj,
  format: (c) => (c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c),
  hint: 'El CNPJ no es válido (revisa los dígitos verificadores)',
};

const CUIT_KIND: DocumentKind = {
  type: 'CUIT',
  label: 'CUIT / CUIL',
  subjects: BOTH,
  placeholder: '20-12345678-6',
  normalize: digits,
  isValid: isValidCuit,
  format: (c) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c),
  hint: 'El CUIT/CUIL no es válido (revisa el dígito verificador)',
};

const ES_NIF_KIND: DocumentKind = {
  type: 'NIF',
  label: 'DNI / NIE',
  subjects: PERSON,
  placeholder: '12345678Z',
  normalize: alnum,
  isValid: isValidSpanishPersonId,
  format: identity,
  hint: 'El DNI/NIE no es válido (revisa la letra)',
};

// ───────────────────────────── Catálogo por país ─────────────────────────────

export interface CountryIdentity {
  /** Código telefónico (con `+`), para precargar el teléfono. Solo donde se confirmó. */
  dialCode?: string;
  kinds: readonly DocumentKind[];
}

/**
 * Los países listados traen sus documentos propios; cualquier otro país
 * (`isCountryCode`) usa Pasaporte + Otro documento + Otro identificador tributario.
 * Agregar un país es agregar una entrada: la pantalla y la validación salen de aquí.
 */
const CATALOG: Readonly<Record<string, CountryIdentity>> = {
  CL: { dialCode: '+56', kinds: [RUT_KIND] },
  AR: {
    dialCode: '+54',
    kinds: [numeric('DNI', 'DNI', PERSON, 7, 8, '12345678'), CUIT_KIND],
  },
  BR: { dialCode: '+55', kinds: [CPF_KIND, CNPJ_KIND] },
  ES: { dialCode: '+34', kinds: [ES_NIF_KIND, alphanumeric('CIF', 'CIF / NIF empresa', COMPANY, 9, 9, 'A12345678')] },
  PE: {
    dialCode: '+51',
    kinds: [numeric('DNI', 'DNI', PERSON, 8, 8, '12345678'), numeric('RUC', 'RUC', COMPANY, 11, 11, '20123456789'), alphanumeric('CE', 'Carné de extranjería', PERSON, 9, 12, 'Número de carné')],
  },
  CO: {
    dialCode: '+57',
    kinds: [numeric('CC', 'Cédula de ciudadanía', PERSON, 6, 10, '1234567890'), numeric('NIT', 'NIT', COMPANY, 9, 10, '900123456'), alphanumeric('CE', 'Cédula de extranjería', PERSON, 6, 10, 'Número de cédula')],
  },
  MX: {
    dialCode: '+52',
    kinds: [
      alphanumeric('CURP', 'CURP', PERSON, 18, 18, 'ABCD123456HDFRRN09'),
      alphanumeric('RFC', 'RFC', BOTH, 12, 13, 'ABC123456T1A'),
    ],
  },
  UY: { dialCode: '+598', kinds: [numeric('CI', 'Cédula de identidad', PERSON, 7, 8, '12345678'), numeric('RUT', 'RUT', COMPANY, 12, 12, '210000000012')] },
  BO: { dialCode: '+591', kinds: [alphanumeric('CI', 'Cédula de identidad', PERSON, 5, 12, '1234567'), numeric('NIT', 'NIT', COMPANY, 7, 13, '1234567019')] },
  EC: { dialCode: '+593', kinds: [numeric('CI', 'Cédula', PERSON, 10, 10, '1712345678'), numeric('RUC', 'RUC', COMPANY, 13, 13, '1712345678001')] },
  PY: { dialCode: '+595', kinds: [numeric('CI', 'Cédula de identidad', PERSON, 5, 9, '1234567'), alphanumeric('RUC', 'RUC', COMPANY, 6, 10, '80012345-6')] },
  VE: { dialCode: '+58', kinds: [numeric('CI', 'Cédula de identidad', PERSON, 5, 9, '12345678'), alphanumeric('RIF', 'RIF', COMPANY, 9, 10, 'J-12345678-9')] },
  US: { dialCode: '+1', kinds: [alphanumeric('SSN', 'SSN / ITIN', PERSON, 9, 9, '123456789'), numeric('EIN', 'EIN', COMPANY, 9, 9, '12-3456789')] },
};

const COMMON_KINDS: readonly DocumentKind[] = [PASSPORT_KIND, OTHER_PERSON_KIND, OTHER_COMPANY_KIND];

/** Documentos que ofrece un país para `subject`: los propios del país y luego los comunes. */
export function documentKindsFor(countryCode: string | null | undefined, subject: DocumentSubject): DocumentKind[] {
  const country = countryCode && isCountryCode(countryCode) ? countryCode : CHILE;
  const own = CATALOG[country]?.kinds ?? [];
  return [...own, ...COMMON_KINDS].filter((kind) => kind.subjects.includes(subject));
}

export function findDocumentKind(countryCode: string | null | undefined, subject: DocumentSubject, type: string | null | undefined): DocumentKind | null {
  if (!type) return null;
  return documentKindsFor(countryCode, subject).find((kind) => kind.type === type) ?? null;
}

/** Documento por omisión del país (el primero de su lista): RUT en Chile, DNI en Argentina… */
export function defaultDocumentKind(countryCode: string | null | undefined, subject: DocumentSubject): DocumentKind {
  return documentKindsFor(countryCode, subject)[0]!;
}

/** Código telefónico de un país del catálogo, o `null` (no se inventa uno). */
export function dialCodeFor(countryCode: string | null | undefined): string | null {
  return (countryCode && CATALOG[countryCode]?.dialCode) || null;
}

export type IdentityResult =
  | { ok: true; type: string; clean: string; formatted: string }
  | { ok: false; error: string };

/** Valida y normaliza un documento. El navegador y el servidor llaman a esta misma función. */
export function validateIdentity(
  countryCode: string | null | undefined,
  subject: DocumentSubject,
  type: string | null | undefined,
  raw: string
): IdentityResult {
  const kind = findDocumentKind(countryCode, subject, type);
  if (!kind) return { ok: false, error: 'Selecciona un tipo de documento válido para ese país' };
  const clean = kind.normalize(raw);
  if (!clean) return { ok: false, error: `Ingresa el número de ${kind.label}` };
  if (!kind.isValid(clean)) return { ok: false, error: kind.hint };
  return { ok: true, type: kind.type, clean, formatted: kind.format(clean) };
}
