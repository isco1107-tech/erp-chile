import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import type { Role, TenantStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { verifySessionToken, type SessionPayload } from './session';
import type { Permission } from './permissions';
import {
  DEFAULT_FEATURES,
  moduleEnabled,
  moduleForPermission,
  toFeatureFlags,
  withCountryRules,
  type CompanyFeatureFlags,
  type FeatureKey,
} from './modules';
import { resolvePermissions } from './effective-permissions';
import { getSessionState, touchSession } from './sessions';
import { isOperationalTenant } from '@/lib/auth/tenant-status';
import { checkIpAllowlist } from './ip-allowlist-guard';
import { isChileCountry } from '@/lib/country';
import { resolveLocale, type Locale } from '@/lib/i18n/locales';
import { DEFAULT_TIME_ZONE, isTimeZone } from '@/lib/i18n/timezones';
import { getClientIp } from '@/lib/security/cloudflare';

export { resolvePermissions };

export interface AuthSession {
  id: string;
  role: Role;
  email: string;
  name: string;
  companyId: string;
}

/** Sesión más el estado vivo del tenant: plan contratado y permisos efectivos. */
export interface AuthContext extends AuthSession {
  companyName: string;
  companyLogoUrl: string | null;
  companyBackgroundUrl: string | null;
  companyBrandPalette: string[];
  companyStatus: TenantStatus;
  planName: string;
  maxUsers: number;
  maxWarehouses: number;
  features: CompanyFeatureFlags;
  /** País de la empresa (ISO 3166). `CL` activa lo tributario chileno; el resto trabaja sin SII/F29. */
  countryCode: string;
  /** `true` solo para empresas de Chile (SII, DTE, F29, RCV, honorarios, remuneraciones). */
  isChile: boolean;
  /** Moneda base: en su unidad menor se guarda TODO monto de la empresa. */
  baseCurrency: string;
  /** Impuesto a las ventas del país (nombre y tasa en basis points). */
  taxName: string;
  taxRateBps: number;
  /** Idioma del panel para esta persona: el suyo (Mi Perfil) o, si no eligió, el de la empresa. */
  locale: Locale;
  /** Zona horaria IANA de la empresa, para mostrar fechas y horas. */
  timeZone: string;
  /** Permisos ya cruzados con los módulos que la empresa tiene contratados. */
  permissions: Permission[];
  customRoleId: string | null;
  customRoleName: string | null;
  /** Fuerza el flujo de "nueva contraseña" antes de dejar pasar a cualquier ruta del dashboard. */
  mustChangePassword: boolean;
}

export class AuthError extends Error {
  status: 401 | 403;

  constructor(message: string, status: 401 | 403) {
    super(message);
    this.status = status;
  }
}

/**
 * Otro inicio de sesión de la MISMA persona tomó el lugar de esta sesión (cada
 * persona solo puede tener un dispositivo activo). Se distingue para que la
 * pantalla de acceso diga el motivo en vez de un cierre de sesión mudo.
 */
export class SessionDisplacedError extends AuthError {
  constructor() {
    super('Tu sesión se cerró porque iniciaste sesión en otro dispositivo. Cada usuario solo puede tener un dispositivo activo', 401);
  }
}

/** La IP del request no está en la lista permitida de la empresa (SEG-07). Se
 * distingue para que el dashboard explique el motivo en vez de mandar a un
 * `/login` mudo. */
export class IpNotAllowedError extends AuthError {
  constructor(message: string) {
    super(message, 403);
  }
}

/**
 * La empresa existe pero no puede operar (suspendida o cancelada). Se distingue
 * de `AuthError` porque la respuesta correcta no es /login ni un 403 genérico,
 * sino la pantalla /suspended que explica qué pasó.
 */
export class TenantInactiveError extends Error {
  status: TenantStatus;

  constructor(status: TenantStatus) {
    super('La cuenta de tu empresa no se encuentra activa');
    this.status = status;
  }
}

/** El plan de la empresa no incluye el módulo solicitado. */
export class ModuleNotEnabledError extends Error {
  moduleKey: FeatureKey;

  constructor(moduleKey: FeatureKey) {
    super('Módulo no incluido en el plan actual');
    this.moduleKey = moduleKey;
  }
}


async function readSessionPayload(): Promise<SessionPayload> {
  const cookieStore = await cookies();
  const token = cookieStore.get('session')?.value;
  if (!token) throw new AuthError('No autenticado', 401);

  let payload: SessionPayload;
  try {
    payload = await verifySessionToken(token);
  } catch {
    throw new AuthError('Sesión inválida o expirada', 401);
  }

  // El JWT por sí solo no se puede cerrar (es sin estado): el corte real pasa
  // por la fila de esta sesión. Falla CERRADO — sin fila viva no se entra — y
  // es lo que hace cumplir "un solo dispositivo activo por usuario".
  const userId = payload.userId ?? payload.id;
  if (!userId) throw new AuthError('Sesión inválida o expirada', 401);
  const state = await getSessionState(token, userId);
  if (state === 'displaced') throw new SessionDisplacedError();
  if (state === 'revoked') throw new AuthError('Esta sesión fue cerrada desde otro dispositivo', 401);
  if (state !== 'active') throw new AuthError('Sesión inválida o expirada', 401);
  void touchSession(token);

  return payload;
}

/**
 * Carga el contexto completo desde la base de datos. Va envuelto en `cache()`
 * para resolverse una sola vez por request: el layout, la página y cada Server
 * Action de un mismo render comparten la lectura.
 *
 * `activeCompanyId` (módulo `hasMultiCompany`) permite que el contexto
 * resuelto sea el de una `CompanyMembership` en vez de la empresa hogar
 * (`user.companyId`) — pero SIEMPRE revalidado acá, nunca confiando en el rol
 * que venga en el JWT. Si la membresía no existe, o la empresa destino no
 * tiene `hasMultiCompany` activo, cae de vuelta a la empresa hogar en
 * silencio en vez de romper la sesión completa (un flag que la Supersuite
 * apaga después no debe dejar al usuario sin poder ni siquiera entrar).
 *
 * `clientIp` (SEG-07): la política de IP se revalida contra la empresa
 * EFECTIVA en cada lectura, no solo al emitir el JWT — una sesión iniciada
 * desde una red permitida no debe seguir operando desde cualquier otra, ni
 * una membresía activar una empresa con lista más estricta sin pasar por
 * ella. La lista viaja en el mismo `select` de la empresa ya cargada, así
 * que no agrega una consulta extra dentro de esta función memoizada.
 */
const loadContext = cache(async (userId: string, activeCompanyId: string | undefined, clientIp: string | null): Promise<AuthContext> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      company: { include: { features: true, settings: { select: { ipAllowlistEnabled: true, ipAllowlist: true, countryCode: true, baseCurrency: true, taxName: true, taxRateBps: true, locale: true, timeZone: true } } } },
      customRole: { select: { id: true, name: true, permissions: true } },
    },
  });

  if (!user) throw new AuthError('Sesión inválida o expirada', 401);
  if (!user.isActive) throw new AuthError('Tu cuenta fue suspendida por el administrador', 401);
  if (!user.companyId || !user.company) throw new AuthError('Sesión sin empresa asociada', 401);

  let effectiveCompanyId = user.companyId;
  let effectiveCompany = user.company;
  let effectiveRole = user.role;
  let effectiveCustomRoleId = user.customRole?.id ?? null;
  let effectiveCustomRoleName = user.customRole?.name ?? null;
  let effectiveCustomRolePermissions = user.customRole?.permissions ?? null;

  if (activeCompanyId && activeCompanyId !== user.companyId) {
    const membership = await prisma.companyMembership.findUnique({
      where: { userId_companyId: { userId, companyId: activeCompanyId } },
      include: {
        company: { include: { features: true, settings: { select: { ipAllowlistEnabled: true, ipAllowlist: true, countryCode: true, baseCurrency: true, taxName: true, taxRateBps: true, locale: true, timeZone: true } } } },
        customRole: { select: { id: true, name: true, permissions: true } },
      },
    });
    if (membership && toFeatureFlags(membership.company.features).hasMultiCompany) {
      effectiveCompanyId = membership.companyId;
      effectiveCompany = membership.company;
      effectiveRole = membership.role;
      effectiveCustomRoleId = membership.customRole?.id ?? null;
      effectiveCustomRoleName = membership.customRole?.name ?? null;
      effectiveCustomRolePermissions = membership.customRole?.permissions ?? null;
    } else {
      // Falla CERRADO: antes volvía en silencio a la empresa hogar con el mismo
      // token, y una acción enviada desde una pestaña de la empresa B (membresía
      // revocada o acceso multiempresa apagado) se ejecutaba en la empresa A.
      throw new AuthError('Ya no tienes acceso a la empresa en la que estabas trabajando. Vuelve a iniciar sesión', 401);
    }
  }

  if (!isOperationalTenant(effectiveCompany.status)) {
    throw new TenantInactiveError(effectiveCompany.status);
  }

  const ipError = await checkIpAllowlist(effectiveCompanyId, clientIp, effectiveCompany.settings);
  if (ipError) throw new IpNotAllowedError(ipError);

  const countryCode = effectiveCompany.settings?.countryCode ?? 'CL';
  const isChile = isChileCountry(countryCode);
  // Fuera de Chile no existen los módulos tributarios y laborales chilenos:
  // se apagan en el contexto, así menú, páginas y acciones los ven apagados.
  const features = withCountryRules(toFeatureFlags(effectiveCompany.features), isChile);

  return {
    id: user.id,
    role: effectiveRole,
    email: user.email,
    name: user.name,
    companyId: effectiveCompanyId,
    companyName: effectiveCompany.businessName,
    companyLogoUrl: effectiveCompany.logoUrl,
    companyBackgroundUrl: effectiveCompany.backgroundUrl,
    companyBrandPalette: effectiveCompany.brandPalette,
    companyStatus: effectiveCompany.status,
    planName: effectiveCompany.planName,
    maxUsers: effectiveCompany.maxUsers,
    maxWarehouses: effectiveCompany.maxWarehouses,
    features,
    countryCode,
    isChile,
    baseCurrency: effectiveCompany.settings?.baseCurrency ?? 'CLP',
    taxName: effectiveCompany.settings?.taxName ?? 'IVA',
    taxRateBps: effectiveCompany.settings?.taxRateBps ?? 1900,
    locale: resolveLocale(user.locale, effectiveCompany.settings?.locale),
    timeZone: isTimeZone(effectiveCompany.settings?.timeZone) ? effectiveCompany.settings.timeZone : DEFAULT_TIME_ZONE,
    permissions: resolvePermissions({
      role: effectiveRole,
      customRolePermissions: effectiveCustomRolePermissions,
      features,
    }),
    customRoleId: effectiveCustomRoleId,
    customRoleName: effectiveCustomRoleName,
    mustChangePassword: user.mustChangePassword,
  };
});

