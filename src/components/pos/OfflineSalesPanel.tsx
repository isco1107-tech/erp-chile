'use client';

import { CloudOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import type { OfflineSale } from '@/lib/pos/offline-sales';

interface Props {
  shiftId: string;
  /** Sin conexión ahora (el navegador lo dice o el servidor no responde). */
  offline: boolean;
  syncing: boolean;
  /** Ventas de este turno aún sin subir. */
  pending: { count: number; total: number; cash: number };
  /** Con problema, o de otro turno de este equipo. */
  review: OfflineSale[];
  onSync: () => void;
  onRetry: (id: string) => void;
  onRetryAll: () => void;
  onDiscard: (sale: OfflineSale) => void;
}

function when(ms: number): string {
  return new Date(ms).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/**
 * Estado de las ventas cobradas sin conexión de este equipo (ADR 0022): cuántas
 * faltan por registrar y las que necesitan que alguien las mire. Una venta con
 * problema nunca se borra sola: el dinero ya entró al cajón.
 */
export default function OfflineSalesPanel({ shiftId, offline, syncing, pending, review, onSync, onRetry, onRetryAll, onDiscard }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  if (!offline && pending.count === 0 && review.length === 0) return null;
  const conflicts = review.filter((sale) => sale.status === 'CONFLICT' && sale.shiftId === shiftId);

  return (
    <section aria-label="Ventas sin conexión" className="space-y-3 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
      {offline ? (
        <p role="alert" className="flex items-start gap-2 font-medium">
          <CloudOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Sin conexión: puedes seguir vendiendo con el catálogo cargado. Cada venta se guarda en este equipo y se registra sola, con su boleta, al volver la conexión. No cierres ni recargues esta pantalla. El fiado, los cobros de deuda y el club esperan a la conexión.
        </p>
      ) : null}
      {pending.count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p aria-live="polite">
            {syncing ? 'Registrando ' : ''}
            {pending.count} {pending.count === 1 ? 'venta sin conexión' : 'ventas sin conexión'} por {formatCurrency(pending.total)}
            {pending.cash > 0 ? ` (${formatCurrency(pending.cash)} en efectivo)` : ''} {syncing ? '…' : 'aún sin registrar: todavía no suman al arqueo.'}
          </p>
          {!offline && (
            <Button type="button" size="sm" variant="outline" disabled={syncing} onClick={onSync}>
              <RefreshCw className="mr-1 size-4" aria-hidden="true" /> Registrar ahora
            </Button>
          )}
        </div>
      )}
      {review.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Ventas sin conexión por revisar ({review.length})</p>
            {conflicts.length > 1 && !offline && (
              <Button type="button" size="sm" variant="outline" disabled={syncing} onClick={onRetryAll}>Reintentar todas</Button>
            )}
          </div>
          <ul className="divide-y divide-warning/20 rounded-lg bg-card/60 text-foreground">
            {review.map((sale) => (
              <li key={sale.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {when(sale.capturedAt)} · {formatCurrency(sale.total)} · {sale.methodLabel}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {sale.customerLabel} · {sale.lines.map((line) => `${line.quantity} × ${line.name}`).join(', ')}
                  </p>
                  {sale.shiftId !== shiftId ? (
                    <p className="text-xs text-warning">Se cobró en otro turno de este equipo: registrarla aquí suma lo cobrado al arqueo de este turno.</p>
                  ) : sale.error ? (
                    <p className="text-xs text-destructive">{sale.error}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={syncing || offline} onClick={() => onRetry(sale.id)}>
                    {sale.shiftId !== shiftId ? 'Registrar en este turno' : 'Reintentar'}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={syncing || offline} onClick={() => onDiscard(sale)}>Descartar</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
