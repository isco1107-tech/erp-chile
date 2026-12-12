'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { CLP_DENOMINATIONS, parsePieceCount, sumDenominations } from '@/lib/pos/cash';

/**
 * Arqueo por billetes y monedas: el cajero cuenta cuántas piezas hay de cada
 * valor y el total se calcula solo (como en la planilla de arqueo en papel).
 * Solo propone el total: «Usar este total» lo copia al campo de efectivo
 * contado, que sigue siendo lo único que se envía al cerrar.
 */
export default function DenominationCounter({ onUse }: { onUse: (total: number) => void }) {
  const { formatBase: formatCurrency } = useMoney();
  const [raw, setRaw] = useState<Record<number, string>>({});
  const counts: Record<number, number> = {};
  let invalid = false;
  for (const value of CLP_DENOMINATIONS) {
    const pieces = parsePieceCount(raw[value] ?? '');
    if (pieces === null) invalid = true;
    else counts[value] = pieces;
  }
  const total = sumDenominations(counts);

  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Contar por billetes y monedas</summary>
      <div className="mt-2 grid max-w-md gap-2">
        {CLP_DENOMINATIONS.map((value) => {
          const pieces = parsePieceCount(raw[value] ?? '');
          return (
            <label key={value} className="grid grid-cols-[5rem_auto_6rem_minmax(0,1fr)] items-center gap-2 text-sm">
              <span className="font-medium tabular-nums">{formatCurrency(value)}</span>
              <span className="text-muted-foreground">×</span>
              <Input
                inputMode="numeric"
                autoComplete="off"
                aria-label={`Cantidad de ${value >= 1000 ? 'billetes' : 'monedas'} de ${formatCurrency(value)}`}
                aria-invalid={pieces === null || undefined}
                className="h-10 text-right tabular-nums"
                value={raw[value] ?? ''}
                onChange={(event) => setRaw((previous) => ({ ...previous, [value]: event.target.value.replace(/\D/g, '').slice(0, 5) }))}
              />
              <span className="text-right tabular-nums text-muted-foreground">{pieces ? formatCurrency(value * pieces) : '—'}</span>
            </label>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-sm">Total contado: <strong className="text-lg tabular-nums" data-testid="denomination-total">{formatCurrency(total)}</strong></p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setRaw({})}>Limpiar</Button>
          <Button type="button" size="sm" disabled={invalid} onClick={() => onUse(total)}>Usar este total</Button>
        </div>
      </div>
    </details>
  );
}
