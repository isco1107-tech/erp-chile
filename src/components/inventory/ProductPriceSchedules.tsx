'use client';

import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { useConfirm } from '@/components/ui/confirm-provider';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { calculateGrossPrice } from '@/lib/chile/tax';
import { santiagoDateParts } from '@/lib/chile/timezone';
import {
  cancelPriceScheduleAction,
  createPriceScheduleAction,
  listPriceSchedulesAction,
} from '@/modules/inventory/actions/price-schedule.actions';
import type { PriceScheduleRow } from '@/modules/inventory/services/price-schedule.service';

const DAY_FORMAT = new Intl.DateTimeFormat('es-CL', { dateStyle: 'full', timeZone: 'America/Santiago' });

function tomorrowIso(): string {
  const { year, month, day } = santiagoDateParts(new Date());
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

const STATUS_LABEL: Record<PriceScheduleRow['status'], string> = {
  PENDING: 'Programado',
  APPLIED: 'Aplicado',
  CANCELLED: 'Cancelado',
};

/**
 * Cambios de precio programados para un día, dentro de la ficha del producto.
 * Se aplican a la medianoche de Santiago de ese día (cron diario) y quedan en
 * el historial y en la cola de etiquetas como cualquier cambio de precio.
 */
export default function ProductPriceSchedules({ productId, isExempt }: { productId: string; isExempt: boolean }) {
  const { formatBase: formatCurrency, taxRateBps } = useMoney();
  const confirm = useConfirm();
  const [rows, setRows] = useState<PriceScheduleRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [netPrice, setNetPrice] = useState(0);
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);
  const minDate = tomorrowIso();

  async function reload() {
    const result = await listPriceSchedulesAction(productId);
    if (result.success) {
      setRows(result.data);
      setError(null);
    } else setError(result.error);
  }

  async function handleCreate() {
    if (!date) return void toast.error('Elige el día desde el que rige el precio');
    setSaving(true);
    const result = await createPriceScheduleAction({ productId, netPrice, date });
    setSaving(false);
    if (!result.success) return void toast.error(result.error);
    toast.success(result.message ?? 'Cambio de precio programado');
    setDate('');
    await reload();
  }

  async function handleCancel(row: PriceScheduleRow) {
    const ok = await confirm({
      title: 'Cancelar cambio programado',
      description: `El precio de ${formatCurrency(row.netPrice)} neto no se aplicará el ${DAY_FORMAT.format(new Date(row.effectiveAt))}.`,
      confirmLabel: 'Cancelar cambio',
      cancelLabel: 'Volver',
    });
    if (!ok) return;
    const result = await cancelPriceScheduleAction(row.id);
    if (!result.success) return void toast.error(result.error);
    toast.success(result.message ?? 'Cambio programado cancelado');
    await reload();
  }

  const pendingCount = rows?.filter((row) => row.status === 'PENDING').length ?? 0;

  return (
    <details className="rounded-lg border border-border" onToggle={(event) => event.currentTarget.open && rows === null && reload()}>
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
        <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" /> Programar cambio de precio
        {pendingCount > 0 && <span className="text-xs font-normal text-muted-foreground">({pendingCount} pendiente{pendingCount === 1 ? '' : 's'})</span>}
      </summary>
      <div className="space-y-3 border-t border-border px-3 py-3">
        <p className="text-xs text-muted-foreground">
          El nuevo precio rige desde la medianoche del día elegido. Queda en el historial y en la cola de etiquetas.
        </p>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <Label htmlFor="schedule-net-price">Nuevo precio neto</Label>
            <CurrencyInput id="schedule-net-price" value={netPrice} onChange={setNetPrice} />
            <p className="mt-1 text-xs text-muted-foreground">
              {isExempt ? 'Exento' : 'Bruto'}: {formatCurrency(calculateGrossPrice(netPrice, isExempt, taxRateBps))}
            </p>
          </div>
          <div>
            <Label htmlFor="schedule-date">Desde el día</Label>
            <Input id="schedule-date" type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} />
            <p className="mt-1 text-xs text-muted-foreground">&nbsp;</p>
          </div>
          <div className="sm:pb-5">
            <Button type="button" onClick={() => void handleCreate()} disabled={saving}>
              {saving ? 'Programando…' : 'Programar'}
            </Button>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {rows !== null && rows.length > 0 && (
          <ul className="divide-y divide-border text-sm" data-testid="price-schedules">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
                <span>
                  <span className="font-medium tabular-nums">{formatCurrency(row.netPrice)}</span>
                  <span className="text-muted-foreground"> neto · desde el {DAY_FORMAT.format(new Date(row.effectiveAt))}</span>
                </span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {STATUS_LABEL[row.status]}
                  {row.createdByName ? ` · ${row.createdByName}` : ''}
                  {row.status === 'PENDING' && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => void handleCancel(row)}>
                      Cancelar
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
