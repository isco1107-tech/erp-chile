import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import type { AuditAction, Invitation, Role } from '@prisma/client';
import { generateRandomPassword } from '@/lib/auth/password-policy';
import { accountEmailTaken, normalizeAccountEmail } from '@/lib/auth/account-email';
import {
  decryptInvitationToken,
  hashInvitationToken,
  invitationTokenColumns,
  newInvitationToken,
} from '@/lib/auth/invitation-token';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { isOperationalTenant } from '@/lib/auth/tenant-status';
import { toFeatureFlags } from '@/lib/auth/modules';
import { TERMS_VERSION } from '@/lib/legal/constants';
import type { IdentityValue } from '@/lib/identity/resolve';

export const INVITATION_TTL_DAYS = 7;
const INVITATION_TTL_HOURS = INVITATION_TTL_DAYS * 24;

/**
 * Lista POSITIVA de campos de `User` seguros para cruzar la frontera Server
 * Action → cliente. Antes era `Omit<User, 'passwordHash'>`: cualquier campo de
 * seguridad nuevo en el modelo (un secreto TOTP, un contador de intentos
 * fallidos) se filtraba automáticamente al navegador de cualquier ADMIN hasta
 * que alguien se acordara de excluirlo a mano. Con lista positiva pasa lo
 * contrario — un campo nuevo queda afuera hasta que se agregue acá a
 * propósito. Quedan fuera a propósito: `passwordHash`, `totpSecret`,
 * `totpFailedAttempts`, `totpLockedUntil`, `failedLoginAttempts`,
 * `loginLockedUntil` (material/estado de autenticación) y `sessionVersion`
 * (contador interno de invalidación sin uso en la interfaz).
 */
export const SAFE_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  residenceCountry: true,
  documentType: true,
  documentNumber: true,
  role: true,
  companyId: true,
  customRoleId: true,
  photoUrl: true,
  jobPositionId: true,
  managerId: true,
  isActive: true,
  mustChangePassword: true,
  totpEnabled: true,
  createdAt: true,
} as const satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{ select: typeof SAFE_USER_SELECT }>;

/**
 * Invitación tal como viaja al navegador: sin el token ni su huella o copia
 * cifrada. El enlace se pide aparte (`getInvitationLink`) solo para copiarlo.
 */
export const INVITATION_VIEW_SELECT = {
  id: true,
  companyId: true,
  email: true,
  role: true,
  customRoleId: true,
  expiresAt: true,
  acceptedAt: true,
  createdAt: true,
} as const satisfies Prisma.InvitationSelect;

export type InvitationView = Prisma.InvitationGetPayload<{ select: typeof INVITATION_VIEW_SELECT }>;

/** Invitación recién creada o reenviada, con el token en claro para armar el enlace del correo (nunca se guarda así). */
export type IssuedInvitation = InvitationView & { token: string };

/**
 * Bloquea la fila de la empresa hasta el fin de la transacción. Ordena las
 * operaciones que leen un conteo de la empresa y escriben según él (cupos,
 * Dueños activos): sin el bloqueo, dos a la vez leían el mismo conteo.
 */
export async function lockCompanyRow(tx: Prisma.TransactionClient, companyId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Company" WHERE "id" = ${companyId} FOR UPDATE`;
}

/**
 * Dueños ACTIVOS de la empresa sin contar a `excludeUserId`: los de la empresa
 * hogar (`User.role`) y los que llegan por membresía (`CompanyMembership`, solo
 * si la empresa tiene el acceso multiempresa encendido: sin él no pueden entrar).
 * Llamar dentro de una transacción que ya tomó `lockCompanyRow`.
 */
export async function countOtherActiveOwners(tx: Prisma.TransactionClient, companyId: string, excludeUserId: string): Promise<number> {
  const [homeOwners, features] = await Promise.all([
    tx.user.count({ where: { companyId, role: 'OWNER', isActive: true, id: { not: excludeUserId } } }),
    tx.companyFeatures.findUnique({ where: { companyId } }),
  ]);
  if (!toFeatureFlags(features).hasMultiCompany) return homeOwners;
  const memberOwners = await tx.companyMembership.count({
    where: { companyId, role: 'OWNER', userId: { not: excludeUserId }, user: { isActive: true } },
  });
  return homeOwners + memberOwners;
}

