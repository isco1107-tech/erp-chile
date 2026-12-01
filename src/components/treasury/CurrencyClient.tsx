'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeftRight, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { currencyDecimals, currencyName, formatMoney } from '@/lib/currency/codes';
import { convertAmount, ratePerUnit } from '@/lib/currency/convert';
import { clearManualRateAction, refreshRatesAction, setDisplayCurrencyAction, setManualRateAction } from '@/modules/currency/actions/currency.actions';

interface Props {
  /** Moneda base de la empresa: los tipos de cambio están expresados en ella. */
  base: string;
  rates: Record<string, number>;
  manual: string[];
  providerUpdatedAt: string | null;
  displayCurrency: string;
  canWrite: boolean;
}

function formatRate(value: number): string {
  const digits = value >= 100 ? 2 : value >= 1 ? 3 : 6;
  return new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: digits }).format(value);
}

function parseNumber(raw: string): number {
  // Acepta «1.031,5» y «1031.5».
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  return Number(normalized);
}

export default function CurrencyClient({ base, rates, manual, providerUpdatedAt, displayCurrency, canWrite }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const codes = useMemo(() => [...new Set([base, ...Object.keys(rates)])].sort(), [base, rates]);
  const manualSet = useMemo(() => new Set(manual), [manual]);

  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState(codes.includes('USD') && base !== 'USD' ? 'USD' : codes.find((c) => c !== base) ?? base);
  const [to, setTo] = useState(base);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const converted = convertAmount(parseNumber(amount), from, to, rates);
  const unitRate = convertAmount(1, from, to, rates);
  const visible = codes.filter((code) => code !== base && (`${code} ${currencyName(code)}`).toLowerCase().includes(query.trim().toLowerCase()));

  function run(task: () => Promise<{ success: boolean; error?: string; message?: string }>) {
    startTransition(async () => {
      const result = await task();
      if (result.success) {
        if (result.message) toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.error ?? 'No se pudo completar la acción');
      }
    });
  }

  function saveManual(code: string) {
    const value = parseNumber(draft);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error('Escribe un tipo de cambio mayor que cero');
      return;
    }
    run(async () => {
      const result = await setManualRateAction({ currency: code, ratePerUnit: value });
      if (result.success) setEditing(null);
      return result;
    });
  }

  if (codes.length <= 1) {
    return (
      <EmptyState
        title="Aún no hay tipos de cambio"
        description="Se leen solos cada día. Si recién activaste Multimoneda, pídelos ahora."
        actionLabel={canWrite ? 'Actualizar ahora' : undefined}
        onAction={canWrite ? () => run(refreshRatesAction) : undefined}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="conversor-titulo">
        <h2 id="conversor-titulo" className="text-base font-semibold">Conversor</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto_1fr] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="conv-monto">Monto</Label>
            <Input id="conv-monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conv-desde">De</Label>
            <select id="conv-desde" className={nativeSelectClass} value={from} onChange={(event) => setFrom(event.target.value)}>
              {codes.map((code) => (
                <option key={code} value={code}>{code} · {currencyName(code)}</option>
              ))}
            </select>
          </div>
          <Button type="button" variant="outline" size="icon" aria-label="Invertir monedas" onClick={() => { setFrom(to); setTo(from); }}>
            <ArrowLeftRight className="size-4" aria-hidden="true" />
          </Button>
          <div className="space-y-1.5">
            <Label htmlFor="conv-hacia">A</Label>
            <select id="conv-hacia" className={nativeSelectClass} value={to} onChange={(event) => setTo(event.target.value)}>
              {codes.map((code) => (
                <option key={code} value={code}>{code} · {currencyName(code)}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4 rounded-lg bg-muted/50 p-4" aria-live="polite">
          {converted === null ? (
            <p className="text-sm text-muted-foreground">No hay tipo de cambio para esa combinación.</p>
          ) : (
            <>
              <p className="text-2xl font-semibold tabular-nums">{formatMoney(converted, to)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {formatMoney(parseNumber(amount) || 0, from)} → {to}
                {unitRate !== null && <> · 1 {from} = {new Intl.NumberFormat('es-CL', { maximumFractionDigits: 6 }).format(unitRate)} {to}</>}
              </p>
            </>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="visualizacion-titulo">
        <h2 id="visualizacion-titulo" className="text-base font-semibold">Moneda de visualización</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Los montos de Tesorería se muestran convertidos a la moneda que elijas, con el tipo de cambio de hoy. Es solo una vista: lo que está guardado sigue en {currencyName(base)}.
        </p>
        <div className="mt-3 max-w-sm space-y-1.5">
          <Label htmlFor="display-currency">Ver los montos en</Label>
          <select
            id="display-currency"
            className={nativeSelectClass}
            value={displayCurrency}
            disabled={pending}
            onChange={(event) => run(() => setDisplayCurrencyAction(event.target.value))}
          >
            {codes.map((code) => (
              <option key={code} value={code}>{code} · {currencyName(code)}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="tasas-titulo">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="tasas-titulo" className="text-base font-semibold">Tipos de cambio</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {currencyName(base)} por una unidad de cada moneda.{' '}
              {providerUpdatedAt
                ? `Actualizados por el proveedor el ${new Date(providerUpdatedAt).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' })}.`
                : 'Todavía no se ha leído ninguno.'}{' '}
              Fuente: <a className="underline" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">ExchangeRate-API</a>. Son referenciales: confírmalos con tu banco antes de operar.
            </p>
          </div>
          {canWrite && (
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(refreshRatesAction)}>
              <RefreshCw className="mr-1.5 size-4" aria-hidden="true" />
              Actualizar ahora
            </Button>
          )}
        </div>

        <div className="relative mt-4 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Buscar moneda" placeholder="Buscar moneda…" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" />
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground uppercase">
                <th className="py-2 pr-3 font-medium">Moneda</th>
                <th className="py-2 pr-3 text-right font-medium">Valor de 1 unidad en {base}</th>
                <th className="py-2 pr-3 font-medium">Origen</th>
                {canWrite && <th className="py-2 text-right font-medium">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((code) => {
                const rate = ratePerUnit(code, rates);
                const isManual = manualSet.has(code);
                return (
                  <tr key={code} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-3">
                      <span className="font-medium">{code}</span> <span className="text-muted-foreground">{currencyName(code)}</span>
                      <span className="sr-only"> ({currencyDecimals(code)} decimales)</span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {editing === code ? (
                        <Input aria-label={`Tipo de cambio de ${code}`} inputMode="decimal" value={draft} onChange={(event) => setDraft(event.target.value)} className="ml-auto h-8 w-32 text-right" autoFocus />
                      ) : rate === null ? '—' : formatRate(rate)}
                    </td>
                    <td className="py-2 pr-3"><StatusBadge tone={isManual ? 'warning' : 'neutral'}>{isManual ? 'Fijado por ti' : 'Automático'}</StatusBadge></td>
                    {canWrite && (
                      <td className="py-2 text-right whitespace-nowrap">
                        {editing === code ? (
                          <>
                            <Button type="button" size="sm" disabled={pending} onClick={() => saveManual(code)}>Guardar</Button>{' '}
                            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                          </>
                        ) : (
                          <>
                            <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(code); setDraft(rate === null ? '' : String(rate)); }}>Fijar valor</Button>
                            {isManual && (
                              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => clearManualRateAction(code))}>Volver al automático</Button>
                            )}
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={canWrite ? 4 : 3} className="py-6 text-center text-muted-foreground">Ninguna moneda coincide con la búsqueda.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
