'use client';

import Link from 'next/link';
import type { InventoryMovement, Warehouse } from '@prisma/client';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Camera, History, PackagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import ProductThumb from '@/components/pos/ProductThumb';
import { TAX_GLOSSARY } from '@/lib/chile/glossary';
import { formatUnits, quantityIn, unitShort, type ProductStock } from '@/lib/inventory/stock-overview';
import { cn } from '@/lib/utils';
import type { KardexRow } from '@/modules/inventory/services/stock.service';
import { STOCK_STATE_BADGE } from './stock-state';

export const MOVEMENT_LABELS: Record<InventoryMovement['type'], string> = {
  PURCHASE_IN: 'Entrada por Compra',
  ADJUSTMENT_IN: 'Entrada por Ajuste',
  SALE_OUT: 'Salida por Venta',
  ADJUSTMENT_OUT: 'Salida por Ajuste',
  TRANSFER: 'Transferencia',
};

/** El kardex trae los últimos 100 movimientos de la bodega (`listMovements`). */
const KARDEX_LIMIT = 100;

function when(value: Date | string): string {
  return new Date(value).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface Props {
  product: ProductStock | null;
  warehouses: Warehouse[];
  /** Bodega del kardex: con varias, una a la vez (el saldo corre por bodega). */
  warehouseId: string;
  onWarehouseChange: (warehouseId: string) => void;
  movements: KardexRow[];
  loading: boolean;
  canSeeCosts: boolean;
  canWrite: boolean;
  formatCurrency: (amount: number) => string;
  onAdjust: () => void;
  onClose: () => void;
}

/**
 * Kardex de un producto en un panel lateral: existencias por bodega, qué
 * entró y salió (con su saldo antes → después) y quién lo hizo. Costo y PMP
 * solo para quien puede ver costos.
 */
export default function KardexDrawer({ product, warehouses, warehouseId, onWarehouseChange, movements, loading, canSeeCosts, canWrite, formatCurrency, onAdjust, onClose }: Props) {
  const multi = warehouses.length > 1;
  const inflow = movements.reduce((sum, movement) => sum + Math.max(movement.newStock - movement.previousStock, 0), 0);
  const outflow = movements.reduce((sum, movement) => sum + Math.max(movement.previousStock - movement.newStock, 0), 0);
  const badge = product ? STOCK_STATE_BADGE[product.state] : null;
  const unit = product ? unitShort(product.unit) : 'un';

  return (
    <Dialog open={product !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="top-0 right-0 left-auto flex h-dvh max-h-dvh w-full max-w-xl translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 data-[ending-style]:translate-x-full data-[ending-style]:scale-100 data-[starting-style]:translate-x-full data-[starting-style]:scale-100 motion-safe:transition-[translate,opacity] sm:w-full sm:rounded-l-2xl sm:p-0"
      >
        {product && (
          <>
            <DialogHeader className="mb-0 shrink-0 gap-3 border-b border-border p-5 pr-14">
              <div className="flex items-start gap-3">
                <ProductThumb id={product.productId} name={product.name} imageUrl={product.imageUrl} className="size-14 rounded-xl" textClassName="text-base" />
                <div className="min-w-0 flex-1">
                  <DialogTitle className="[overflow-wrap:anywhere]">Kardex — {product.name}</DialogTitle>
                  <DialogDescription>
                    {product.sku}
                    {product.brand ? ` · ${product.brand}` : ''}
                    {product.categoryName ? ` · ${product.categoryName}` : ''}
                  </DialogDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-muted px-3 py-1 text-sm font-semibold tabular-nums text-foreground">
                  {formatUnits(product.total)} {unit} en total
                </span>
                {badge && <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
                {product.minStock > 0 && <span className="text-xs text-muted-foreground">Mínimo {formatUnits(product.minStock)} {unit}</span>}
                {canSeeCosts && product.pmp > 0 && (
                  <span className="text-xs text-muted-foreground">
                    PMP {formatCurrency(product.pmp)}
                    <InfoTooltip text={TAX_GLOSSARY.pmp} />
                  </span>
                )}
              </div>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
              {multi && (
                <section aria-labelledby="kardex-warehouses-title" className="space-y-2">
                  <h3 id="kardex-warehouses-title" className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Bodega del kardex
                  </h3>
                  <div role="group" aria-label="Bodega del kardex" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {warehouses.map((warehouse) => {
                      const selected = warehouse.id === warehouseId;
                      const quantity = quantityIn(product, warehouse.id);
                      return (
                        <button
                          key={warehouse.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onWarehouseChange(warehouse.id)}
                          className={cn(
                            'flex min-h-14 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                            selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted/60',
                          )}
                        >
                          <span className="w-full truncate text-sm font-medium">{warehouse.name}</span>
                          <span className={cn('text-xs tabular-nums', selected ? 'text-primary-foreground/80' : quantity <= 0 ? 'text-danger' : 'text-muted-foreground')}>
                            {formatUnits(quantity)} {unit}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section aria-labelledby="kardex-moves-title" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 id="kardex-moves-title" className="text-sm font-semibold text-foreground">Movimientos</h3>
                    <p className="text-xs text-muted-foreground">
                      {movements.length >= KARDEX_LIMIT ? `Los últimos ${KARDEX_LIMIT}` : movements.length === 1 ? '1 movimiento' : `${movements.length} movimientos`}, del más reciente al más antiguo.
                    </p>
                  </div>
                  {!loading && movements.length > 0 && (
                    <dl className="flex gap-3 text-xs">
                      <div className="rounded-lg bg-success-soft px-2.5 py-1 text-success">
                        <dt className="sr-only">Entradas</dt>
                        <dd className="tabular-nums">+{formatUnits(inflow)} entradas</dd>
                      </div>
                      <div className="rounded-lg bg-danger-soft px-2.5 py-1 text-danger">
                        <dt className="sr-only">Salidas</dt>
                        <dd className="tabular-nums">−{formatUnits(outflow)} salidas</dd>
                      </div>
                    </dl>
                  )}
                </div>

                {loading ? (
                  <div className="space-y-2" aria-busy="true">
                    {Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-20 rounded-xl" />)}
                  </div>
                ) : movements.length === 0 ? (
                  <EmptyState icon={<History className="size-10 text-muted-foreground/50" aria-hidden="true" />} title="Sin movimientos registrados" description={multi ? 'Este producto todavía no tiene entradas ni salidas en esta bodega.' : 'Este producto todavía no tiene entradas ni salidas de kardex.'} className="py-8" />
                ) : (
                  <ol className="space-y-2">
                    {movements.map((movement) => {
                      const delta = movement.newStock - movement.previousStock;
                      const incoming = delta > 0;
                      const Icon = movement.type === 'TRANSFER' ? ArrowLeftRight : incoming ? ArrowDownLeft : ArrowUpRight;
                      const photo = movement.evidenceUrl && /^https:\/\//i.test(movement.evidenceUrl) ? movement.evidenceUrl : null;
                      return (
                        <li key={movement.id} className="flex gap-3 rounded-xl border border-border bg-card p-3">
                          <span aria-hidden="true" className={cn('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full', incoming ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
                            <Icon className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm font-medium text-foreground">
                                {MOVEMENT_LABELS[movement.type]}
                                {movement.reasonLabel && <span className="font-normal text-muted-foreground"> · {movement.reasonLabel}</span>}
                              </p>
                              <p className={cn('shrink-0 text-sm font-semibold tabular-nums', incoming ? 'text-success' : 'text-danger')}>
                                {incoming ? '+' : '−'}
                                {formatUnits(Math.abs(delta) || movement.quantity)} {unit}
                              </p>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {when(movement.createdAt)}
                              {movement.operator ? ` · ${movement.operator}` : ''}
                              {movement.supplier ? ` · ${movement.supplier}` : ''}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              Stock {formatUnits(movement.previousStock)} → <span className="font-medium text-foreground">{formatUnits(movement.newStock)}</span>
                              {canSeeCosts && (
                                <>
                                  {' · '}Costo unit. {formatCurrency(movement.unitCost)}
                                  {' · '}PMP {formatCurrency(movement.previousPmp)} → {formatCurrency(movement.newPmp)}
                                </>
                              )}
                            </p>
                            {(movement.reference || photo) && (
                              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                {movement.reference && <span className="rounded-md bg-muted px-1.5 py-0.5 font-medium text-foreground [overflow-wrap:anywhere]">{movement.reference}</span>}
                                {photo && (
                                  <a href={photo} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
                                    <Camera className="size-3.5" aria-hidden="true" /> Ver foto
                                  </a>
                                )}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/30 p-4">
              <Link
                href={`/dashboard/inventory/movements?${new URLSearchParams(warehouseId ? { bodega: warehouseId, q: product.sku } : { q: product.sku }).toString()}`}
                className="mr-auto inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-foreground/80 hover:bg-muted"
              >
                <History className="size-4" aria-hidden="true" /> Movimientos de la bodega
              </Link>
              {canWrite && (
                <Button type="button" onClick={onAdjust}>
                  <PackagePlus className="size-4" aria-hidden="true" /> Registrar ajuste
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
