import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email/mailer';
import { buildNewLoginNoticeEmail } from '@/lib/email/templates';
import { captureException } from '@/lib/observability';
import { createAuditLog } from '@/lib/auth/audit';

/**
 * Registro de sesiones: la fuente de verdad de qué sesión sigue viva.
 *
 * El JWT por sí solo no puede cerrarse antes de expirar, así que esta tabla se
 * llena junto al token (mismo evento: login, aceptar invitación, cambio de
 * contraseña o de empresa) y cada request la consulta.
 *
 * SESIÓN ÚNICA POR USUARIO: una licencia no se traspasa, así que cada persona
 * solo puede tener UN dispositivo activo. Gana el último inicio de sesión: al
 * entrar en uno nuevo se cierra el anterior (en vez de bloquear el nuevo, que
 * dejaría fuera al dueño legítimo si se le quedó un navegador abierto, o a
 * quien comparte la clave dejar fuera a su verdadero dueño). Tres capas:
 *  1. `recordSession` cierra todas las demás en la misma transacción que crea
 *     la nueva, con la fila del usuario bloqueada (dos logins simultáneos se
 *     ordenan, no se pisan).
 *  2. La base tiene un índice único parcial (`UserSession_one_live_per_user`):
 *     aunque un código futuro olvidara el paso 1, dos sesiones vivas fallan.
 *  3. Cada request exige su fila viva (`getSessionState`): un token SIN fila ya
 *     no pasa (antes sí, y bastaba un fallo al registrar para saltarse todo).
 */

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
/** No vale la pena escribir `lastSeenAt` en cada request; alcanza con refrescarlo cada tanto. */
const TOUCH_THROTTLE_MS = 5 * 60 * 1000;

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function sessionExpiryFromNow(): Date {
  return new Date(Date.now() + SESSION_TTL_MS);
}

export interface RecordSessionInput {
  userId: string;
  companyId: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  /**
   * Token que ESTE mismo dispositivo ya tenía y que esta emisión reemplaza
   * (cambio de empresa o de contraseña): se cierra como reemplazo, no como
   * "otro dispositivo desplazado".
   */
  replacesToken?: string | null;
}

/**
 * Crea la sesión nueva y cierra todas las demás de la persona, en una sola
 * transacción. LANZA si no puede: emitir un token sin su fila lo dejaría
 * inservible (cada request exige la fila), así que el llamador debe fallar el
 * login y no poner la cookie.
 */
