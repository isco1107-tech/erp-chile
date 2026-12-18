'use client';

import { CheckCircle2, CloudOff, Printer, Unlock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { cn } from '@/lib/utils';

export interface CompletedSale {
  folio: number | null;
  total: number;
  methodLabel: string;
  /** Detalle cuando se pagó con varios medios (vacío con un solo medio). */
  parts?: { label: string; amount: number }[];
  isCash: boolean;
  received: number;
  change: number;
  /** Puntos del club que sumó esta venta (`null` = el cliente no es socio). */
  loyalty?: { points: number; balance: number } | null;
  /** Cobrada sin conexión: guardada en el equipo, se registra (y recibe folio) al volver la conexión. */
  offline?: boolean;
}

interface Props {
  sale: CompletedSale;
  /** Mensaje del cajón/impresora si algo falló (la venta ya está cobrada y emitida). */
  hardwareProblem: string | null;
  canOpenDrawer: boolean;
  onOpenDrawer: () => void;
  onPrint: () => void;
  onNewSale: () => void;
}

/**
 * Lo que queda a la vista tras cobrar: el vuelto, enorme, hasta que el cajero
 * empiece la próxima venta. No bloquea: escanear el siguiente producto la cierra.
 */
export default function SaleDone({ sale, hardwareProblem, canOpenDrawer, onOpenDrawer, onPrint, onNewSale }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const Icon = sale.offline ? CloudOff : CheckCircle2;
  return (
    <section aria-label="Venta completada" className={cn('overflow-hidden rounded-2xl border bg-card shadow-card', sale.offline ? 'border-warning/40' : 'border-success/40')}>
      <div className={cn('flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-3', sale.offline ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success')}>
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          <h2 className="text-base font-semibold [overflow-wrap:anywhere]">{sale.offline ? 'Venta guardada sin conexión' : `Venta completada · Boleta #${sale.folio ?? '—'}`}</h2>
        </div>
        <span className="rounded-full bg-card/80 px-2.5 py-0.5 text-sm font-medium tabular-nums">{sale.methodLabel} · {formatCurrency(sale.total)}</span>
      </div>

      <div className="space-y-3 p-5">
        {sale.parts && sale.parts.length > 1 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Medios de pago">
            {sale.parts.map((part, index) => (
              <li key={`${part.label}-${index}`} className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium tabular-nums">
                {part.label} {formatCurrency(part.amount)}
              </li>
            ))}
          </ul>
        )}
        {sale.isCash ? (
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-xl bg-muted/50 px-4 py-3">
            <p className="text-sm text-muted-foreground">
              Recibido <span className="block text-xl font-semibold text-foreground tabular-nums">{formatCurrency(sale.received)}</span>
            </p>
            <p className="text-right">
              <span className="block text-sm font-semibold tracking-wide text-success uppercase">Vuelto</span>
              <span className="block text-5xl font-bold tracking-tight text-foreground tabular-nums [overflow-wrap:anywhere] sm:text-6xl" aria-live="polite">{formatCurrency(sale.change)}</span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Pago registrado. No hay vuelto que entregar.</p>
        )}
        {sale.offline && (
          <p className="text-sm text-warning">Se registra sola, con su boleta, cuando vuelva la conexión. No cierres ni recargues esta pantalla mientras tanto.</p>
        )}
        {sale.loyalty && (
          <p className="text-sm font-medium text-foreground" data-testid="pos-club-earned">
            Club: sumó {sale.loyalty.points.toLocaleString('es-CL')} {sale.loyalty.points === 1 ? 'punto' : 'puntos'} · saldo {sale.loyalty.balance.toLocaleString('es-CL')}
          </p>
        )}
        {hardwareProblem && (
          <p role="alert" className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm font-medium text-warning">
            {hardwareProblem}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {canOpenDrawer && (
            <Button type="button" variant="outline" className="h-10" onClick={onOpenDrawer}>
              <Unlock className="size-4" aria-hidden="true" /> Abrir cajón
            </Button>
          )}
          <Button type="button" variant="outline" className="h-10" onClick={onPrint}>
            <Printer className="size-4" aria-hidden="true" /> {sale.offline ? 'Imprimir comprobante provisorio' : `Imprimir boleta #${sale.folio ?? '—'}`}
          </Button>
          <Button type="button" className="h-10 px-4" onClick={onNewSale}>Nueva venta</Button>
        </div>
      </div>
    </section>
  );
}
