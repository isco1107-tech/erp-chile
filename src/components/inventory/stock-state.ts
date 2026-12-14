import type { Tone } from '@/components/ui/tone';
import type { StockState } from '@/lib/inventory/stock-overview';

/** Cómo se ve cada estado del stock en Inventario (tabla, tarjetas y kardex). */
export const STOCK_STATE_BADGE: Record<StockState, { label: string; tone: Tone }> = {
  out: { label: 'Sin stock', tone: 'danger' },
  low: { label: 'Bajo mínimo', tone: 'warning' },
  ok: { label: 'Con stock', tone: 'success' },
};

/** Color de la barra de nivel de cada estado. */
export const STOCK_STATE_BAR: Record<StockState, string> = {
  out: 'bg-danger',
  low: 'bg-warning',
  ok: 'bg-success',
};
