import React from 'react';
import Link from 'next/link';
import { ArrowUpRight, LayoutGrid } from 'lucide-react';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { verifySessionToken } from '@/lib/auth/session';
import SessionExpiryNotice from '@/components/shared/SessionExpiryNotice';
import {
  getAuthContext,
  can,
  AuthError,
  IpNotAllowedError,
  SessionDisplacedError,
  TenantInactiveError,
  type AuthContext,
} from '@/lib/auth/guards';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { deriveThemeFromPalette } from '@/lib/branding/theme-from-color';
import { applyDisabledNavItems, buildAvailableWorkspaceNav } from '@/lib/navigation/workspace-nav';
import { getDisabledNavItems } from '@/modules/workspace/services/workspace.service';
import { DisabledSectionGate, type GateSection } from '@/components/shared/DisabledSectionGate';
import LogoutButton from '@/components/LogoutButton';
import CommandMenu from '@/components/shared/CommandMenu';
import NotificationBell from '@/components/shared/NotificationBell';
import MessagingBell from '@/components/shared/MessagingBell';
import HeaderAssistantButtons from '@/components/shared/HeaderAssistantButtons';
import { MobileNavProvider, MobileNavToggle, MobileNavContent, MobileNavDrawer } from '@/components/shared/MobileNav';
import { SidebarNav } from '@/components/shared/SidebarNav';
import { CompanySwitcher } from '@/components/shared/CompanySwitcher';
import { ConfirmProvider } from '@/components/ui/confirm-provider';
import OnboardingWizard from '@/components/onboarding/OnboardingWizard';
import PresenceHeartbeat from '@/components/shared/PresenceHeartbeat';
import ManualAssistantWidget from '@/components/shared/ManualAssistantWidget';
import ModuleTutorial from '@/components/tutorial/ModuleTutorial';
import HowToUseButton from '@/components/tutorial/HowToUseButton';
import { getOnboardingStatus } from '@/lib/services/onboarding.service';
import { getVisibleManualSections } from '@/modules/manual/content';
import { toManualHints } from '@/modules/manual/hints';
import { prisma } from '@/lib/prisma';
import { APPS } from '@/lib/apps/registry';
import { AppWindowMarker } from '@/components/apps/InstallApplication';
import DisplayCurrencyScope from '@/components/currency/DisplayCurrencyScope';
import { I18nProvider } from '@/components/i18n/I18nProvider';
import { intlLocaleTag } from '@/lib/i18n/locales';
import { createTranslator, getMessages } from '@/lib/i18n/translate';
import { translateNav } from '@/lib/i18n/nav';

export const metadata = {
  title: { default: 'Panel', template: '%s · Aether ERP' },
  appleWebApp: { capable: true, title: APPS.erp.shortName, statusBarStyle: 'default' as const },
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : name.slice(0, 1);
  return letters.toUpperCase();
}