export const LAST_OWNER_ERROR = 'Debe existir al menos un Dueño (OWNER) activo en la empresa';

/** Miembro del equipo con el nombre de su rol personalizado, si tiene uno. */
export type TeamMember = SafeUser & { customRoleName: string | null };

export async function listUsers(companyId: string): Promise<TeamMember[]> {
  const users = await prisma.user.findMany({
    where: { companyId },
    orderBy: { createdAt: 'asc' },
    select: { ...SAFE_USER_SELECT, customRole: { select: { name: true } } },
  });
  return users.map(({ customRole, ...user }) => ({ ...user, customRoleName: customRole?.name ?? null }));
}

export async function listPendingInvitations(companyId: string): Promise<InvitationView[]> {
  return prisma.invitation.findMany({
    where: { companyId, acceptedAt: null },
    orderBy: { createdAt: 'desc' },
    select: INVITATION_VIEW_SELECT,
  });
}

function invitationExpiry(): Date {
  return new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
}

/**
 * Invitación pendiente de un correo en la empresa, sin distinguir mayúsculas
 * (las invitaciones anteriores pueden tenerlas).
 */
export async function findPendingInvitationByEmail(companyId: string, email: string): Promise<{ id: string } | null> {
  return prisma.invitation.findFirst({
    where: { companyId, acceptedAt: null, email: { equals: email.trim(), mode: 'insensitive' } },
    select: { id: true },
  });
}

export async function inviteUser(
  companyId: string,
  data: { email: string; role: Role; customRoleId?: string | null; invitedById?: string | null }
): Promise<IssuedInvitation> {
  const email = normalizeAccountEmail(data.email);
  if (await accountEmailTaken(prisma, email)) throw new Error('Ya existe un usuario con ese correo electrónico');

  if (data.customRoleId) {
    const customRole = await prisma.customRole.findFirst({ where: { id: data.customRoleId, companyId } });
    if (!customRole) throw new Error('Rol personalizado no encontrado');
  }

  const token = newInvitationToken();
  const expiresAt = invitationExpiry();
  const customRoleId = data.customRoleId ?? null;
  const invitedById = data.invitedById ?? null;

  // Una invitación anterior del mismo correo con otras mayúsculas se reutiliza
  // (la unicidad (empresa, correo) de la base sí distingue mayúsculas).
  const previous = await findPendingInvitationByEmail(companyId, email);
  const fields = { email, role: data.role, customRoleId, ...invitationTokenColumns(token), expiresAt, acceptedAt: null, invitedById };
  const saved = previous
    ? await prisma.invitation.update({ where: { id: previous.id, companyId }, data: fields, select: INVITATION_VIEW_SELECT })
    : await prisma.invitation.upsert({
        where: { companyId_email: { companyId, email } },
        update: fields,
        create: { companyId, ...fields },
        select: INVITATION_VIEW_SELECT,
      });
  return { ...saved, token };
}

export async function revokeInvitation(companyId: string, id: string): Promise<void> {
  const invitation = await prisma.invitation.findFirst({ where: { id, companyId } });
  if (!invitation) throw new Error('Invitación no encontrada');
  await prisma.invitation.deleteMany({ where: { id, companyId } });
}

/** Rota el token (el enlace anterior deja de servir) y extiende el plazo. */
export async function resendInvitation(companyId: string, id: string): Promise<IssuedInvitation> {
  const invitation = await prisma.invitation.findFirst({ where: { id, companyId } });
  if (!invitation) throw new Error('Invitación no encontrada');
  if (invitation.acceptedAt) throw new Error('Esta invitación ya fue aceptada');

  const token = newInvitationToken();
  const saved = await prisma.invitation.update({
    where: { id, companyId },
    data: { ...invitationTokenColumns(token), expiresAt: invitationExpiry() },
    select: INVITATION_VIEW_SELECT,
  });
  return { ...saved, token };
}

/**
 * Token en claro de una invitación pendiente de la empresa, para «Copiar
 * enlace». `null` si no se puede recuperar (sin llave de cifrado): entonces hay
 * que reenviarla para obtener un enlace nuevo.
 */
