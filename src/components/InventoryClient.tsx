'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Warehouse } from '@prisma/client';
import { toast } from 'sonner';
import { AlertTriangle, Boxes, ChevronRight, PackageCheck, PackageSearch, PackageX, Plus, Search, Wallet, Warehouse as WarehouseIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/input';
import { KpiCard } from '@/components/ui/KpiCard';
import { PageHeader } from '@/components/ui/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { nativeSelectClass } from '@/components/ui/field-classes';
import ProductThumb from '@/components/pos/ProductThumb';
import StockMovementForm from './StockMovementForm';
import KardexDrawer from './inventory/KardexDrawer';
import NewWarehouseDialog from './inventory/NewWarehouseDialog';
import { STOCK_STATE_BADGE, STOCK_STATE_BAR } from './inventory/stock-state';
import { listMovementsAction, listProductsWithoutStockAction, listStockByWarehouseAction, listWarehousesAction } from '@/modules/inventory/actions/inventory.actions';
import { listProductsAction } from '@/modules/inventory/actions/products.actions';
import type { KardexRow, StockByWarehouseRow, UnstockedProduct } from '@/modules/inventory/services/stock.service';
import type { ProductWithStock } from '@/modules/inventory/services/products.service';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { TAX_GLOSSARY } from '@/lib/chile/glossary';
import {
  buildStockOverview,
  filterStock,
  formatUnits,
  missingToMin,
  quantityIn,
  unitShort,
  sortStock,
  stateIn,
  summarizeStock,
  summarizeWarehouses,
  valuedIn,
  type ProductStock,
  type StateFilter,
  type StockSort,
} from '@/lib/inventory/stock-overview';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 60;

interface Props {
  /** `products:costs`: PMP y valorizado (sin él llegan en 0 y no se muestran). */
  canSeeCosts: boolean;
  /** `inventory:write`: ajustes, traslados y bodegas nuevas. */
  canWrite: boolean;
  /** Módulo Multibodega: sin él la empresa tiene una sola bodega. */
  hasMultipleWarehouses: boolean;
}

const SORT_LABELS: Record<StockSort, string> = {
  name: 'Nombre',
  urgent: 'Primero lo urgente',
  'qty-desc': 'Más unidades',
  'qty-asc': 'Menos unidades',
  'value-desc': 'Mayor valor',
};

/**
 * Inventario: cuántas unidades hay de cada producto y en qué bodega, frente a
 * su mínimo, con el kardex de cada uno en un panel lateral. Todo se filtra en
 * pantalla sobre las existencias cargadas; los costos solo con `products:costs`.
 */
export default function InventoryClient({ canSeeCosts, canWrite, hasMultipleWarehouses }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [rows, setRows] = useState<StockByWarehouseRow[]>([]);
  const [unstocked, setUnstocked] = useState<UnstockedProduct[]>([]);
  /** Catálogo para el formulario de movimientos. */
  const [catalog, setCatalog] = useState<ProductWithStock[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [sort, setSort] = useState<StockSort>('name');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const [movementForm, setMovementForm] = useState<{ productId?: string; warehouseId?: string; key: number } | null>(null);
  const [warehouseDialogOpen, setWarehouseDialogOpen] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  const [kardexId, setKardexId] = useState<string | null>(null);
  const [kardexWarehouse, setKardexWarehouse] = useState('');
  const [movements, setMovements] = useState<KardexRow[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const kardexRequest = useRef(0);

  const loadAll = useCallback(async () => {
    // El catálogo solo alimenta el formulario de ajuste: quien no puede ajustar no lo descarga.
    const [stock, empty, products, places] = await Promise.all([
      listStockByWarehouseAction(),
      listProductsWithoutStockAction(),
      canWrite ? listProductsAction() : Promise.resolve(null),
      listWarehousesAction(),
    ]);
    if (stock.success) setRows(stock.data);
    else toast.error(stock.error);
    if (empty.success) setUnstocked(empty.data);
    if (products?.success) setCatalog(products.data);
    if (places.success) setWarehouses(places.data);
    setLoading(false);
  }, [canWrite]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Atajo de la paleta de comandos: "+ Entrada de Stock" abre el formulario de movimiento.
  useEffect(() => {
    if (searchParams.get('openStockForm')) {
      if (canWrite) setMovementForm({ key: Date.now() });
      router.replace('/dashboard/inventory');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const overview = useMemo(() => buildStockOverview(rows, unstocked), [rows, unstocked]);
  // El kardex abierto sigue al producto recalculado cuando se recargan las existencias.
  const kardexProduct = useMemo(() => (kardexId ? overview.find((product) => product.productId === kardexId) ?? null : null), [overview, kardexId]);
  const allTotals = useMemo(() => summarizeStock(overview, null), [overview]);
  const scope = warehouseId || null;
  const multi = warehouses.length > 1;

  // Indicadores: toda la bodega elegida (no cambian al escribir en el buscador).
  const inScope = useMemo(() => filterStock(overview, { query: '', warehouseId: scope, categoryId: null, state: 'all' }), [overview, scope]);
  const kpis = useMemo(() => summarizeStock(inScope, scope), [inScope, scope]);
  const warehouseTotals = useMemo(() => summarizeWarehouses(overview), [overview]);

  const categories = useMemo(() => {
    const byId = new Map<string, string>();
    let uncategorized = false;
    for (const product of overview) {
      if (product.categoryId) byId.set(product.categoryId, product.categoryName ?? 'Sin nombre');
      else uncategorized = true;
    }
    return { list: [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es', { sensitivity: 'base' })), uncategorized };
  }, [overview]);
  // Si la categoría elegida ya no existe (se recargó el catálogo), se vuelve a «todas».
  const effectiveCategory = categoryId === null || categoryId === '' || categories.list.some(([id]) => id === categoryId) ? categoryId : null;

  const searched = useMemo(() => filterStock(overview, { query, warehouseId: scope, categoryId: effectiveCategory, state: 'all' }), [overview, query, scope, effectiveCategory]);
  const counts = useMemo(() => summarizeStock(searched, scope), [searched, scope]);
  const visible = useMemo(
    () => sortStock(stateFilter === 'all' ? searched : filterStock(searched, { query: '', warehouseId: scope, categoryId: null, state: stateFilter }), sort, scope),
    [searched, stateFilter, sort, scope],
  );
  const shown = visible.slice(0, limit);
  const filtering = query.trim() !== '' || effectiveCategory !== null || stateFilter !== 'all';
  const showByWarehouse = multi && !scope;
  const canCreateWarehouse = canWrite && (warehouses.length === 0 || hasMultipleWarehouses);

  function resetPaging() {
    setLimit(PAGE_SIZE);
  }

  function clearFilters() {
    setQuery('');
    setCategoryId(null);
    setStateFilter('all');
    resetPaging();
  }

  async function loadKardex(product: ProductStock, chosen: string) {
    const request = ++kardexRequest.current;
    setLoadingMovements(true);
    const result = await listMovementsAction(product.productId, chosen || undefined);
    if (request !== kardexRequest.current) return;
    if (result.success) setMovements(result.data);
    else toast.error(result.error);
    setLoadingMovements(false);
  }

  function openKardex(product: ProductStock, forWarehouse?: string) {
    // Con más de una bodega no se mezclan: la elegida, la filtrada arriba, la
    // que más tiene de este producto, la principal o la primera.
    let chosen = '';
    if (multi) {
      const exists = (id: string | undefined) => Boolean(id) && warehouses.some((entry) => entry.id === id);
      const withMost = [...product.byWarehouse].sort((a, b) => b.quantity - a.quantity)[0]?.warehouseId;
      chosen = [forWarehouse, warehouseId, withMost, warehouses.find((entry) => entry.isDefault)?.id, warehouses[0]?.id].find((id): id is string => exists(id)) ?? '';
    }
    setKardexWarehouse(chosen);
    setKardexId(product.productId);
    setMovements([]);
    void loadKardex(product, chosen);
  }

  function closeKardex() {
    kardexRequest.current += 1;
    setKardexId(null);
    setLoadingMovements(false);
  }

  function adjustFromKardex() {
    if (!kardexProduct) return;
    const target = kardexWarehouse || (warehouses.length === 1 ? warehouses[0]!.id : '');
    setMovementForm({ productId: kardexProduct.productId, warehouseId: target, key: Date.now() });
    closeKardex();
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  async function handleMovementSaved() {
    setMovementForm(null);
    await loadAll();
  }

  const headerActions = canWrite ? (
    <div className="flex flex-wrap gap-2 md:shrink-0 md:flex-nowrap">
      {canCreateWarehouse && (
        <Button type="button" variant="outline" onClick={() => setWarehouseDialogOpen(true)}>
          <WarehouseIcon className="size-4" aria-hidden="true" /> Nueva bodega
        </Button>
      )}
      <Button type="button" onClick={() => setMovementForm((current) => (current ? null : { key: Date.now() }))}>
        {movementForm ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
        {movementForm ? 'Cerrar formulario' : 'Ajuste de Stock / Entrada Directa'}
      </Button>
    </div>
  ) : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inventario"
        title="Inventario & Kardex"
        description={
          multi
            ? 'Cuántas unidades hay de cada producto y en qué bodega, frente a su mínimo. Toca un producto para ver su kardex.'
            : warehouses.length === 1
              ? `Cuántas unidades hay de cada producto en ${warehouses[0]!.name}, frente a su mínimo. Toca un producto para ver su kardex.`
              : 'Existencias por bodega, valorización a costo PMP y trazabilidad de movimientos.'
        }
        actions={headerActions}
      />

      {canWrite && movementForm && (
        <div ref={formRef} className="scroll-mt-4">
          <StockMovementForm
            key={movementForm.key}
            products={catalog}
            warehouses={warehouses}
            initialProductId={movementForm.productId}
            initialWarehouseId={movementForm.warehouseId}
            onSaved={handleMovementSaved}
            onCancel={() => setMovementForm(null)}
          />
        </div>
      )}

      {!loading && warehouses.length === 0 ? (
        <EmptyState
          icon={<WarehouseIcon className="size-10 text-muted-foreground/50" aria-hidden="true" />}
          title="Aún no hay bodegas"
          description="Crea tu primera bodega para registrar existencias, compras y ventas con stock."
          action={canCreateWarehouse ? <Button type="button" onClick={() => setWarehouseDialogOpen(true)}>Nueva bodega</Button> : undefined}
        />
      ) : (
        <>
          <section aria-label="Resumen del inventario" className={cn('grid grid-cols-2 gap-3', canSeeCosts ? 'md:grid-cols-3 xl:grid-cols-5' : 'xl:grid-cols-4')}>
            {loading ? (
              Array.from({ length: canSeeCosts ? 5 : 4 }).map((_, index) => <Skeleton key={index} className="h-32 rounded-lg" />)
            ) : (
              <>
                <KpiCard label="Productos con stock" value={`${kpis.withStock} de ${kpis.products}`} icon={PackageCheck} tone="accent" />
                <KpiCard
                  label={scope ? 'Unidades en la bodega' : 'Unidades en bodega'}
                  labelExtra={kpis.hasBulk ? <InfoTooltip text="Suma lo que se cuenta por pieza (unidad, caja, par). Lo que se vende por kilo, litro o metro se ve en la fila de cada producto." /> : undefined}
                  value={formatUnits(kpis.units)}
                  icon={Boxes}
                  tone="info"
                />
                {canSeeCosts && <KpiCard label="Valorizado a PMP" labelExtra={<InfoTooltip text={TAX_GLOSSARY.pmp} />} value={formatCurrency(kpis.valued)} icon={Wallet} tone="neutral" />}
                <KpiCard label="Bajo mínimo" value={String(kpis.low)} icon={AlertTriangle} tone={kpis.low > 0 ? 'warning' : 'neutral'} />
                <KpiCard label="Sin stock" value={String(kpis.out)} icon={PackageX} tone={kpis.out > 0 ? 'danger' : 'neutral'} />
              </>
            )}
          </section>

          {multi && (
            <section aria-labelledby="inventory-warehouses-title" className="space-y-2">
              <h2 id="inventory-warehouses-title" className="text-sm font-semibold text-foreground">Bodegas</h2>
              <div role="group" aria-label="Bodega a mostrar" className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
                <WarehouseCard
                  selected={!scope}
                  title="Todas las bodegas"
                  products={allTotals.withStock}
                  detail={`${formatUnits(allTotals.units)} un${canSeeCosts ? ` · ${formatCurrency(allTotals.valued)}` : ''}`}
                  problem={allTotals.out > 0 ? `${allTotals.out} sin stock` : null}
                  onClick={() => { setWarehouseId(''); resetPaging(); }}
                />
                {warehouses.map((warehouse) => {
                  const totals = warehouseTotals.get(warehouse.id) ?? { products: 0, units: 0, valued: 0, out: 0 };
                  return (
                    <WarehouseCard
                      key={warehouse.id}
                      selected={scope === warehouse.id}
                      title={warehouse.name}
                      badge={warehouse.isDefault ? 'Principal' : warehouse.code}
                      products={totals.products}
                      detail={`${formatUnits(totals.units)} un${canSeeCosts ? ` · ${formatCurrency(totals.valued)}` : ''}`}
                      problem={totals.out > 0 ? `${totals.out} sin stock` : null}
                      onClick={() => { setWarehouseId(warehouse.id); resetPaging(); }}
                    />
                  );
                })}
              </div>
            </section>
          )}

          <section aria-labelledby="inventory-stock-title" className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
            <div className="space-y-3 border-b border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="inventory-stock-title" className="text-base font-semibold text-foreground">
                  Existencias {scope ? `· ${warehouses.find((entry) => entry.id === scope)?.name ?? ''}` : multi ? '· todas las bodegas' : ''}
                </h2>
                {!loading && (
                  <p className="text-xs text-muted-foreground" aria-live="polite">
                    {visible.length === 1 ? '1 producto' : `${visible.length} productos`}
                    {filtering ? ' con estos filtros' : ''}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    data-tutorial="module-search"
                    type="search"
                    aria-label="Buscar producto"
                    placeholder="Buscar por nombre, SKU, marca o código de barras"
                    value={query}
                    onChange={(event) => { setQuery(event.target.value); resetPaging(); }}
                    className="h-10 pl-9"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 lg:flex">
                  <select aria-label="Categoría" value={effectiveCategory ?? '__all__'} onChange={(event) => { setCategoryId(event.target.value === '__all__' ? null : event.target.value); resetPaging(); }} className={cn(nativeSelectClass, 'h-10 lg:w-48')}>
                    <option value="__all__">Todas las categorías</option>
                    {categories.list.map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                    {categories.uncategorized && <option value="">Sin categoría</option>}
                  </select>
                  <select aria-label="Ordenar por" value={sort} onChange={(event) => setSort(event.target.value as StockSort)} className={cn(nativeSelectClass, 'h-10 lg:w-44')}>
                    {(Object.keys(SORT_LABELS) as StockSort[])
                      .filter((key) => canSeeCosts || key !== 'value-desc')
                      .map((key) => (
                        <option key={key} value={key}>{SORT_LABELS[key]}</option>
                      ))}
                  </select>
                </div>
              </div>
              <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
                <StateChip active={stateFilter === 'all'} label="Todos" count={counts.products} onClick={() => { setStateFilter('all'); resetPaging(); }} />
                <StateChip active={stateFilter === 'low'} label="Bajo mínimo" count={counts.low} tone="warning" onClick={() => { setStateFilter('low'); resetPaging(); }} />
                <StateChip active={stateFilter === 'out'} label="Sin stock" count={counts.out} tone="danger" onClick={() => { setStateFilter('out'); resetPaging(); }} />
                {filtering && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                    <X className="size-4" aria-hidden="true" /> Limpiar filtros
                  </Button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="space-y-2 p-4" aria-busy="true">
                {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-14 rounded-xl" />)}
              </div>
            ) : visible.length === 0 ? (
              <EmptyState
                icon={<PackageSearch className="size-10 text-muted-foreground/50" aria-hidden="true" />}
                title={overview.length === 0 ? 'Todavía no hay existencias registradas' : 'Sin existencias para tu búsqueda'}
                description={overview.length === 0 ? 'Registra una entrada de stock o una compra para ver existencias aquí.' : 'Prueba con otro nombre, SKU, categoría, estado o bodega.'}
                action={
                  overview.length === 0 ? (
                    canWrite ? <Button type="button" size="sm" onClick={() => setMovementForm({ key: Date.now() })}>Ajuste de Stock / Entrada Directa</Button> : undefined
                  ) : filtering ? (
                    <Button type="button" size="sm" variant="outline" onClick={clearFilters}>Limpiar filtros</Button>
                  ) : undefined
                }
                className="py-10"
              />
            ) : (
              <>
                <table role="table" aria-label="Existencias por producto" className="block w-full text-sm md:table">
                  <thead role="rowgroup" className="hidden bg-muted/40 text-left text-xs text-muted-foreground md:table-header-group">
                    <tr role="row">
                      <th role="columnheader" scope="col" className="px-4 py-2.5 font-medium">Producto</th>
                      <th role="columnheader" scope="col" className="px-3 py-2.5 text-right font-medium">{scope ? 'En la bodega' : 'Existencias'}</th>
                      {showByWarehouse && <th role="columnheader" scope="col" className="px-3 py-2.5 font-medium">Por bodega</th>}
                      <th role="columnheader" scope="col" className="px-3 py-2.5 font-medium">Estado</th>
                      {canSeeCosts && (
                        <th role="columnheader" scope="col" className="px-3 py-2.5 text-right font-medium">
                          PMP <InfoTooltip text={TAX_GLOSSARY.pmp} />
                        </th>
                      )}
                      {canSeeCosts && <th role="columnheader" scope="col" className="px-3 py-2.5 text-right font-medium">Valorizado</th>}
                      <th role="columnheader" scope="col" className="w-10 px-3 py-2.5"><span className="sr-only">Kardex</span></th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup" className="block md:table-row-group">
                    {shown.map((product) => (
                      <StockRow
                        key={product.productId}
                        product={product}
                        scope={scope}
                        selected={kardexProduct?.productId === product.productId}
                        showByWarehouse={showByWarehouse}
                        canSeeCosts={canSeeCosts}
                        formatCurrency={formatCurrency}
                        onOpen={() => openKardex(product)}
                      />
                    ))}
                  </tbody>
                </table>
                {visible.length > shown.length && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
                    <p className="text-xs text-muted-foreground">Mostrando {shown.length} de {visible.length} productos</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
                      Ver más productos ({visible.length - shown.length})
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      <KardexDrawer
        product={kardexProduct}
        warehouses={warehouses}
        warehouseId={kardexWarehouse}
        onWarehouseChange={(id) => {
          if (!kardexProduct) return;
          setKardexWarehouse(id);
          void loadKardex(kardexProduct, id);
        }}
        movements={movements}
        loading={loadingMovements}
        canSeeCosts={canSeeCosts}
        canWrite={canWrite}
        formatCurrency={formatCurrency}
        onAdjust={adjustFromKardex}
        onClose={closeKardex}
      />

      <NewWarehouseDialog
        open={warehouseDialogOpen}
        onClose={() => setWarehouseDialogOpen(false)}
        onCreated={() => {
          setWarehouseDialogOpen(false);
          void loadAll();
        }}
      />
    </div>
  );
}

function WarehouseCard({ selected, title, badge, products, detail, problem, onClick }: { selected: boolean; title: string; badge?: string; products: number; detail: string; problem: string | null; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex min-w-56 shrink-0 snap-start flex-col gap-1.5 rounded-2xl border p-4 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        selected ? 'border-primary bg-primary text-primary-foreground shadow-card' : 'border-border bg-card hover:border-primary/40 hover:shadow-card',
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <WarehouseIcon className={cn('size-4 shrink-0', selected ? 'text-brand-gold' : 'text-muted-foreground')} aria-hidden="true" />
          <span className="truncate text-sm font-semibold">{title}</span>
        </span>
        {badge && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', selected ? 'bg-primary-foreground/15 text-primary-foreground' : 'bg-muted text-muted-foreground')}>{badge}</span>}
      </span>
      <span className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
        {products} <span className={cn('text-xs font-medium', selected ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{products === 1 ? 'producto con stock' : 'productos con stock'}</span>
      </span>
      <span className={cn('text-xs tabular-nums', selected ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{detail}</span>
      {problem && <span className={cn('text-xs font-medium', selected ? 'text-brand-gold' : 'text-danger')}>{problem}</span>}
    </button>
  );
}

function StateChip({ active, label, count, tone, onClick }: { active: boolean; label: string; count: number; tone?: 'warning' | 'danger'; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-muted',
      )}
    >
      {tone && <span aria-hidden="true" className={cn('size-2 rounded-full', tone === 'warning' ? 'bg-warning' : 'bg-danger')} />}
      {label}
      <span className={cn('rounded-full px-1.5 text-xs tabular-nums', active ? 'bg-primary-foreground/15' : 'bg-muted text-muted-foreground')}>{count}</span>
    </button>
  );
}

function StockRow({ product, scope, selected, showByWarehouse, canSeeCosts, formatCurrency, onOpen }: {
  product: ProductStock;
  scope: string | null;
  selected: boolean;
  showByWarehouse: boolean;
  canSeeCosts: boolean;
  formatCurrency: (amount: number) => string;
  onOpen: () => void;
}) {
  const quantity = quantityIn(product, scope);
  const state = stateIn(product, scope);
  const badge = STOCK_STATE_BADGE[state];
  const unit = unitShort(product.unit);
  const missing = missingToMin(product);
  // La barra compara el total con el doble del mínimo: a la mitad está justo en el mínimo.
  const level = !scope && product.minStock > 0 ? Math.min(Math.max(product.total, 0) / (product.minStock * 2), 1) : null;

  return (
    <tr
      role="row"
      onClick={onOpen}
      className={cn(
        'grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 border-t border-border px-4 py-3 transition-colors hover:bg-muted/40 md:table-row md:p-0',
        selected && 'bg-brand-gold/10',
      )}
    >
      <td role="cell" className="min-w-0 md:px-4 md:py-2.5">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => { event.stopPropagation(); onOpen(); }}
          className="group flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ProductThumb id={product.productId} name={product.name} imageUrl={product.imageUrl} className="size-11 rounded-lg" textClassName="text-xs" />
          <span className="min-w-0">
            <span className="block truncate font-medium text-foreground group-hover:underline">{product.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {product.sku}
              {product.brand ? ` · ${product.brand}` : ''}
              {product.categoryName ? ` · ${product.categoryName}` : ''}
            </span>
          </span>
        </button>
      </td>
      <td role="cell" className="text-right md:px-3 md:py-2.5 md:align-middle">
        <span className="block text-base font-semibold tabular-nums text-foreground">
          {formatUnits(quantity)} <span className="text-xs font-medium text-muted-foreground">{unit}</span>
        </span>
        {level !== null && (
          <span className="mt-1 ml-auto block h-1.5 w-20 overflow-hidden rounded-full bg-muted" title={`Mínimo ${formatUnits(product.minStock)} ${unit}`}>
            <span className={cn('block h-full rounded-full', STOCK_STATE_BAR[product.state])} style={{ width: `${Math.max(level * 100, product.total > 0 ? 4 : 0)}%` }} />
          </span>
        )}
      </td>
      {showByWarehouse && (
        <td role="cell" className={cn('col-span-2 md:px-3 md:py-2.5 md:align-middle', product.byWarehouse.length === 0 && 'hidden md:table-cell')}>
          <span className="flex flex-wrap gap-1.5">
            {product.byWarehouse.map((entry) => (
              <span key={entry.warehouseId} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs', entry.quantity > 0 ? 'bg-muted text-foreground' : 'bg-danger-soft text-danger')}>
                {entry.warehouseName}
                <span className="font-semibold tabular-nums">{formatUnits(entry.quantity)}</span>
              </span>
            ))}
            {product.byWarehouse.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
          </span>
        </td>
      )}
      <td role="cell" className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1 md:table-cell md:px-3 md:py-2.5 md:align-middle">
        <StatusBadge tone={badge.tone}>{state === 'out' && scope ? 'Sin stock aquí' : badge.label}</StatusBadge>
        {product.minStock > 0 && (
          <span className="text-xs text-muted-foreground md:mt-1 md:block">
            Mín. {formatUnits(product.minStock)}
            {product.state !== 'ok' && missing > 0 ? ` · faltan ${formatUnits(missing)}` : ''}
          </span>
        )}
      </td>
      {canSeeCosts && (
        <td role="cell" className="text-xs text-muted-foreground tabular-nums md:px-3 md:py-2.5 md:text-right md:align-middle md:text-sm md:text-foreground">
          <span className="md:hidden">PMP </span>
          {formatCurrency(product.pmp)}
        </td>
      )}
      {canSeeCosts && (
        <td role="cell" className="text-right text-xs font-medium tabular-nums text-foreground md:px-3 md:py-2.5 md:align-middle md:text-sm">
          <span className="font-normal text-muted-foreground md:hidden">Valorizado </span>
          {formatCurrency(valuedIn(product, scope))}
        </td>
      )}
      <td role="cell" className="hidden text-muted-foreground md:table-cell md:px-3 md:py-2.5 md:align-middle">
        <ChevronRight className="size-4" aria-hidden="true" />
      </td>
    </tr>
  );
}