/**
 * Contexto completo del usuario en sesión.
 *
 * A diferencia de la versión anterior de `requireAuth`, esto sí consulta la base
 * de datos en vez de confiar solo en el JWT. Es el precio de que suspender una
 * empresa o un usuario corte el acceso de inmediato: un token firmado hace 7
 * horas seguiría siendo criptográficamente válido.
 */
export async function getAuthContext(): Promise<AuthContext> {
  const payload = await readSessionPayload();
  const userId = payload.userId ?? payload.id;
  if (!userId) throw new AuthError('Sesión inválida o expirada', 401);
  const headerList = await headers();
  const clientIp = getClientIp(headerList);
  const context = await loadContext(userId, payload.activeCompanyId, clientIp);
  const current = await prisma.user.findUnique({ where: { id: userId }, select: { sessionVersion: true } });
  if (!current || (payload.sessionVersion ?? 0) !== current.sessionVersion) {
    throw new AuthError('Sesión revocada, vuelve a iniciar sesión', 401);
  }
  return context;
}

export async function requireAuth(allowedRoles?: Role[]): Promise<AuthSession> {
  const context = await getAuthContext();
  assertPasswordChangeNotPending(context);
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(context.role)) {
    throw new AuthError('No autorizado para esta acción', 403);
  }
  return context;
}