export async function getInvitationToken(companyId: string, id: string): Promise<string | null> {
  const invitation = await prisma.invitation.findFirst({
    where: { id, companyId, acceptedAt: null },
    select: { token: true, tokenEncrypted: true },
  });
  if (!invitation) throw new Error('Invitación no encontrada');
  return decryptInvitationToken(invitation.tokenEncrypted) ?? invitation.token;
}

/** Busca SIEMPRE por la huella del token: el valor en claro nunca se compara contra la base. */
export async function getInvitationByToken(
  token: string
): Promise<(Invitation & { company: { businessName: string } }) | null> {
  if (!token?.trim()) return null;
  return prisma.invitation.findUnique({
    where: { tokenHash: hashInvitationToken(token) },
    include: { company: { select: { businessName: true } } },
  });
}

/**
 * Selección mínima necesaria para que `acceptInvitationAction` emita la
 * sesión (`createSessionToken`/`checkIpAllowlist`) — deliberadamente no es
 * `SafeUser`: esta función nunca cruza al cliente, así que no debe heredar
 * las decisiones de qué mostrarle a la interfaz, y sí necesita
 * `sessionVersion`, que `SafeUser` excluye a propósito.
 */
interface AcceptInvitationResult {
  id: string;
  companyId: string | null;
  role: Role;
  email: string;
  sessionVersion: number;
}

export async function acceptInvitation(
  token: string,
  data: { name: string; password: string; acceptTerms: true }
): Promise<AcceptInvitationResult> {
  const invitation = token?.trim()
    ? await prisma.invitation.findUnique({
        where: { tokenHash: hashInvitationToken(token) },
        include: { company: { select: { status: true, maxUsers: true } } },
      })
    : null;
  if (!invitation) throw new Error('Invitación no válida');
  if (invitation.acceptedAt) throw new Error('Esta invitación ya fue utilizada');
  if (invitation.expiresAt < new Date()) throw new Error('Esta invitación ha expirado');
  if (!isOperationalTenant(invitation.company.status)) {
    throw new Error('La cuenta de esta empresa no se encuentra activa');
  }

  const email = normalizeAccountEmail(invitation.email);
  if (await accountEmailTaken(prisma, email)) throw new Error('Ya existe un usuario con ese correo electrónico');

  const passwordHash = await bcrypt.hash(data.password, 12);

  return prisma.$transaction(async (tx) => {
    // Serializa el consumo de cupos de la empresa: dos aceptaciones a la vez no
    // pueden pasar ambas el conteo con un solo cupo libre.
    await lockCompanyRow(tx, invitation.companyId);
    // El límite se revalida al aceptar, no solo al invitar: entre ambos momentos
    // pueden pasar días y el plan pudo cambiar o llenarse el cupo.
    const activeUsers = await tx.user.count({ where: { companyId: invitation.companyId, isActive: true } });
    if (activeUsers >= invitation.company.maxUsers) {
      throw new Error(
        `La empresa alcanzó el máximo de ${invitation.company.maxUsers} usuarios de su plan. Contacta al administrador`
      );
    }

    // El rol pudo borrarse entre la invitación y su aceptación. La FK con
    // SetNull ya evita el id colgante, pero se revalida igual para no depender
    // de un side effect de la base de datos.
    let customRoleId: string | null = null;
    if (invitation.customRoleId) {
      const customRole = await tx.customRole.findFirst({
        where: { id: invitation.customRoleId, companyId: invitation.companyId },
        select: { id: true },
      });
      customRoleId = customRole?.id ?? null;
    }

    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        name: data.name,
        role: invitation.role,
        companyId: invitation.companyId,
        customRoleId,
        // Prueba de aceptación: qué versión de los términos y cuándo.
        termsAcceptedAt: new Date(),
        termsVersion: TERMS_VERSION,
      },
      select: { id: true, companyId: true, role: true, email: true, sessionVersion: true },
    });
    // Aceptada, el enlace ya no sirve para nada: se borra su token en claro (heredado) y su copia cifrada.
    const accepted = await tx.invitation.updateMany({
      where: { id: invitation.id, companyId: invitation.companyId, acceptedAt: null },
      data: { acceptedAt: new Date(), token: null, tokenEncrypted: null },
    });
    if (accepted.count === 0) throw new Error('Esta invitación ya fue utilizada');
    return user;
  }, LOCKING_TX_OPTIONS);
}

