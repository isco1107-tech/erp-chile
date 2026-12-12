'use client';

import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { formatQuantity } from '@/lib/pos/cart';
import type { PosProduct } from '@/modules/pos/services/pos.service';

interface Props {
  products: PosProduct[];
  onAdd: (product: PosProduct) => void;
}

/**
 * Botones de productos rápidos de este equipo. Se fijan desde «Consultar
 * precio» (F3) o con el alfiler de los resultados de búsqueda. Precio y stock
 * se leen del catálogo cargado; el cobro los vuelve a calcular el servidor.
 */
export default function QuickProducts({ products, onAdd }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  if (products.length === 0) return null;
  return (
    <section aria-label="Productos rápidos" className="rounded-2xl border border-border bg-card p-3 shadow-card">
      <p className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Productos rápidos</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {products.map((product) => {
          const out = product.isTrackable && product.stock <= 0;
          return (
            <button
              key={product.id}
              type="button"
              onClick={() => onAdd(product)}
              className="flex min-h-16 flex-col justify-between rounded-xl border border-border bg-muted/40 p-2 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{product.name}</span>
              <span className="mt-1 flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold tabular-nums">{formatCurrency(product.grossPrice)}</span>
                {product.isTrackable && <span className={out ? 'text-destructive' : 'text-muted-foreground'}>{out ? 'Sin stock' : formatQuantity(product.stock)}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
