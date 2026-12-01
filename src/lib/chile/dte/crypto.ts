import crypto from 'crypto';
import { decryptWithKeyring, domainKeyring } from '@/lib/security/keyring';

/**
 * Cifrado en reposo del CAF.
 *
 * El CAF contiene la llave privada RSA con la que se timbra cada documento de
 * su rango: quien la obtiene puede emitir facturas a nombre de la empresa. Por
 * eso el XML nunca se guarda en claro en la base — el mismo criterio que ya se
 * aplica a los secretos TOTP y a la mensajería interna.
 *
 * Sigue el patrón de `src/lib/messaging/crypto.ts`: AES-256-GCM con separación
 * de dominio, de modo que aunque el secreto de origen sea el mismo, la llave
 * derivada es distinta a la de mensajería y a la de TOTP. Así, comprometer una
 * no compromete las otras.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

const KEYS = domainKeyring('dte-caf', ['DTE_ENCRYPTION_KEY', 'TOTP_ENCRYPTION_KEY'], 'DTE_ENCRYPTION_KEY (o TOTP_ENCRYPTION_KEY) no está configurada; sin ella no se puede guardar ni leer un CAF');

function getKey(): Buffer {
  return KEYS.encryptionKey();
}

/** Cifra el XML del CAF. Formato "iv.authTag.ciphertext" en base64. */
export function encryptCafXml(plainXml: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainXml, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv, authTag, encrypted].map((buffer) => buffer.toString('base64')).join('.');
}

/**
 * Descifra el XML del CAF.
 *
 * GCM autentica además de cifrar: si alguien modificó el registro en la base,
 * `final()` lanza en vez de devolver bytes corruptos que producirían timbres
 * inválidos sin que nadie se entere hasta que el SII los rechace.
 */
export function decryptCafXml(stored: string): string {
  const [ivB64, tagB64, dataB64] = stored.split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Formato inválido de CAF cifrado');

  const decrypted = decryptWithKeyring(KEYS, (key) => {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  });
  return decrypted.toString('utf8');
}

/**
 * Llave privada del certificado digital de la empresa. Con ella se firma a
 * nombre de una persona ante el SII, así que tiene su propia llave derivada
 * (dominio `dte-certificate`): comprometer la del CAF no abre esta.
 */
const CERTIFICATE_KEYS = domainKeyring(
  'dte-certificate',
  ['DTE_ENCRYPTION_KEY', 'TOTP_ENCRYPTION_KEY'],
  'DTE_ENCRYPTION_KEY (o TOTP_ENCRYPTION_KEY) no está configurada; sin ella no se puede guardar ni usar el certificado digital'
);

export function encryptCertificateKey(privateKeyPem: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, CERTIFICATE_KEYS.encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(privateKeyPem, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((buffer) => buffer.toString('base64')).join('.');
}

export function decryptCertificateKey(stored: string): string {
  const [ivB64, tagB64, dataB64] = stored.split('.');
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Formato inválido de certificado cifrado');
  return decryptWithKeyring(CERTIFICATE_KEYS, (key) => {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  }).toString('utf8');
}