/**
 * `mustChangePassword` solo se aplicaba redirigiendo la navegación del
 * dashboard (SEG-08) — una API o Server Action invocada directamente, sin
 * pasar por ese layout, se ejecutaba igual con permisos normales mientras la
 * contraseña temporal seguía vigente. `getAuthContext()` en sí no lo exige:
 * la página `/change-password` y `completeForcedPasswordChangeAction` lo
 * llaman directamente y necesitan poder leer el flag para decidir qué hacer,
 * no que les lance una excepción.
 */
export function assertPasswordChangeNotPending(context: Pick<AuthContext, 'mustChangePassword'>): void {
  if (context.mustChangePassword) {
    throw new AuthError('Debes cambiar tu contraseña antes de continuar', 403);
  }
}

export function can(context: Pick<AuthContext, 'permissions'>, permission: Permission): boolean {
  return context.permissions.includes(permission);
}

/**
 * Guard por permiso. Prefiere esto sobre `requireAuth(roles)`: una lista de
 * roles ignora los roles personalizados que cree el cliente, mientras que el
 * permiso los cubre a todos.
 */
export async function requireAuthWithPermission(permission: Permission): Promise<AuthContext> {
  const context = await getAuthContext();
  assertPasswordChangeNotPending(context);
  if (!can(context, permission)) {
    const moduleKey = moduleForPermission(permission);
    if (moduleKey && !context.features[moduleKey]) throw new ModuleNotEnabledError(moduleKey);
    throw new AuthError('No autorizado para esta acción', 403);
  }
  return context;
}

