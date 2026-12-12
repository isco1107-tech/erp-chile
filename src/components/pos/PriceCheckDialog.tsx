'use client';

import { useMemo, useState } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { formatQuantity } from '@/lib/pos/cart';
import { resolveScan, searchProducts } from '@/lib/pos/scan';
import type { ScaleLabelFormat } from '@/lib/pos/scale-label';
import type { PosProduct } from '@/modules/pos/services/pos.service';

interface Props {
  open: boolean;
  products: PosProduct[];
  scaleLabelFormat: ScaleLabelFormat | null;
  quickIds: readonly string[];
  onToggleQuick: (productId: string) => void;
  onAdd: (product: PosProduct) => void;
  onClose: () => void;
}

/**
 * Consulta de precio (F3): el cliente pregunta «¿cuánto vale esto?» y el
 * cajero escanea sin tocar la venta en curso. Muestra precio, stock de la
 * bodega de esta caja y los empaques; agregarlo a la venta es opcional.
 */
export default function PriceCheckDialog({ open, products, scaleLabelFormat, quickIds, onToggleQuick, onAdd, onClose }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<PosProduct | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const matches = useMemo(() => (picked ? [] : searchProducts(products, query)), [products, query, picked]);

  function close() {
    setQuery('');
    setPicked(null);
    setProblem(null);
    onClose();
  }

  function lookup() {
    const text = query.trim();
    if (!text) return;
    const resolution = resolveScan(products, text, matches, scaleLabelFormat);
    if (resolution.kind === 'none') {
      setPicked(null);
      setProblem(resolution.scaleProblem ?? `Sin resultados para "${text}"`);
      return;
    }
    setProblem(null);
    setPicked(resolution.product);
  }

  const pinned = picked ? quickIds.includes(picked.id) : false;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="theme-saas-light max-w-lg">
        <DialogHeader>
          <DialogTitle>Consultar precio</DialogTitle>
          <DialogDescription>Escanea o busca un producto. La venta en curso no cambia.</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          autoComplete="off"
          aria-label="Código de barras, SKU o nombre"
          placeholder="Código de barras, SKU o nombre"
          className="h-12 text-lg"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setPicked(null); setProblem(null); }}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); lookup(); } }}
        />
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {!picked && matches.length > 0 && (
          <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {matches.map((product) => (
              <li key={product.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => { setPicked(product); setProblem(null); }}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]"><span className="font-medium">{product.sku}</span> — {product.name}</span>
                  <span className="shrink-0 font-medium tabular-nums">{formatCurrency(product.grossPrice)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {picked && (
          <section aria-live="polite" className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
            <div>
              <p className="text-lg font-semibold [overflow-wrap:anywhere]">{picked.name}</p>
              <p className="text-xs text-muted-foreground">SKU {picked.sku}{picked.barcode ? ` · ${picked.barcode}` : ''}{picked.isExempt ? ' · exento de IVA' : ''}</p>
            </div>
            <p className="text-4xl font-semibold tracking-tight tabular-nums" data-testid="price-check-price">{formatCurrency(picked.grossPrice)}</p>
            <p className={`text-sm ${picked.isTrackable && picked.stock <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
              {picked.isTrackable ? `Stock en esta bodega: ${formatQuantity(picked.stock)}` : 'No controla stock'}
            </p>
            {picked.packagings.length > 0 && (
              <ul className="text-sm text-muted-foreground">
                {picked.packagings.map((pack) => (
                  <li key={pack.barcode}>{pack.name}: {formatQuantity(pack.factor)} unidades · {formatCurrency(Math.round(picked.grossPrice * pack.factor))}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => { onAdd(picked); close(); }}>Agregar a la venta</Button>
              <Button type="button" variant="outline" onClick={() => onToggleQuick(picked.id)}>
                {pinned ? <PinOff className="mr-1.5 size-4" aria-hidden="true" /> : <Pin className="mr-1.5 size-4" aria-hidden="true" />}
                {pinned ? 'Quitar de rápidos' : 'Fijar como rápido'}
              </Button>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
