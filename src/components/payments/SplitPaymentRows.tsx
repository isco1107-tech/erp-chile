'use client';

import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MAX_SPLIT_PARTS } from '@/lib/payments/split';

const selectClass =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30';

/** Una parte extra de un pago con varios medios, tal como se escribe en pantalla. */
export interface SplitRow<M extends string> {
  amount: string;
  method: M;
  reference: string;
}

/** Monto escrito → entero (solo dígitos, como CLP). 0 si no hay nada válido. */
export function splitRowAmount(raw: string): number {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  return digits ? Number(digits) : 0;
}

interface Props<M extends string> {
  /** Partes además de la principal (el formulario de siempre es la primera). */
  rows: SplitRow<M>[];
  onChange: (rows: SplitRow<M>[]) => void;
  methods: readonly M[];
  labels: Record<M, string>;
  defaultMethod: M;
  disabled?: boolean;
  /** Cuántas partes ya tiene el formulario sin contar estas (normalmente 1). */
  baseParts?: number;
}

/**
 * Filas para pagar una deuda con dos o más medios. La primera parte es el
 * formulario de siempre; aquí se agregan las demás (monto, medio y N° de
 * comprobante). La pantalla que la usa suma las partes y las manda juntas.
 */
export default function SplitPaymentRows<M extends string>({ rows, onChange, methods, labels, defaultMethod, disabled, baseParts = 1 }: Props<M>) {
  const update = (index: number, patch: Partial<SplitRow<M>>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const canAdd = rows.length + baseParts < MAX_SPLIT_PARTS;
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border border-dashed border-border p-2">
          <div className="min-w-0">
            <label htmlFor={`split-amount-${index}`} className="text-xs text-muted-foreground">Monto medio {index + baseParts + 1}</label>
            <Input
              id={`split-amount-${index}`}
              inputMode="numeric"
              autoComplete="off"
              disabled={disabled}
              value={row.amount ? splitRowAmount(row.amount).toLocaleString('es-CL') : ''}
              onChange={(event) => update(index, { amount: event.target.value.replace(/\D/g, '') })}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor={`split-method-${index}`} className="text-xs text-muted-foreground">Medio</label>
            <select id={`split-method-${index}`} className={selectClass} disabled={disabled} value={row.method} onChange={(event) => update(index, { method: event.target.value as M })}>
              {methods.map((method) => <option key={method} value={method}>{labels[method]}</option>)}
            </select>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label={`Quitar el medio ${index + baseParts + 1}`} disabled={disabled} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
            <X className="size-4" aria-hidden="true" />
          </Button>
          <div className="col-span-3 min-w-0">
            <label htmlFor={`split-reference-${index}`} className="text-xs text-muted-foreground">N° comprobante (opcional)</label>
            <Input id={`split-reference-${index}`} maxLength={60} disabled={disabled} value={row.reference} onChange={(event) => update(index, { reference: event.target.value })} />
          </div>
        </div>
      ))}
      {canAdd && (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange([...rows, { amount: '', method: defaultMethod, reference: '' }])}>
          <Plus className="mr-1 size-4" aria-hidden="true" /> Agregar otro medio de pago
        </Button>
      )}
    </div>
  );
}