export async function recordSession(input: RecordSessionInput): Promise<void> {
  const ipAddress = input.ipAddress?.slice(0, 100) || null;
  const userAgent = input.userAgent?.slice(0, 300) || null;
  const replacesHash = input.replacesToken ? hashSessionToken(input.replacesToken) : null;

  // Antes de crear la fila: ¿esta IP ya inició sesión con esta cuenta
  // alguna vez? Si nunca (y la cuenta ya tenía sesiones previas, para no
  // avisar en el login de bienvenida de una cuenta recién creada), es una
  // señal de seguridad real — se avisa por correo fuera de este await
  // para no demorar el login por un problema de SMTP.
  if (ipAddress) {
    void checkAndNotifyNewLoginLocation(input.userId, ipAddress, userAgent);
  }

  const now = new Date();
  const displaced = await prisma.$transaction(async (tx) => {
    // Serializa los inicios de sesión de la MISMA persona: el segundo espera al
    // primero y luego cierra la sesión que éste creó (gana el último).
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${input.userId} FOR UPDATE`;

    const otherDevices = { userId: input.userId, revokedAt: null, ...(replacesHash ? { tokenHash: { not: replacesHash } } : {}) };
    const others = await tx.userSession.findMany({ where: otherDevices, select: { ipAddress: true, userAgent: true, lastSeenAt: true, expiresAt: true } });
    if (others.length > 0) {
      await tx.userSession.updateMany({ where: otherDevices, data: { revokedAt: now, revokedReason: 'DISPLACED' } });
    }
    if (replacesHash) {
      await tx.userSession.updateMany({
        where: { userId: input.userId, revokedAt: null, tokenHash: replacesHash },
        data: { revokedAt: now, revokedReason: 'REPLACED' },
      });
    }

    await tx.userSession.create({
      data: {
        userId: input.userId,
        companyId: input.companyId,
        tokenHash: hashSessionToken(input.token),
        userAgent,
        ipAddress,
        expiresAt: sessionExpiryFromNow(),
      },
    });
    // Una fila ya vencida que nunca se cerró no era un dispositivo en uso.
    return others.filter((other) => other.expiresAt > now);
  });

  if (displaced.length > 0) await auditDisplacement(input, displaced, ipAddress, userAgent);
}

/** Deja huella de quién perdió su sesión y desde dónde se la quitaron: es la señal de una licencia compartida. */
async function auditDisplacement(
  input: RecordSessionInput,
  displaced: { ipAddress: string | null; userAgent: string | null; lastSeenAt: Date }[],
  ipAddress: string | null,
  userAgent: string | null
): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { email: true } });
    await createAuditLog({
      companyId: input.companyId,
      userId: input.userId,
      userEmail: user?.email ?? 'desconocido',
      action: 'UPDATE',
      entity: 'UserSession',
      entityId: input.userId,
      ipAddress: ipAddress ?? undefined,
      metadata: {
        reason: 'displaced_by_new_login',
        newUserAgent: userAgent,
        displaced: displaced.map((d) => ({ ipAddress: d.ipAddress, userAgent: d.userAgent, lastSeenAt: d.lastSeenAt })),
      },
    });
  } catch (error) {
    captureException(error, { module: 'auth', companyId: input.companyId, userId: input.userId, extra: { reason: 'auditDisplacement' } });
  }
}

/**
 * Aviso de seguridad: nuevo inicio de sesión desde una IP que esta cuenta
 * nunca había usado. Corre ANTES de crear la fila nueva a propósito —
 * necesita que la ausencia de coincidencias sea real, no un artefacto de
 * haber creado la fila un instante antes en la misma llamada. `isFirstLogin`
 * (cuenta sin ninguna sesión previa) se excluye a propósito: el primer login
 * de una cuenta nueva siempre es "una IP nunca vista", y avisar ahí sería
 * ruido, no una señal de seguridad.
 */
async function checkAndNotifyNewLoginLocation(userId: string, ipAddress: string, userAgent: string | null): Promise<void> {
  try {
    const [priorSessionCount, sameIpCount] = await Promise.all([
      prisma.userSession.count({ where: { userId } }),
      prisma.userSession.count({ where: { userId, ipAddress } }),
    ]);
    const isFirstLoginEver = priorSessionCount === 0;
    if (isFirstLoginEver || sameIpCount > 0) return;

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } });
    if (!user) return;

    const email = buildNewLoginNoticeEmail({ userName: user.name, ipAddress, userAgent, loginAt: new Date() });
    await sendEmail({ to: user.email, subject: email.subject, html: email.html, text: email.text });
  } catch (error) {
    captureException(error, { module: 'auth', userId, extra: { reason: 'checkAndNotifyNewLoginLocation' } });
  }
}

export type SessionState = 'active' | 'missing' | 'expired' | 'revoked' | 'displaced';

/**
 * Estado de la sesión de ESTE token. Falla CERRADO: un token sin fila (o de
 * otra persona) es `missing`, no válido — si bastara con no tener fila, una
 * sesión cuyo registro falló escaparía de toda la política de dispositivo único.
 * Si la base no responde, lanza y la request falla (nunca se deja pasar).
 */
export async function getSessionState(token: string, userId: string): Promise<SessionState> {
  const session = await prisma.userSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { userId: true, revokedAt: true, revokedReason: true, expiresAt: true },
  });
  if (!session || session.userId !== userId) return 'missing';
  if (session.revokedAt) return session.revokedReason === 'DISPLACED' ? 'displaced' : 'revoked';
  if (session.expiresAt <= new Date()) return 'expired';
  return 'active';
}

export async function touchSession(token: string): Promise<void> {
  try {
    await prisma.userSession.updateMany({
      where: { tokenHash: hashSessionToken(token), revokedAt: null, lastSeenAt: { lt: new Date(Date.now() - TOUCH_THROTTLE_MS) } },
      data: { lastSeenAt: new Date() },
    });
  } catch {
    // No crítico: si falla, la próxima request lo vuelve a intentar.
  }
}

export async function revokeSessionByToken(token: string): Promise<void> {
  await prisma.userSession.updateMany({
    where: { tokenHash: hashSessionToken(token) },
    data: { revokedAt: new Date() },
  });
}
