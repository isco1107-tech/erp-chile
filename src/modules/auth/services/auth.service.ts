import { prisma } from '@/lib/prisma';
import type { Prisma, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { sendEmail } from '@/lib/email/mailer';
import { buildAccountLockedNoticeEmail } from '@/lib/email/templates';
import { captureException } from '@/lib/observability';
import { hitDurableRateLimit } from '@/lib/security/durable-rate-limit';
import { findAccountIdByEmail } from '@/lib/auth/account-email';

/** Estados de tenant que permiten operar. Debe coincidir con `guards.ts`. */
const OPERATIONAL_STATUSES = ['ACTIVE', 'TRIAL'];

/**
 * Mismo umbral que `verify-totp/route.ts`: 5 intentos, 15 minutos de bloqueo.
 * Sin esto la contraseña es fuerza-bruteable sin límite — bcrypt(12) frena un
 * poco (~100-200ms por intento) pero no detiene ataques paralelos ni
 * distribuidos. Confirmado en pruebas locales: 20 intentos seguidos contra
 * /api/auth/signin, cero bloqueos.
 */
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

/**
 * Bloqueo de un correo SIN cuenta activa, con el mismo umbral y duración que
 * el de una cuenta real. Antes solo las cuentas reales se bloqueaban (429 con
 * "Demasiados intentos…") y un correo inexistente respondía siempre 401: con
 * 6 intentos se sabía si alguien tenía cuenta. Se cuenta en la base (compartido
 * entre instancias) y con el SHA-256 del correo, nunca el correo.
 */
const UNKNOWN_EMAIL_LOCK = { prefix: 'login-unknown-email', limit: MAX_ATTEMPTS, windowMs: LOCKOUT_MS };

export class SuspendedCompanyError extends Error {
  constructor() {
    super('La cuenta de tu empresa no se encuentra activa. Contacta a soporte');
  }
}

export class AccountLockedError extends Error {
  minutesLeft: number;

  constructor(minutesLeft: number) {
    super(`Demasiados intentos fallidos. Vuelve a intentar en ${minutesLeft} minuto(s)`);
    this.minutesLeft = minutesLeft;
  }
}

const DUMMY_HASH = '$2b$12$8M8fKdKgsaNr.D4NjEj7auzaCl4kApLh477i.TriJbHm0KTvVMwae';

/**
 * Todo el ciclo lock-de-fila → chequeo de bloqueo → `bcrypt.compare` →
 * registro de intento fallido va DENTRO de una sola transacción, igual que
 * `verify-totp/route.ts`. La primera versión de esto hacía el `bcrypt.compare`
 * y el chequeo de `loginLockedUntil` fuera del lock (solo el incremento del
 * contador estaba protegido) — una ráfaga de requests concurrentes contra el
 * mismo email pasaba el chequeo "no bloqueado" a la vez y cada una ejecutaba
 * su propio intento real de contraseña en paralelo antes de que cualquiera
 * alcanzara a escribir el lockout, así que un atacante con concurrencia
 * suficiente conseguía muchos más de `MAX_ATTEMPTS` intentos reales por
 * ventana. `bcrypt.compare` (bcryptjs, sin binding nativo) es CPU-only, así
 * que sostenerlo dentro de la transacción es seguro — el lock es por fila
 * (por email), no bloquea logins concurrentes de otras cuentas.
 */
export async function verifyCredentials(email: string, password: string) {
  // Capturado por la clausura de la transacción: no hay forma limpia de que
  // `$transaction` devuelva "se bloqueó recién" además del resultado normal
  // sin cambiar el contrato de retorno de toda la función para sus 3
  // llamadores — esta bandera es más simple y el aviso por correo (después,
  // fuera de la transacción) es un side-effect que de todas formas no debe
  // vivir dentro de una transacción de base de datos.
  let justLocked: { userId: string; companyId: string | null } | null = null;
  let noAccount = false;

  const user = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // El correo se busca sin distinguir mayúsculas (cuentas antiguas pueden
    // tenerlas); el lock va sobre la fila ya resuelta por id.
    const accountId = await findAccountIdByEmail(tx, email);
    if (accountId) await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${accountId} FOR UPDATE`;
    const user = accountId
      ? await tx.user.findUnique({
          where: { id: accountId },
          include: { company: { select: { status: true } } },
        })
      : null;

    // Correo inexistente o cuenta desactivada: sin nada que bloquear, pero
    // igual pasa por el `bcrypt.compare` contra un hash fijo en ambos casos —
    // mismo timing de respuesta que la rama de contraseña incorrecta, para no
    // convertir el endpoint en un oráculo de qué correos existen.
    if (!user || !user.isActive) {
      await bcrypt.compare(password, DUMMY_HASH);
      noAccount = true;
      return null;
    }

    if (user.loginLockedUntil && user.loginLockedUntil > new Date()) {
      throw new AccountLockedError(Math.ceil((user.loginLockedUntil.getTime() - Date.now()) / 60000));
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      const attempts = user.failedLoginAttempts + 1;
      const nowLocking = attempts >= MAX_ATTEMPTS;
      await tx.user.update({
        where: { id: user.id },
        data: nowLocking
          ? { failedLoginAttempts: 0, loginLockedUntil: new Date(Date.now() + LOCKOUT_MS) }
          : { failedLoginAttempts: attempts },
      });
      if (nowLocking) justLocked = { userId: user.id, companyId: user.companyId };
      return null;
    }

    if (user.failedLoginAttempts > 0 || user.loginLockedUntil) {
      await tx.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, loginLockedUntil: null } });
    }

    // Suspender una empresa debe cortar el acceso desde el propio login, no solo
    // en el layout: antes se emitía una cookie de sesión perfectamente válida y
    // el corte ocurría recién al renderizar /dashboard. Nadie es excepción:
    // reactivar una empresa se hace desde la Supersuite, no entrando a ella.
    if (user.company && !OPERATIONAL_STATUSES.includes(user.company.status)) {
      throw new SuspendedCompanyError();
    }

    return user;
  }, LOCKING_TX_OPTIONS);

  // El cast es por una rareza de inferencia de TS: al reasignarse solo dentro
  // del closure pasado a `$transaction`, TS angosta el tipo de `justLocked`
  // acá afuera a `null` en vez del union declarado — el cast es al mismo tipo
  // ya declarado arriba, no amplía nada.
  if ((noAccount as boolean) && user === null) {
    const hit = await hitDurableRateLimit(email.trim().toLowerCase(), UNKNOWN_EMAIL_LOCK);
    if (!hit.allowed) {
      throw new AccountLockedError(Math.max(1, Math.ceil(((hit.retryAfterMs ?? Date.now() + LOCKOUT_MS) - Date.now()) / 60000)));
    }
  }

  const lockedInfo = justLocked as { userId: string; companyId: string | null } | null;
  if (lockedInfo) {
    void notifyAccountLocked(lockedInfo.userId, lockedInfo.companyId);
  }

  return user;
}

/**
 * Avisa a Dueños/Administradores de la empresa que una cuenta se bloqueó por
 * 5 intentos fallidos seguidos — antes esto quedaba solo en `User.loginLockedUntil`,
 * sin que nadie se enterara salvo que entrara a revisar la base a mano. Un
 * usuario con `companyId: null` (cuenta heredada de plataforma) no tiene a quién avisar —
 * se omite en silencio, no es un error.
 */
async function notifyAccountLocked(userId: string, companyId: string | null): Promise<void> {
  if (!companyId) return;
  try {
    const [lockedUser, recipients] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } }),
      prisma.user.findMany({ where: { companyId, role: { in: ['OWNER', 'ADMIN'] }, isActive: true, id: { not: userId } }, select: { email: true } }),
    ]);
    if (!lockedUser || recipients.length === 0) return;

    const email = buildAccountLockedNoticeEmail({
      lockedUserName: lockedUser.name,
      lockedUserEmail: lockedUser.email,
      lockoutMinutes: LOCKOUT_MS / 60000,
      maxAttempts: MAX_ATTEMPTS,
    });
    await Promise.all(recipients.map((r) => sendEmail({ to: r.email, subject: email.subject, html: email.html, text: email.text, companyId })));
  } catch (error) {
    captureException(error, { module: 'auth', extra: { reason: 'account-locked-notice' } });
  }
}

export async function createUser(data: {
  email: string;
  password: string;
  name: string;
  role?: Role;
  companyId?: string;
}) {
  const passwordHash = await bcrypt.hash(data.password, 12);
  const user = await prisma.user.create({
    data: {
      email: data.email,
      passwordHash,
      name: data.name,
      role: data.role,
      companyId: data.companyId,
    },
  });
  return user;
}
