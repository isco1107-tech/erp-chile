import { PageHeader } from '@/components/ui/PageHeader';
import LabelsClient from '@/components/inventory/LabelsClient';
import { can, getAuthContext } from '@/lib/auth/guards';

export const metadata = { title: 'Etiquetas de productos' };

export default async function LabelsPage() {
  const context = await getAuthContext();
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inventario"
        title="Etiquetas con código de barras"
        description="Imprime etiquetas de góndola o de producto en hojas A4 o en rollo para impresora de etiquetas. Usan el código de barras del producto o, si no tiene, su SKU. Los productos que cambiaron de precio desde su última etiqueta aparecen arriba para reimprimirlos."
        className="print:hidden"
      />
      <LabelsClient canMarkPrinted={can(context, 'products:write')} />
    </div>
  );
}