export interface CreateUserDirectResult {
  user: TeamMember;
  /**
   * Contraseña temporal en claro. Solo existe en este valor de retorno: nunca
   * se guarda ni se loguea en ninguna otra parte. El administrador la
   * transcribe y se la entrega a la persona por fuera del sistema (WhatsApp,
   * en persona, teléfono) — el usuario debe cambiarla en su primer ingreso.
   */
  temporaryPassword: string;
}

/**
 * Crea la cuenta de inmediato, sin pasar por el correo de invitación: útil
 * cuando el administrador prefiere entregar la contraseña por otro medio en
 * vez de esperar un round-trip de email. La contraseña SIEMPRE se genera acá,
 * nunca la escribe el administrador: así queda garantizado que cumple la
 * política desde el origen, y el flag `mustChangePassword` obliga a la
 * persona a elegir la suya propia en el primer ingreso.
 */
export async function createUserDirect(
  companyId: string,
  data: { email: string; name: string; role: Role; customRoleId?: string | null; phone?: string | null; identity?: IdentityValue }
): Promise<CreateUserDirectResult> {
  const email = normalizeAccountEmail(data.email);
  if (await accountEmailTaken(prisma, email)) throw new Error('Ya existe un usuario con ese correo electrónico');

  let customRoleName: string | null = null;
  if (data.customRoleId) {
    const customRole = await prisma.customRole.findFirst({ where: { id: data.customRoleId, companyId } });
    if (!customRole) throw new Error('Rol personalizado no encontrado');
    customRoleName = customRole.name;
  }

  const temporaryPassword = generateRandomPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);

  // Cupo y alta en la misma transacción, con la empresa bloqueada: dos altas
  // simultáneas no pueden pasar ambas el conteo con un solo cupo libre.
  const user = await prisma.$transaction(async (tx) => {
    await lockCompanyRow(tx, companyId);
    const company = await tx.company.findUnique({ where: { id: companyId }, select: { maxUsers: true } });
    if (!company) throw new Error('Empresa no encontrada');
    const activeUsers = await tx.user.count({ where: { companyId, isActive: true } });
    if (activeUsers >= company.maxUsers) {
      throw new Error(`Tu plan permite ${company.maxUsers} usuarios y ya están ocupados. Libera un cupo o solicita una ampliación de plan`);
    }
    return tx.user.create({
      data: {
        email,
        passwordHash,
        name: data.name,
        role: data.role,
        companyId,
        customRoleId: data.customRoleId ?? null,
        mustChangePassword: true,
        phone: data.phone ?? null,
        ...(data.identity ?? {}),
      },
      select: SAFE_USER_SELECT,
    });
  }, LOCKING_TX_OPTIONS);
  return { user: { ...user, customRoleName }, temporaryPassword };
}

/**
 * Jerarquía actor→objetivo para gestionar una cuenta (cambiar rol, resetear
 * contraseña, suspender, eliminar): sin esto, el permiso `settings:users`
 * alcanzaba para actuar sobre cualquier cuenta de la empresa, incluido un
 * OWNER. Usa el rol BASE real del actor (`actorRole`, el enum
 * `Role` de la sesión), no su conjunto de permisos efectivo — así un
 * `CustomRole` al que se le haya otorgado `settings:users` no elude la regla,
 * igual criterio que ya usa `inviteUserAction`/`createUserDirectAction` para
 * bloquear la asignación del rol OWNER.
 */
export function assertCanManageTarget(actorRole: Role, target: { role: Role }): void {
  if (target.role === 'OWNER' && actorRole !== 'OWNER') {
    throw new Error('Solo un Dueño (OWNER) puede administrar a otro Dueño');
  }
}

