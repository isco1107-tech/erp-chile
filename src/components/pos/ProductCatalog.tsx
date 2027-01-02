'use client';

import { useMemo, useState } from 'react';
import { LayoutGrid, List, PackageSearch, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { unitShort } from '@/lib/inventory/stock-overview';
import { formatQuantity } from '@/lib/pos/cart';
import { catalogCategories, filterCatalog, stockLevel, type CatalogFilter, type StockLevel } from '@/lib/pos/catalog';
import { cn } from '@/lib/utils';
import type { PosProduct } from '@/modules/pos/services/pos.service';
import ProductThumb from './ProductThumb';

interface Props {
  products: PosProduct[];
  /** Productos rápidos de este equipo (ids del catálogo, en su orden). */
  quickIds: string[];
  /** Unidades de cada producto en la venta en curso. */
  quantities: Map<string, number>;
  loading: boolean;
  onAdd: (product: PosProduct) => void;
  onToggleQuick: (productId: string) => void;
}

/** Cuántas tarjetas se dibujan de una vez: un catálogo de miles no debe trabar la caja. */
const PAGE_SIZE = 48;

const sameFilter = (a: CatalogFilter, b: CatalogFilter) => a.kind === b.kind && (a.kind !== 'category' || (b.kind === 'category' && a.id === b.id));

function StockBadge({ level, stock, unit, compact = false }: { level: StockLevel; stock: number; unit: string; compact?: boolean }) {
  if (level === 'none') return compact ? null : <span className="text-[11px] text-muted-foreground">Servicio</span>;
  const text = level === 'out' ? 'Sin stock' : level === 'low' ? `Quedan ${formatQuantity(stock)}` : `${formatQuantity(stock)} ${unitShort(unit)}`;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums',
        level === 'out' && 'bg-danger-soft text-danger',
        level === 'low' && 'bg-warning-soft text-warning',
        level === 'ok' && 'bg-muted text-muted-foreground',
      )}
    >
      {text}
    </span>
  );
}

function stockPhrase(level: StockLevel, stock: number): string {
  if (level === 'none') return '';
  if (level === 'out') return ', sin stock';
  if (level === 'low') return `, quedan ${formatQuantity(stock)}`;
  return `, stock ${formatQuantity(stock)}`;
}

/**
 * Catálogo visual del mostrador: tarjetas con foto, precio con IVA, stock de
 * la bodega de la caja y cuántas unidades lleva ya la venta. Tocar una tarjeta
 * agrega una unidad (igual que escanear); la estrella la fija como producto
 * rápido de este equipo. Precio y stock salen del catálogo cargado: el cobro
 * los vuelve a calcular el servidor.
 */
