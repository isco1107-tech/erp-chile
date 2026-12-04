import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/PageHeader';
import DataErasureClient from '@/components/settings/DataErasureClient';
import { can, getAuthContext } from '@/lib/auth/guards';
import { ERASURE_CATEGORIES } from '@/lib/company-erasure/categories';
import { listDataErasureRequests } from '@/modules/platform/services/data-erasure.service';

export const metadata = { title: 'Borrar datos' };

export default async function EraseDataPage() {
  const context = await getAuthContext();
  const allowed = can(context, 'company:request_erasure');
  const requests = allowed ? await listDataErasureRequests(context.companyId) : [];
  const labels = Object.fromEntries(ERASURE_CATEGORIES.map((category) => [category.id, category.label]));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Borrar datos"
        description="Pide eliminar por completo ciertos datos de tu empresa (por ejemplo, los financieros o los de personas). La plataforma revisa y confirma cada solicitud antes de borrar."
        actions={
          <Link href="/dashboard/settings" className={buttonVariants({ variant: 'outline' })}>
            ← Volver
          </Link>
        }
      />
      {!allowed ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          No tienes permisos para pedir el borrado de datos. Esta sección está reservada para Dueños y Administradores.
        </p>
      ) : (
        <DataErasureClient
          categories={ERASURE_CATEGORIES.map(({ id, label, description }) => ({ id, label, description }))}
          requests={requests}
          labels={labels}
        />
      )}
    </div>
  );
}
