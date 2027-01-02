import { Suspense } from 'react';
import InventoryClient from '@/components/InventoryClient';
import { TablePageSkeleton } from '@/components/ui/skeleton';
import { can, getAuthContext } from '@/lib/auth/guards';

export const metadata = { title: 'Inventario' };

export default async function InventoryPage() {
  // Solo decide qué se muestra; cada acción vuelve a revisar su permiso en el servidor.
  const context = await getAuthContext();
  return (
    <Suspense fallback={<TablePageSkeleton columns={5} />}>
      <InventoryClient
        canSeeCosts={can(context, 'products:costs')}
        canWrite={can(context, 'inventory:write')}
        hasMultipleWarehouses={context.features.hasMultipleWarehouses}
      />
    </Suspense>
  );
}
