import Link from 'next/link';
import { LayoutGrid } from 'lucide-react';
import { redirect } from 'next/navigation';
import { AuthError, IpNotAllowedError, SessionDisplacedError, TenantInactiveError, can, getAuthContext } from '@/lib/auth/guards';
import { ConfirmProvider } from '@/components/ui/confirm-provider';
import LogoutButton from '@/components/LogoutButton';
import DoorScanner from '@/components/apps/DoorScanner';

/**
 * Aether Puerta: control de acceso de las entradas de un evento. No tiene datos
 * propios: usa el módulo Venta de Entradas (`ticketing:write`, el mismo
 * permiso del control de acceso del panel), con el `companyId` de
 * la sesión. Sin el módulo contratado la persona no tiene esos permisos.
 */
export default async function PuertaPage() {
  let context;
  try {
    context = await getAuthContext();
  } catch (error) {
    if (error instanceof TenantInactiveError) redirect('/suspended');
    if (error instanceof IpNotAllowedError) redirect('/puerta/ingresar?reason=ip');
    if (error instanceof SessionDisplacedError) redirect('/puerta/ingresar?reason=displaced');
    if (error instanceof AuthError) redirect('/puerta/ingresar');
    throw error;
  }
  if (context.mustChangePassword) redirect('/change-password');
  const canRead = context.features.hasTicketing && can(context, 'ticketing:write');
  return (
    <ConfirmProvider>
      <a href="#contenido-principal" className="skip-link">Ir al contenido</a>
      <header className="border-b border-border bg-card pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex min-h-16 max-w-xl flex-wrap items-center justify-between gap-2 px-3 sm:px-6">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-sm font-semibold">Aether Puerta · {context.companyName}</p>
            <p className="text-sm text-muted-foreground">{context.name}</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/apps" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
              <LayoutGrid className="size-4" aria-hidden="true" /> <span className="max-sm:sr-only">Aplicaciones</span>
            </Link>
            <LogoutButton destination="/puerta/ingresar" />
          </div>
        </div>
      </header>
      <main id="contenido-principal" tabIndex={-1} className="mx-auto max-w-xl px-3 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] outline-none sm:p-6">
        {canRead ? (
          <DoorScanner />
        ) : (
          <section className="rounded-3xl border bg-card p-8 text-center">
            <h1 className="text-2xl font-semibold">Sin acceso al control de entradas</h1>
            <p className="mt-3 text-muted-foreground">
              Aether Puerta necesita el módulo Venta de Entradas contratado y el permiso de control de acceso. Pídeselo al administrador de tu empresa.
            </p>
          </section>
        )}
      </main>
    </ConfirmProvider>
  );
}