export async function changeUserRole(
  companyId: string,
  actingUserId: string,
  targetUserId: string,
  role: Role,
  actorRole: Role
): Promise<SafeUser> {
  if (actingUserId === targetUserId) throw new Error('No puedes cambiar tu propio rol');
  const target = await prisma.user.findFirst({ where: { id: targetUserId, companyId } });
  if (!target) throw new Error('Usuario no encontrado');
  assertCanManageTarget(actorRole, target);

  // Chequeo y cambio en la misma transacción, con la empresa bloqueada: dos
  // Dueños que se degradaban a la vez dejaban la empresa sin ninguno.
  return prisma.$transaction(async (tx) => {
    await lockCompanyRow(tx, companyId);
    const current = await tx.user.findFirst({ where: { id: targetUserId, companyId }, select: { role: true, isActive: true } });
    if (!current) throw new Error('Usuario no encontrado');
    if (current.role === 'OWNER' && current.isActive && role !== 'OWNER' && (await countOtherActiveOwners(tx, companyId, targetUserId)) === 0) {
      throw new Error(LAST_OWNER_ERROR);
    }
    const result = await tx.user.updateMany({ where: { id: targetUserId, companyId }, data: { role } });
    if (result.count === 0) throw new Error('Usuario no encontrado');
    return tx.user.findFirstOrThrow({ where: { id: targetUserId, companyId }, select: SAFE_USER_SELECT });
  }, LOCKING_TX_OPTIONS);
}

/**
 * Transfiere la propiedad de la empresa: la persona elegida pasa a Dueño y quien transfiere a
 * Administrador, en UNA transacción con la empresa bloqueada (nunca queda sin Dueño ni con un
 * Dueño a medias). Solo para cuentas cuya empresa principal es esta: la propiedad de una
 * empresa a la que se accede por membresía se maneja desde la Supersuite (`acceso.otorgar`).
 */
export async function transferOwnership(companyId: string, actingUserId: string, targetUserId: string): Promise<{ newOwner: SafeUser; previousOwner: SafeUser }> {
  if (actingUserId === targetUserId) throw new Error('Elige a otra persona: ya eres Dueño');
  return prisma.$transaction(async (tx) => {
    await lockCompanyRow(tx, companyId);
    const actor = await tx.user.findFirst({ where: { id: actingUserId, companyId }, select: { role: true, isActive: true } });
    if (!actor || actor.role !== 'OWNER' || !actor.isActive) {
      throw new Error('Solo un Dueño de esta empresa (en su empresa principal) puede transferir la propiedad');
    }
    const target = await tx.user.findFirst({ where: { id: targetUserId, companyId }, select: { role: true, isActive: true } });
    if (!target) throw new Error('Usuario no encontrado');
    if (!target.isActive) throw new Error('La persona está suspendida: reactívala antes de transferirle la propiedad');
    // Dueño nuevo sin rol personalizado: OWNER nunca se limita, y así no arrastra una lista vieja.
    await tx.user.updateMany({ where: { id: targetUserId, companyId }, data: { role: 'OWNER', customRoleId: null } });
    await tx.user.updateMany({ where: { id: actingUserId, companyId }, data: { role: 'ADMIN', customRoleId: null } });
    const [newOwner, previousOwner] = await Promise.all([
      tx.user.findFirstOrThrow({ where: { id: targetUserId, companyId }, select: SAFE_USER_SELECT }),
      tx.user.findFirstOrThrow({ where: { id: actingUserId, companyId }, select: SAFE_USER_SELECT }),
    ]);
    return { newOwner, previousOwner };
  }, LOCKING_TX_OPTIONS);
}

export async function toggleUserStatus(
  companyId: string,
  actingUserId: string,
  targetUserId: string,
  actorRole: Role
): Promise<SafeUser> {
  if (actingUserId === targetUserId) throw new Error('No puedes suspender tu propia cuenta');
  const target = await prisma.user.findFirst({ where: { id: targetUserId, companyId } });
  if (!target) throw new Error('Usuario no encontrado');
  assertCanManageTarget(actorRole, target);

  return prisma.$transaction(async (tx) => {
    await lockCompanyRow(tx, companyId);
    const current = await tx.user.findFirst({ where: { id: targetUserId, companyId }, select: { role: true, isActive: true } });
    if (!current) throw new Error('Usuario no encontrado');
    if (current.isActive && current.role === 'OWNER' && (await countOtherActiveOwners(tx, companyId, targetUserId)) === 0) {
      throw new Error(LAST_OWNER_ERROR);
    }
    const result = await tx.user.updateMany({
      where: { id: targetUserId, companyId },
      data: { isActive: !current.isActive },
    });
    if (result.count === 0) throw new Error('Usuario no encontrado');
    return tx.user.findFirstOrThrow({ where: { id: targetUserId, companyId }, select: SAFE_USER_SELECT });
  }, LOCKING_TX_OPTIONS);
}

