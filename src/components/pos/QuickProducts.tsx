'use client';

import { Star } from 'lucide-react';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { formatQuantity } from '@/lib/pos/cart';
import { stockLevel } from '@/lib/pos/catalog';
import { cn } from '@/lib/utils';
import type { PosProduct } from '@/modules/pos/services/pos.service';
import ProductThumb from './ProductThumb';

interface Props {
  products: PosProduct[];
  /** Unidades de cada producto en la venta en curso. */
  quantities: Map<string, number>;
  onAdd: (product: PosProduct) => void;
}

/**
 * Botones de productos rápidos de este equipo (hasta 12). Se fijan con la
 * estrella del catálogo o desde «Consultar precio» (F3). Precio y stock se
 * leen del catálogo cargado; el cobro los vuelve a calcular el servidor.
 */
export default function QuickProducts({ products, quantities, onAdd }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="pos-quick-title" className="@container rounded-2xl border border-border bg-card p-4 shadow-card">
      <h2 id="pos-quick-title" className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <Star className="size-4 fill-current text-brand-gold" aria-hidden="true" /> Productos rápidos
      </h2>
      <ul className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-6">
        {products.map((product) => {
          const level = stockLevel(product);
          const inCart = quantities.get(product.id) ?? 0;
          const price = formatCurrency(product.grossPrice);
          return (
            <li key={product.id} className="relative">
              <button
                type="button"
                onClick={() => onAdd(product)}
                aria-label={`Agregar ${product.name}, ${price}${inCart > 0 ? `, en la venta: ${formatQuantity(inCart)}` : ''}${level === 'out' ? ', sin stock' : ''}`}
                className={cn(
                  'flex h-full min-h-14 w-full items-center gap-2.5 rounded-xl border bg-background p-2 text-left transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  inCart > 0 ? 'border-primary ring-1 ring-primary' : 'border-border',
                )}
              >
                <ProductThumb id={product.id} name={product.name} imageUrl={product.imageUrl} className="size-11 rounded-lg" textClassName="text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[13px] leading-tight font-medium text-foreground [overflow-wrap:anywhere]">{product.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
                    <span className="font-semibold tabular-nums text-foreground">{price}</span>
                    {level === 'out' && <span className="text-danger">Sin stock</span>}
                    {level === 'low' && <span className="text-warning tabular-nums">Quedan {formatQuantity(product.stock)}</span>}
                  </span>
                </span>
              </button>
              {inCart > 0 && (
                <span aria-hidden="true" className="pointer-events-none absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground tabular-nums ring-2 ring-card">
                  ×{formatQuantity(inCart)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
