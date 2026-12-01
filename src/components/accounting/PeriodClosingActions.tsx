'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Lock, LockOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-provider';
import { textareaClass } from '@/components/ui/field-classes';
import { closeAccountingPeriodAction, reopenAccountingPeriodAction } from '@/modules/accounting/actions/period-closing.actions';

interface PeriodProps {
  year: number;
  month: number;
  label: string;
}

/** Botón "Cerrar <mes>": pide confirmación y llama a la acción del servidor. */
export function ClosePeriodButton({ year, month, label }: PeriodProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();

  async function handleClose() {
    const ok = await confirm({
      title: `¿Cerrar ${label}?`,
      description:
        'Desde ahora ese mes no admitirá asientos nuevos: una venta, compra o pago fechado en él será rechazado. Su F29 queda congelado con la tasa de PPM de hoy. Solo se puede deshacer reabriendo el mes.',
      confirmLabel: `Cerrar ${label}`,
      destructive: false,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await closeAccountingPeriodAction({ year, month });
      if (result.success) {
        toast.success(result.message ?? 'Mes cerrado');
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Button type="button" onClick={handleClose} disabled={pending}>
      <Lock aria-hidden="true" />
      {pending ? 'Cerrando…' : `Cerrar ${label}`}
    </Button>
  );
}

/** "Reabrir": pide un motivo (queda en la bitácora) antes de reabrir el último mes cerrado. */
export function ReopenPeriodForm({ year, month, label }: PeriodProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <LockOpen aria-hidden="true" />
        Reabrir
      </Button>
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await reopenAccountingPeriodAction({ year, month, reason });
      if (result.success) {
        toast.success(result.message ?? 'Mes reabierto');
        setOpen(false);
        setReason('');
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-2 text-left">
      <label className="space-y-1 text-sm font-medium" htmlFor={`reopen-${year}-${month}`}>
        ¿Por qué reabres {label}?
        <textarea
          id={`reopen-${year}-${month}`}
          required
          minLength={5}
          maxLength={500}
          rows={2}
          className={textareaClass}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Si ya declaraste el F29 de este mes, cualquier cambio deberá ir en una declaración rectificatoria. Al reabrir, su F29 vuelve a
        calcularse con los documentos y la tasa de PPM de hoy.
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? 'Reabriendo…' : 'Reabrir mes'}
        </Button>
      </div>
    </form>
  );
}