export default function ProductCatalog({ products, quickIds, quantities, loading, onAdd, onToggleQuick }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const [filter, setFilter] = useState<CatalogFilter>({ kind: 'all' });
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { categories, uncategorized } = useMemo(() => catalogCategories(products), [products]);

  // Si la categoría elegida desaparece (o se vaciaron los rápidos) tras actualizar, se vuelve a «Todos».
  const effective = useMemo<CatalogFilter>(
    () =>
      (filter.kind === 'category' && !categories.some((category) => category.id === filter.id)) ||
      (filter.kind === 'quick' && quickIds.length === 0) ||
      (filter.kind === 'uncategorized' && uncategorized === 0)
        ? { kind: 'all' }
        : filter,
    [filter, categories, quickIds.length, uncategorized],
  );
  const visible = useMemo(() => filterCatalog(products, effective, quickIds), [products, effective, quickIds]);
  const shown = visible.slice(0, limit);
  const quickSet = useMemo(() => new Set(quickIds), [quickIds]);

  const chips: Array<{ key: string; label: string; count: number; filter: CatalogFilter }> = [
    { key: 'all', label: 'Todos', count: products.length, filter: { kind: 'all' } },
    ...(quickIds.length > 0 ? [{ key: 'quick', label: '★ Rápidos', count: quickIds.length, filter: { kind: 'quick' } as CatalogFilter }] : []),
    ...categories.map((category) => ({ key: `c:${category.id}`, label: category.name, count: category.count, filter: { kind: 'category', id: category.id } as CatalogFilter })),
    ...(uncategorized > 0 && categories.length > 0 ? [{ key: 'none', label: 'Sin categoría', count: uncategorized, filter: { kind: 'uncategorized' } as CatalogFilter }] : []),
  ];

  function choose(next: CatalogFilter) {
    setFilter(next);
    setLimit(PAGE_SIZE);
  }

  return (
    <section aria-labelledby="pos-catalog-title" className="@container overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <h2 id="pos-catalog-title" className="text-base font-semibold text-foreground">Catálogo</h2>
          <p className="text-xs text-muted-foreground">
            {loading && products.length === 0 ? 'Cargando productos…' : `${visible.length.toLocaleString('es-CL')} ${visible.length === 1 ? 'producto' : 'productos'} · toca uno para agregarlo`}
          </p>
        </div>
        <div role="group" aria-label="Vista del catálogo" className="flex rounded-xl border border-border bg-muted/50 p-0.5">
          {([['grid', 'Ver en cuadrícula', LayoutGrid], ['list', 'Ver en lista', List]] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              aria-label={label}
              title={label}
              onClick={() => setView(key)}
              className={cn(
                'flex size-9 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                view === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      </header>

      {chips.length > 1 && (
        <div role="group" aria-label="Filtrar el catálogo por categoría" className="flex gap-1.5 overflow-x-auto px-4 pt-3 pb-1 [scrollbar-width:thin]">
          {chips.map((chip) => {
            const active = sameFilter(chip.filter, effective);
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                onClick={() => choose(chip.filter)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted',
                )}
              >
                {chip.label}
                <span className={cn('rounded-full px-1.5 text-[11px] tabular-nums', active ? 'bg-primary-foreground/15' : 'bg-muted text-muted-foreground')}>{chip.count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="p-4 pt-3">
        {loading && products.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-5" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-44 rounded-xl" />)}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<PackageSearch className="size-10 text-muted-foreground/50" aria-hidden="true" />}
            title={products.length === 0 ? 'No hay productos activos en el catálogo' : 'No hay productos en este filtro'}
            description={products.length === 0 ? 'Crea productos en Inventario para venderlos aquí; también puedes vender escaneando su código.' : 'Elige otra categoría o vuelve a «Todos».'}
            className="py-8"
          />
        ) : view === 'grid' ? (
          <ul className="grid grid-cols-2 gap-3 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-5 @6xl:grid-cols-6">
            {shown.map((product) => {
              const level = stockLevel(product);
              const inCart = quantities.get(product.id) ?? 0;
              const pinned = quickSet.has(product.id);
              const price = formatCurrency(product.grossPrice);
              return (
                <li key={product.id} className="group/card relative">
                  <button
                    type="button"
                    onClick={() => onAdd(product)}
                    aria-label={`Agregar ${product.name}, ${price}${inCart > 0 ? `, en la venta: ${formatQuantity(inCart)}` : ''}${stockPhrase(level, product.stock)}`}
                    className={cn(
                      'flex h-full w-full flex-col overflow-hidden rounded-xl border bg-background text-left transition-[transform,box-shadow,border-color] duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-0',
                      inCart > 0 ? 'border-primary ring-1 ring-primary' : 'border-border',
                      level === 'out' && 'opacity-75',
                    )}
                  >
                    <span className="relative block aspect-[4/3] w-full overflow-hidden border-b border-border/60">
                      <ProductThumb id={product.id} name={product.name} imageUrl={product.imageUrl} fit="contain" className="absolute inset-0 size-full" textClassName="text-2xl" />
                      {product.isExempt && <span className="absolute right-1.5 bottom-1.5 rounded-md bg-card/90 px-1.5 text-[10px] font-semibold text-muted-foreground">Exento</span>}
                    </span>
                    <span className="flex flex-1 flex-col gap-1.5 p-2.5">
                      <span className="line-clamp-2 text-sm leading-snug font-medium text-foreground [overflow-wrap:anywhere]">{product.name}</span>
                      <span className="mt-auto flex flex-wrap items-end justify-between gap-1">
                        <span className="text-base font-semibold tabular-nums text-foreground">{price}</span>
                        <StockBadge level={level} stock={product.stock} unit={product.unit} compact />
                      </span>
                    </span>
                  </button>
                  {inCart > 0 && (
                    <span aria-hidden="true" className="pointer-events-none absolute -top-2 -right-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground tabular-nums shadow-card ring-2 ring-card">
                      ×{formatQuantity(inCart)}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-pressed={pinned}
                    aria-label={pinned ? `Quitar ${product.name} de rápidos` : `Fijar ${product.name} como rápido`}
                    title={pinned ? 'Quitar de rápidos' : 'Fijar como rápido'}
                    onClick={() => onToggleQuick(product.id)}
                    className={cn(
                      'absolute top-1.5 left-1.5 flex size-8 items-center justify-center rounded-lg bg-card/90 shadow-sm transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:opacity-100',
                      pinned ? 'text-brand-gold opacity-100' : 'text-muted-foreground opacity-0 group-hover/card:opacity-100',
                    )}
                  >
                    <Star className={cn('size-4', pinned && 'fill-current')} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {shown.map((product) => {
              const level = stockLevel(product);
              const inCart = quantities.get(product.id) ?? 0;
              const price = formatCurrency(product.grossPrice);
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => onAdd(product)}
                    aria-label={`Agregar ${product.name}, ${price}${inCart > 0 ? `, en la venta: ${formatQuantity(inCart)}` : ''}${stockPhrase(level, product.stock)}`}
                    className={cn('flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring', inCart > 0 && 'bg-primary/5')}
                  >
                    <ProductThumb id={product.id} name={product.name} imageUrl={product.imageUrl} className="size-10 rounded-lg" textClassName="text-xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{product.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{product.sku}{product.brand ? ` · ${product.brand}` : ''}{product.categoryName ? ` · ${product.categoryName}` : ''}</span>
                    </span>
                    <StockBadge level={level} stock={product.stock} unit={product.unit} />
                    {inCart > 0 && <span aria-hidden="true" className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground tabular-nums">×{formatQuantity(inCart)}</span>}
                    <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums">{price}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {visible.length > shown.length && (
          <div className="mt-3 flex justify-center">
            <Button type="button" variant="outline" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
              Ver más productos ({(visible.length - shown.length).toLocaleString('es-CL')})
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
