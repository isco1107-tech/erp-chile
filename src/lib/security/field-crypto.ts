import crypto from 'crypto';
import { decryptWithKeyring, domainKeyring } from './keyring';

/**
 * Cifrado a nivel de campo de datos personales sensibles (art. 14 quáter y quinquies, Ley 21.719),
 * además del cifrado en reposo de la base. AES-256-GCM con la llave propia del dominio
 * (`PERSONAL_DATA_ENCRYPTION_KEY`) o, si no está, la de respaldo (`TOTP_ENCRYPTION_KEY`), como el resto.
 *
 * Lectura TOLERANTE: un valor sin el prefijo es un dato antiguo en claro y se devuelve tal cual; así se
 * puede cifrar de a poco (`scripts/encrypt-personal-fields.ts`) sin cortar nada. Cifrar un valor ya
 * cifrado lo deja igual (idempotente): guardar de vuelta lo que se leyó nunca lo cifra dos veces.
 */

const PREFIX = 'pdenc1:';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEYS = domainKeyring('personal-data', ['PERSONAL_DATA_ENCRYPTION_KEY', 'TOTP_ENCRYPTION_KEY'], 'PERSONAL_DATA_ENCRYPTION_KEY (o TOTP_ENCRYPTION_KEY) no está configurada; sin ella no se pueden guardar datos sensibles');

/** Campos protegidos por modelo. Agregar uno aquí exige cifrarlo al escribir y descubrirlo al leer. */
export const PROTECTED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  Candidate: ['condicionesMedicas'],
};

export function isProtected(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function protectField(value: string): string {
  if (isProtected(value)) return value;
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, KEYS.encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${PREFIX}${[iv, cipher.getAuthTag(), encrypted].map((b) => b.toString('base64')).join('.')}`;
}

export function revealField(value: string): string {
  if (!isProtected(value)) return value;
  const [ivB64, tagB64, dataB64] = value.slice(PREFIX.length).split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Formato inválido de dato protegido');
  return decryptWithKeyring(KEYS, (key) => {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  });
}

/** Cifra si hay valor; `null`/`undefined`/vacío pasan tal cual. */
export function protectOptional<T extends string | null | undefined>(value: T): T | string {
  return typeof value === 'string' && value !== '' ? protectField(value) : value;
}

export function revealOptional<T extends string | null | undefined>(value: T): T | string {
  return typeof value === 'string' && value !== '' ? revealField(value) : value;
}

/** Devuelve la fila con sus campos protegidos descifrados (copia; la original no se toca). */
export function revealProtectedFields<T extends Record<string, unknown>>(model: string, row: T): T {
  const fields = PROTECTED_FIELDS[model];
  if (!fields) return row;
  const copy: Record<string, unknown> = { ...row };
  for (const field of fields) {
    const value = copy[field];
    if (typeof value === 'string') copy[field] = revealField(value);
  }
  return copy as T;
}
