'use client';

import { useState } from 'react';
import { History } from 'lucide-react';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { priceVariationBps } from '@/lib/inventory/price-history';
import { getPriceHistoryAction } from '@/modules/inventory/actions/price-history.actions';
import type { PriceHistoryRow } from '@/modules/inventory/services/price-history.service';

const DATE_FORMAT = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' });

function variationLabel(bps: number | null): string | null {
  if (bps === null) return null;
  const percent = bps / 100;
  return `${percent > 0 ? '+' : ''}${percent.toLocaleString('es-CL', { maximumFractionDigits: 1 })} %`;
}

/**
 * Historial del precio de lista dentro de la ficha del producto. Se carga al
 * abrirlo (no al abrir la ficha) y muestra el bruto, que es el de la etiqueta.
 */
export default function ProductPriceHistory({ productId }: { productId: string }) {
  const { formatBase: formatCurrency } = useMoney();
  const [rows, setRows] = useState<PriceHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (rows !== null) return;
    const result = await getPriceHistoryAction(productId);
    if (result.success) setRows(result.data);
    else setError(result.error);
  }

  return (
    <details className="rounded-lg border border-border" onToggle={(event) => event.currentTarget.open && load()}>
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
        <History className="size-4 text-muted-foreground" aria-hidden="true" /> Historial de precios
      </summary>
      <div className="border-t border-border px-3 py-2">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!error && rows === null && <p className="text-sm text-muted-foreground">Cargando…</p>}
        {rows !== null && rows.length === 0 && (
          <p className="text-sm text-muted-foreground">Sin cambios de precio registrados. El historial parte con el próximo cambio.</p>
        )}
        {rows !== null && rows.length > 0 && (
          <ul className="divide-y divide-border text-sm" data-testid="price-history">
            {rows.map((row) => {
              const variation = variationLabel(priceVariationBps(row));
              return (
                <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
                  <span className="tabular-nums">
                    <span className="text-muted-foreground line-through">{formatCurrency(row.previousGrossPrice)}</span>{' '}
                    → <span className="font-medium">{formatCurrency(row.grossPrice)}</span>
                    {variation && <span className="ml-2 text-xs text-muted-foreground">{variation}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {DATE_FORMAT.format(new Date(row.createdAt))}
                    {row.userName ? ` · ${row.userName}` : ''}
                    {row.labelPrintedAt ? ' · etiqueta impresa' : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </details>
  );
}
