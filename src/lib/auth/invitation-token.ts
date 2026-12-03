import crypto from 'crypto';
import { decryptWithKeyring, domainKeyring } from '@/lib/security/keyring';
import { captureException } from '@/lib/observability';

/**
 * Token de invitación al equipo (`Invitation`).
 *
 * El enlace del correo lleva el token en claro; la base guarda solo su SHA-256
 * (`tokenHash`, con el que se busca al aceptar), igual que `PasswordResetToken`
 * y `UserSession`: quien lea una copia de la base no puede canjear una
 * invitación pendiente ni crear una cuenta dentro de la empresa.
 *
 * Para que Configuración → Equipo pueda seguir ofreciendo «Copiar enlace», el
 * token también se guarda CIFRADO (`tokenEncrypted`, AES-256-GCM con su propia
 * llave derivada): leerlo exige la base Y la llave del servidor.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

const KEYS = domainKeyring(
  'team-invitations',
  ['INVITATION_ENCRYPTION_KEY', 'TOTP_ENCRYPTION_KEY'],
  'INVITATION_ENCRYPTION_KEY (o TOTP_ENCRYPTION_KEY) no está configurada; sin ella no se puede guardar el enlace de una invitación para copiarlo después'
);

export function newInvitationToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashInvitationToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

/**
 * Cifra el token para «Copiar enlace». Nunca lanza: sin llave configurada la
 * invitación igual se crea y se envía por correo; solo no se podrá copiar el
 * enlace después (Reenviar genera uno nuevo).
 */
export function encryptInvitationToken(token: string): string | null {
  try {
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv(ALGORITHM, KEYS.encryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((buffer) => buffer.toString('base64')).join('.');
  } catch (error) {
    captureException(error, { module: 'auth', extra: { reason: 'invitation-token-encrypt' } });
    return null;
  }
}

/** Token en claro a partir de lo guardado, o `null` si no se puede recuperar. */
export function decryptInvitationToken(stored: string | null): string | null {
  if (!stored) return null;
  const [ivB64, tagB64, dataB64] = stored.split('.');
  if (!ivB64 || !tagB64 || !dataB64) return null;
  try {
    const decrypted = decryptWithKeyring(KEYS, (key) => {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
    });
    return decrypted.toString('utf8');
  } catch (error) {
    captureException(error, { module: 'auth', extra: { reason: 'invitation-token-decrypt' } });
    return null;
  }
}

/** Lo que se guarda de un token nuevo: la huella para buscarlo y la copia cifrada para «Copiar enlace». */
export function invitationTokenColumns(token: string): { token: null; tokenHash: string; tokenEncrypted: string | null } {
  return { token: null, tokenHash: hashInvitationToken(token), tokenEncrypted: encryptInvitationToken(token) };
}