/**
 * El sidebar se arma desde el contexto vivo del tenant, no desde el JWT: los
 * módulos que la Supersuite habilita o revoca deben reflejarse en el siguiente
 * request, sin esperar a que la sesión de 8 horas expire.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let context: AuthContext;
  try {
    context = await getAuthContext();
  } catch (error) {
    if (error instanceof TenantInactiveError) redirect('/suspended');
    // Debe ir antes del `AuthError` genérico (`IpNotAllowedError` es
    // subclase suya): sin distinguirlo, el usuario veía un cierre de sesión
    // silencioso en `/login` en vez de saber que su IP está bloqueada.
    if (error instanceof IpNotAllowedError) redirect('/login?reason=ip');
    if (error instanceof SessionDisplacedError) redirect('/login?reason=displaced');
    if (error instanceof AuthError) redirect('/login');
    throw error;
  }

  // Contraseña temporal pendiente de cambio: ninguna pantalla del dashboard es
  // alcanzable hasta resolverlo. Vive fuera de este grupo de rutas (como
  // /suspended) para que la redirección no entre en loop contra este layout.
  if (context.mustChangePassword) redirect('/change-password');

  const allow = (permission: Parameters<typeof can>[1]) => can(context, permission);
  const { features } = context;

  // Vencimiento de ESTA sesión (claim `exp` del JWT ya validado por
  // `getAuthContext`), para avisar antes de que se corte.
  let sessionExpiresAt: number | null = null;
  try {
    const token = (await cookies()).get('session')?.value;
    const exp = token ? (await verifySessionToken(token)).exp : undefined;
    sessionExpiresAt = exp ? exp * 1000 : null;
  } catch {
    sessionExpiresAt = null;
  }

  // Registro único compartido con la paleta de comandos (⌘K): mismos módulos,
  // mismas condiciones de acceso. Ver `src/lib/navigation/workspace-nav.ts`.
  // Se arma primero el menú completo (para la puerta de secciones apagadas) y
  // después se le restan los ítems que la empresa desactivó.
  const disabledNavItems = await getDisabledNavItems(context.companyId);
  // Idioma de la persona: el menú se traduce por `id` (el registro sigue en español).
  const messages = getMessages(context.locale);
  const t = createTranslator(messages);
  const intlTag = intlLocaleTag(context.locale, context.countryCode);
  const availableGroups = translateNav(
    buildAvailableWorkspaceNav({
      permissions: context.permissions,
      features,
      isChile: context.isChile,
    }),
    messages
  );
  const groups = applyDisabledNavItems(availableGroups, disabledNavItems);
  const visibleLinks = groups.flatMap((group) => group.links);
  const appDirectory = visibleLinks.find((link) => link.id === 'apps');
  const sidebarGroups = groups
    .map((group) => ({ ...group, links: group.links.filter((link) => link.id !== 'apps') }))
    .filter((group) => group.links.length > 0);
  const visibleIds = new Set(visibleLinks.map((link) => link.id));
  const gateSections: GateSection[] = availableGroups.flatMap((group) =>
    group.links.map((link) => ({ id: link.id, href: link.href, label: link.label, exact: link.exact, disabled: !visibleIds.has(link.id) }))
  );

  // Onboarding: solo se calcula para el Dueño — es quien puede resolver todos
  // los pasos (bodega, POS, invitar), y mostrárselo a un colaborador sin esos
  // permisos solo generaría botones que fallan.
  let onboardingEligible = false;
  let defaultWarehouseId: string | null = null;
  if (context.role === 'OWNER') {
    const [status, defaultWarehouse] = await Promise.all([
      getOnboardingStatus(context.companyId),
      prisma.warehouse.findFirst({ where: { companyId: context.companyId }, orderBy: { createdAt: 'asc' }, select: { id: true } }),
    ]);
    onboardingEligible = status.eligible;
    defaultWarehouseId = defaultWarehouse?.id ?? null;
  }

  // Índice liviano del manual de ESTE usuario (módulos + permisos) para que el
  // tutorial y el asistente enlacen la sección del manual de cada pantalla.
  const manualHints = toManualHints(getVisibleManualSections(features, context.permissions));

  const displayName = context.name;
  const roleLabel = context.customRoleName ?? ROLE_LABELS[context.role];
  // Solo se consulta acá (no se agrega a `AuthContext`/JWT) para no tocar el
  // contrato de sesión por un dato puramente cosmético del header.
  const currentUser = await prisma.user.findUnique({ where: { id: context.id }, select: { photoUrl: true } });

  // Tema de marca: si el logo tiene una paleta útil (`brandPalette`, hasta 3
  // colores extraídos en el navegador al subirlo), se sobreescriben acá las
  // variables CSS de `.theme-saas-light` con `style` inline — gana por
  // cascada sobre la clase, resuelto en el server component antes de enviar
  // HTML (sin flash del tema por defecto). `[]` (logo en blanco y negro, o
  // sin logo) deja el tema de Aether intacto.
  const brandTheme = deriveThemeFromPalette(context.companyBrandPalette);
  const brandThemeStyle = brandTheme
    ? (Object.fromEntries(Object.entries(brandTheme).map(([key, value]) => [`--${key}`, value])) as React.CSSProperties)
    : undefined;

  const avatar = (size: string) => (
    <span className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-[11px] font-semibold text-accent-foreground`}>
      {currentUser?.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={currentUser.photoUrl} alt="" className="size-full object-cover" />
      ) : (
        initials(displayName)
      )}
    </span>
  );

  return (
    <div lang={context.locale} className="theme-saas-light min-h-dvh bg-background text-foreground" style={brandThemeStyle}>
      <AppWindowMarker app="erp" />
      <I18nProvider locale={context.locale} timeZone={context.timeZone} intlTag={intlTag} messages={messages}>
      <ConfirmProvider>
       <DisplayCurrencyScope companyId={context.companyId} features={features} baseCurrency={context.baseCurrency} taxName={context.taxName} taxRateBps={context.taxRateBps}>
        <MobileNavProvider>
          <MobileNavDrawer>
            {/* Sidebar: única superficie oscura del tema claro, a propósito (acento de marca). */}
            <aside aria-label={t('shell.mainNavigation')} className="flex h-full w-full flex-col overflow-hidden border-r border-sidebar-border bg-sidebar">
              <div className="shrink-0 px-4 pt-5 pb-4">
                <div className="flex items-center gap-2.5 pr-10 xl:pr-0">
                  {context.companyLogoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={context.companyLogoUrl}
                      alt=""
                      className="size-9 shrink-0 rounded-[10px] bg-white/[0.06] object-contain p-1"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src="/branding/logo-on-dark.png" alt="" className="size-9 shrink-0 object-contain" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{context.companyName}</p>
                    <p className="truncate text-xs font-medium text-sidebar-foreground">Aether ERP</p>
                  </div>
                </div>

                <div className="mt-4">
                  <CompanySwitcher
                    companyName={context.companyName}
                    planName={context.planName}
                    isTrial={context.companyStatus === 'TRIAL'}
                  />
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col px-2">
                <SidebarNav groups={sidebarGroups} />
              </div>

              {appDirectory && (
                <div className="shrink-0 border-t border-sidebar-border px-2 py-2">
                  <Link
                    href={appDirectory.href}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-white focus-visible:outline-2 focus-visible:outline-sidebar-ring"
                  >
                    <LayoutGrid className="size-[17px] text-sidebar-primary" aria-hidden="true" />
                    <span className="flex-1">{appDirectory.label}</span>
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              )}

              <div className="flex shrink-0 items-center gap-2.5 border-t border-sidebar-border px-4 py-3">
                <Link
                  href="/dashboard/settings/profile"
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 -m-1 transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-sidebar-ring"
                >
                  {avatar('size-8')}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-white">{displayName}</span>
                    <span className="block truncate text-[11px] text-sidebar-foreground">{roleLabel}</span>
                  </span>
                </Link>
                <LogoutButton variant="icon" />
              </div>
            </aside>
          </MobileNavDrawer>

          <MobileNavContent>
            <a href="#contenido-principal" className="skip-link">{t('shell.skipToContent')}</a>
            <header className="sticky top-0 z-10 flex min-h-16 shrink-0 items-center gap-0.5 border-b border-border bg-card/95 px-1.5 backdrop-blur-md print:hidden sm:gap-2 sm:px-6 xl:px-8">
              <MobileNavToggle />
              <CommandMenu
                permissions={context.permissions}
                features={features}
                isChile={context.isChile}
                disabledNavItems={disabledNavItems}
              />
              <div className="flex-1" />
              <HowToUseButton />
              <HeaderAssistantButtons />
              {features.hasMessaging && allow('messaging:use') && <MessagingBell />}
              <NotificationBell />
              <Link
                href="/dashboard/settings/profile"
                aria-label={t('shell.myProfile', { name: displayName })}
                className="ml-1 hidden min-h-11 items-center gap-2 rounded-xl px-2 text-sm text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:flex"
              >
                {avatar('size-7')}
                <span className="hidden max-w-[12rem] truncate text-muted-foreground md:inline">{displayName}</span>
              </Link>
            </header>

            <main id="contenido-principal" tabIndex={-1} className="min-w-0 flex-1 scroll-mt-20 outline-none">
              <div className="mx-auto max-w-[1440px] px-3 py-5 sm:p-6 xl:p-8 print:p-0">
                <DisabledSectionGate sections={gateSections} canConfigure={allow('settings:company')}>
                  {children}
                </DisabledSectionGate>
              </div>
            </main>
          </MobileNavContent>
        </MobileNavProvider>
       </DisplayCurrencyScope>

        {context.role === 'OWNER' && (
          <OnboardingWizard
            companyId={context.companyId}
            hasPos={features.hasPos}
            defaultWarehouseId={defaultWarehouseId}
            autoOpen={onboardingEligible}
          />
        )}
        <PresenceHeartbeat />
        <SessionExpiryNotice expiresAt={sessionExpiresAt} />
        <ManualAssistantWidget userId={context.id} manualHints={manualHints} />
        <ModuleTutorial userId={context.id} manualHints={manualHints} />
      </ConfirmProvider>
      </I18nProvider>
    </div>
  );
}