/**
 * Elimina la cuenta por completo (no una suspensión): la fila de `User`
 * desaparece de la base de datos y el correo queda libre para volver a
 * invitarlo o crearlo desde cero.
 *
 * Nunca se bloquea por historial: los turnos de caja, períodos contables
 * cerrados y asientos que esa persona haya generado NO se tocan ni se
 * eliminan — sobreviven con el vínculo al usuario en `null` (montos y
 * cuadres intactos, solo se pierde de quién fue). Es la única forma de que
 * "eliminar" sea eliminar de verdad sin arriesgar la contabilidad.
 */
export async function deleteUser(
  companyId: string,
  actingUserId: string,
  targetUserId: string,
  actorRole: Role
): Promise<void> {
  if (actingUserId === targetUserId) throw new Error('No puedes eliminar tu propia cuenta');
  const target = await prisma.user.findFirst({ where: { id: targetUserId, companyId } });
  if (!target) throw new Error('Usuario no encontrado');
  assertCanManageTarget(actorRole, target);

  // `managerId` usa `onDelete: Restrict` (relación estructural del organigrama,
  // igual que `Account.parentId`): sin este pre-check, Postgres devolvería un
  // error crudo de FK en vez de un mensaje accionable.
  const reportsCount = await prisma.user.count({ where: { companyId, managerId: targetUserId } });
  if (reportsCount > 0) {
    throw new Error(
      `No puedes eliminar a este usuario: tiene ${reportsCount} colaborador(es) reportándole. Reasígnalos primero desde Organigrama.`
    );
  }

  try {
    await prisma.$transaction(async (tx) => {
      await lockCompanyRow(tx, companyId);
      // Solo cuentan los Dueños ACTIVOS: antes uno suspendido bastaba para dejar
      // borrar al único que podía entrar.
      if (target.role === 'OWNER' && (await countOtherActiveOwners(tx, companyId, targetUserId)) === 0) {
        throw new Error(LAST_OWNER_ERROR);
      }
      const result = await tx.user.deleteMany({ where: { id: targetUserId, companyId } });
      if (result.count === 0) throw new Error('Usuario no encontrado');
    }, LOCKING_TX_OPTIONS);
  } catch (error) {
    // Historial que no se puede desligar (mensajes enviados, conversaciones
    // creadas): la base se niega a borrar la cuenta. La salida es suspenderla.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new Error('No se puede eliminar a esta persona porque tiene historial que debe conservarse (por ejemplo, mensajes enviados). Suspende su cuenta para quitarle el acceso');
    }
    throw error;
  }
}

export async function updateOwnPhone(companyId: string, userId: string, phone: string | null): Promise<SafeUser> {
  const result = await prisma.user.updateMany({ where: { id: userId, companyId }, data: { phone } });
  if (result.count === 0) throw new Error('Usuario no encontrado');
  return prisma.user.findFirstOrThrow({ where: { id: userId, companyId }, select: SAFE_USER_SELECT });
}

/** Ficha de identidad (país de residencia y documento) del propio usuario. */
export async function updateOwnIdentity(companyId: string, userId: string, identity: IdentityValue): Promise<SafeUser> {
  const result = await prisma.user.updateMany({ where: { id: userId, companyId }, data: identity });
  if (result.count === 0) throw new Error('Usuario no encontrado');
  return prisma.user.findFirstOrThrow({ where: { id: userId, companyId }, select: SAFE_USER_SELECT });
}

export async function updateOwnJobPosition(
  companyId: string,
  userId: string,
  jobPositionId: string | null
): Promise<SafeUser> {
  const result = await prisma.user.updateMany({ where: { id: userId, companyId }, data: { jobPositionId } });
  if (result.count === 0) throw new Error('Usuario no encontrado');
  return prisma.user.findFirstOrThrow({ where: { id: userId, companyId }, select: SAFE_USER_SELECT });
}

export interface UserActivitySummary {
  lastLoginAt: Date | null;
  lastSeenAt: Date | null;
  activeSessionCount: number;
  recentActions: Array<{ id: string; action: AuditAction; entity: string; entityId: string; createdAt: Date }>;
}