/**
 * Para una funcionalidad con interruptor propio dentro de otro módulo
 * (`requires`): el permiso del padre no basta, también tiene que estar
 * encendido su interruptor (y el del padre).
 */
export function assertModuleEnabled(context: Pick<AuthContext, 'features'>, key: FeatureKey): void {
  if (!moduleEnabled(context.features, key)) throw new ModuleNotEnabledError(key);
}

/** Lo tributario chileno (SII, DTE, CAF, RCV, F29) solo existe para empresas de Chile. */
export function assertChile(context: Pick<AuthContext, 'isChile'>): void {
  if (!context.isChile) throw new AuthError('Esta función solo está disponible para empresas de Chile', 403);
}

/** Por qué una página no se puede mostrar a este usuario. */
export type PageAccessDenial = 'module' | 'permission';

/**
 * Para páginas (Server Components): lo mismo que `requireAuthWithPermission`,
 * pero un módulo fuera del plan o un permiso faltante vuelven como dato en vez
 * de lanzar, para mostrar `PageAccessNotice`. Lanzados, caían en el error
 * genérico del panel ("Algo salió mal") y se reportaban a observabilidad como
 * fallas inesperadas. Sesión inválida o empresa suspendida sí se lanzan: esas
 * las resuelve el layout con su redirección.
 */
export async function checkPageAccess(
  permission: Permission,
): Promise<{ context: AuthContext; denied: null } | { context: null; denied: PageAccessDenial }> {
  try {
    return { context: await requireAuthWithPermission(permission), denied: null };
  } catch (error) {
    if (error instanceof ModuleNotEnabledError) return { context: null, denied: 'module' };
    // IP fuera de la lista permitida: el layout la redirige al login.
    if (error instanceof IpNotAllowedError) throw error;
    if (error instanceof AuthError && error.status === 403) return { context: null, denied: 'permission' };
    throw error;
  }
}

/**
 * Comprueba que la empresa esté operativa y tenga el módulo contratado.
 * Devuelve sus flags para no obligar al llamador a consultarlos de nuevo.
 */
export async function requireModule(companyId: string, moduleKey: FeatureKey): Promise<CompanyFeatureFlags> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: { features: true },
  });
  if (!company) throw new AuthError('Sesión sin empresa asociada', 401);
  if (!isOperationalTenant(company.status)) throw new TenantInactiveError(company.status);

  const features = toFeatureFlags(company.features);
  if (!features[moduleKey]) throw new ModuleNotEnabledError(moduleKey);
  return features;
}

/** Comprueba un permiso para un usuario arbitrario, resolviendo su rol efectivo. */
export async function requirePermission(userId: string, requiredPermission: Permission): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      company: { include: { features: true } },
      customRole: { select: { permissions: true } },
    },
  });
  if (!user || !user.isActive || !user.company) return false;
  if (!isOperationalTenant(user.company.status)) return false;

  const permissions = resolvePermissions({
    role: user.role,
    customRolePermissions: user.customRole?.permissions ?? null,
    features: toFeatureFlags(user.company.features),
  });
  return permissions.includes(requiredPermission);
}

/**
 * Traduce los errores de autorización a un mensaje para el usuario, o `null` si
 * el error no es de autorización. Pensado para el `toErrorMessage` de cada
 * módulo: sin esto, un módulo revocado se reportaba como
 * "Ocurrió un error inesperado" y el cliente no sabía que era su plan.
 */
export function authErrorMessage(error: unknown): string | null {
  if (error instanceof AuthError) return error.message;
  if (error instanceof TenantInactiveError) return error.message;
  if (error instanceof ModuleNotEnabledError) {
    return 'Módulo no incluido en tu plan actual. Contacta al administrador para habilitarlo';
  }
  return null;
}

/** Flags de una empresa sin exigir que esté operativa. */
export async function getCompanyFeatures(companyId: string): Promise<CompanyFeatureFlags> {
  const features = await prisma.companyFeatures.findUnique({ where: { companyId } });
  return features ? toFeatureFlags(features) : { ...DEFAULT_FEATURES };
}
