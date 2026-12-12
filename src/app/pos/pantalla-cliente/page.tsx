import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthError, IpNotAllowedError, SessionDisplacedError, TenantInactiveError, can, getAuthContext } from '@/lib/auth/guards';
import CustomerDisplay from '@/components/pos/CustomerDisplay';

export const metadata: Metadata = { title: 'Pantalla del cliente · Aether POS', robots: { index: false, follow: false } };

/**
 * Pantalla para el cliente: se abre desde la caja en una segunda ventana del
 * MISMO equipo (segundo monitor). No consulta datos del servidor: todo lo
 * recibe de la caja por `BroadcastChannel` (ver `src/lib/pos/customer-display.ts`).
 * Igual exige la sesión del cajero, para que no quede una ruta del POS abierta.
 */
export default async function CustomerDisplayPage() {
  let context;
  try {
    context = await getAuthContext();
  } catch (error) {
    if (error instanceof TenantInactiveError) redirect('/suspended');
    if (error instanceof IpNotAllowedError) redirect('/pos/ingresar?reason=ip');
    if (error instanceof SessionDisplacedError) redirect('/pos/ingresar?reason=displaced');
    if (error instanceof AuthError) redirect('/pos/ingresar');
    throw error;
  }
  if (!can(context, 'pos:operate')) redirect('/pos');
  return <CustomerDisplay fallbackCompanyName={context.companyName} />;
}