/**
 * Resumen de "cómo trabaja con la plataforma" a partir de datos que ya
 * existían (sesiones y auditoría) — no hay un sistema de tracking nuevo que
 * mantener. `lastLoginAt` toma el `createdAt` de sesión más reciente (se crea
 * una fila nueva en cada login, revocada o no); `lastSeenAt`/el conteo de
 * activas solo miran sesiones vigentes.
 */
export async function getUserActivity(companyId: string, userId: string): Promise<UserActivitySummary> {
  const [lastSession, activeSessions, recentActions] = await Promise.all([
    prisma.userSession.findFirst({
      where: { companyId, userId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
    prisma.userSession.findMany({
      where: { companyId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { lastSeenAt: true },
    }),
    prisma.auditLog.findMany({
      where: { companyId, userId },
      orderBy: { createdAt: 'desc' },
      take: 15,
      select: { id: true, action: true, entity: true, entityId: true, createdAt: true },
    }),
  ]);

  const lastSeenAt = activeSessions.reduce<Date | null>(
    (latest, s) => (!latest || s.lastSeenAt > latest ? s.lastSeenAt : latest),
    null
  );

  return {
    lastLoginAt: lastSession?.createdAt ?? null,
    lastSeenAt,
    activeSessionCount: activeSessions.length,
    recentActions,
  };
}

/**
 * Genera una contraseña temporal nueva y la reemplaza — nunca se guarda ni se
 * puede recuperar la original en claro (solo existió en el momento de
 * crearla). Es la vía correcta para "recuperar" un acceso perdido: una
 * credencial nueva y válida, no la vieja expuesta indefinidamente.
 */
export async function resetUserTemporaryPassword(
  companyId: string,
  actingUserId: string,
  targetUserId: string,
  actorRole: Role,
  options?: {
    /**
     * Cuando el admin se resetea la contraseña a sí mismo, invalidar la
     * sesión ya mismo (mustChangePassword/sessionVersion) la mataría a mitad
     * del refresh automático que Next.js dispara tras cualquier Server
     * Action — el diálogo con la clave nueva se cierra solo, antes de que
     * alcance a copiarla. Con esto en `true` solo se guarda el hash nuevo; la
     * invalidación real queda para `finalizeOwnPasswordReset`, recién cuando
     * ya confirmó haberla copiado.
     */
    deferInvalidation?: boolean;
  }
): Promise<CreateUserDirectResult> {
  const target = await prisma.user.findFirst({
    where: { id: targetUserId, companyId },
    include: { customRole: { select: { name: true } } },
  });
  if (!target) throw new Error('Usuario no encontrado');
  // El auto-reseteo (actingUserId === targetUserId) es el único caso legítimo
  // en que un OWNER es su propio objetivo — no pasa por la
  // jerarquía porque no hay elevación de privilegio posible sobre uno mismo.
  if (actingUserId !== targetUserId) {
    assertCanManageTarget(actorRole, target);
  }

  const temporaryPassword = generateRandomPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  const result = await prisma.user.updateMany({
    where: { id: targetUserId, companyId },
    data: options?.deferInvalidation
      ? { passwordHash }
      : { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } },
  });
  if (result.count === 0) throw new Error('Usuario no encontrado');

  const updated = await prisma.user.findFirstOrThrow({ where: { id: targetUserId, companyId }, select: SAFE_USER_SELECT });
  return { user: { ...updated, customRoleName: target.customRole?.name ?? null }, temporaryPassword };
}

/**
 * Segunda fase de un auto-reseteo iniciado con `deferInvalidation: true`:
 * recién acá se invalida la sesión activa del propio admin (sessionVersion) y
 * se exige elegir contraseña nueva al reingresar (mustChangePassword) — se
 * dispara cuando ya confirmó, en el diálogo, haber copiado la clave.
 */
export async function finalizeOwnPasswordReset(companyId: string, userId: string): Promise<void> {
  const result = await prisma.user.updateMany({
    where: { id: userId, companyId },
    data: { mustChangePassword: true, sessionVersion: { increment: 1 } },
  });
  if (result.count === 0) throw new Error('Usuario no encontrado');
}
