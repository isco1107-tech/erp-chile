'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { assignSpendingToLineAction, listUnassignedSpendingAction } from '@/modules/budgets/actions/budgets.actions';
import type { UnassignedSpendingItem } from '@/modules/budgets/services/budgets.service';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';

const dateFormat: Intl.DateTimeFormatOptions = { timeZone: 'America/Santiago' };

interface Props {
  budgetId: string;
  lines: Array<{ id: string; category: string }>;
  onAssigned: () => Promise<void>;
}

/**
 * Gastos del período que no tienen línea (pagados antes de usar Presupuestos o
 * sin elegirla al pagar): se cargan aquí a una línea, uno por uno.
 */
export default function UnassignedSpendingPanel({ budgetId, lines, onAssigned }: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const [items, setItems] = useState<UnassignedSpendingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listUnassignedSpendingAction(budgetId);
    if (result.success) {
      setItems(result.data);
      setError(null);
    } else {
      setError(result.error);
    }
  }, [budgetId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function assign(item: UnassignedSpendingItem) {
    const key = `${item.kind}:${item.id}`;
    const budgetLineId = choice[key];
    if (!budgetLineId) {
      toast.error('Elige la línea a la que se carga este gasto');
      return;
    }
    setBusyId(key);
    try {
      const result = await assignSpendingToLineAction(budgetId, { kind: item.kind, id: item.id, budgetLineId });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Gasto cargado');
      await Promise.all([load(), onAssigned()]);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-3 border-t border-border pt-5">
      <div>
        <h3 className="text-base font-semibold">Gastos del período sin línea</h3>
        <p className="text-xs text-muted-foreground">
          Pagos a proveedor (también los de nóminas y cheques), de honorarios y rendiciones reembolsadas dentro de las fechas
          del presupuesto que todavía no se cargaron a ninguna línea. Un pago se carga junto con sus reversas.
        </p>
      </div>

      {error ? (
        <EmptyState
          className="rounded-xl border border-dashed border-border py-8"
          title="No se pudieron traer los gastos del período"
          description={error}
          actionLabel="Reintentar"
          onAction={() => void load()}
        />
      ) : items === null ? (
        <p className="text-xs text-muted-foreground" role="status">
          Buscando gastos del período…
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-border py-8"
          title="Todo cargado"
          description="No quedan gastos del período sin línea de presupuesto."
        />
      ) : lines.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-border py-8"
          title={`${items.length} ${items.length === 1 ? 'gasto' : 'gastos'} del período sin línea`}
          description="Agrega una línea al presupuesto para poder cargarlos."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Fecha</th>
                <th className="px-3 py-2 text-left font-medium">Gasto</th>
                <th className="px-3 py-2 text-right font-medium">Monto</th>
                <th className="px-3 py-2 text-left font-medium">Cargar a</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const key = `${item.kind}:${item.id}`;
                return (
                  <tr key={key} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-2">{new Date(item.date).toLocaleDateString('es-CL', dateFormat)}</td>
                    <td className="px-3 py-2">
                      <p>{item.description}</p>
                      {item.reversedAmount > 0 && (
                        <p className="text-xs text-muted-foreground">Incluye reversa por {formatCurrency(item.reversedAmount)}</p>
                      )}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2 text-right ${item.amount < 0 ? 'text-destructive' : ''}`}>
                      {formatCurrency(item.amount)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex min-w-56 items-center gap-2">
                        <select
                          aria-label={`Línea para ${item.description}`}
                          className={nativeSelectClass}
                          value={choice[key] ?? ''}
                          onChange={(e) => setChoice((current) => ({ ...current, [key]: e.target.value }))}
                        >
                          <option value="">Elegir línea…</option>
                          {lines.map((line) => (
                            <option key={line.id} value={line.id}>{line.category}</option>
                          ))}
                        </select>
                        <Button type="button" size="sm" variant="outline" disabled={busyId === key} onClick={() => void assign(item)}>
                          {busyId === key ? 'Cargando…' : 'Cargar'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
