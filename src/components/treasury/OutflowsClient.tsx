'use client';

import { useMemo, useRef, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Paperclip, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useConfirm } from '@/components/ui/confirm-provider';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { OUTFLOW_KIND_LABELS, type OutflowKind } from '@/lib/treasury/outflows';
import { createOutflowAction, voidOutflowAction } from '@/modules/treasury/actions/outflows.actions';
import { PAYMENT_METHOD_TYPES, PAYMENT_METHOD_TYPE_LABELS } from '@/modules/treasury/schema';
import type { OutflowRow, TraceablePayment } from '@/modules/treasury/services/outflows.service';

const fmtDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
const receipt = (n: number | null) => (n ? `N° ${String(n).padStart(6, '0')}` : 'sin N°');

interface Props {
  outflows: OutflowRow[];
  bankAccounts: Array<{ id: string; label: string }>;
  expenseAccounts: Array<{ id: string; label: string }>;
  traceablePayments: TraceablePayment[];
  ledgerActive: boolean;
  canWrite: boolean;
}

export default function OutflowsClient({ outflows, bankAccounts, expenseAccounts, traceablePayments, ledgerActive, canWrite }: Props) {
  const { formatCurrency } = useMoney();
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [showVoided, setShowVoided] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    kind: 'EXPENSE' as OutflowKind,
    date: todayIso(),
    amount: 0,
    concept: '',
    method: 'TRANSFERENCIA' as (typeof PAYMENT_METHOD_TYPES)[number],
    fromBankAccountId: '',
    toBankAccountId: '',
    expenseAccountId: '',
    counterpartyName: '',
    counterpartyRut: '',
    operationRef: '',
    traceNote: '',
  });
  // billingPaymentId → monto asignado (presente = marcado).
  const [traced, setTraced] = useState<Record<string, number>>({});
  const tracedTotal = useMemo(() => Object.values(traced).reduce((a, b) => a + b, 0), [traced]);
  const rows = showVoided ? outflows : outflows.filter((o) => o.status === 'ACTIVE');

  function toggleSource(p: TraceablePayment, on: boolean) {
    setTraced((current) => {
      const next = { ...current };
      if (!on) delete next[p.id];
      else next[p.id] = Math.max(1, Math.min(p.remaining, Math.max(0, form.amount - Object.values(current).reduce((a, b) => a + b, 0)) || p.remaining));
      return next;
    });
  }

  function reset() {
    setForm({ kind: 'EXPENSE', date: todayIso(), amount: 0, concept: '', method: 'TRANSFERENCIA', fromBankAccountId: '', toBankAccountId: '', expenseAccountId: '', counterpartyName: '', counterpartyRut: '', operationRef: '', traceNote: '' });
    setTraced({});
    if (fileRef.current) fileRef.current.value = '';
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    startTransition(async () => {
      const result = await createOutflowAction({
        ...form,
        fromBankAccountId: form.fromBankAccountId || null,
        toBankAccountId: form.kind === 'TRANSFER' ? form.toBankAccountId || null : null,
        expenseAccountId: form.kind === 'EXPENSE' ? form.expenseAccountId || null : null,
        counterpartyName: form.counterpartyName || undefined,
        counterpartyRut: form.counterpartyRut || undefined,
        operationRef: form.operationRef || undefined,
        traceNote: form.traceNote || undefined,
        sources: Object.entries(traced).map(([billingPaymentId, amount]) => ({ billingPaymentId, amount })),
      });
      if (!result.success) return void toast.error(result.error);
      toast.success(result.message ?? 'Egreso registrado');
      if (file) {
        const body = new FormData();
        body.set('file', file);
        const res = await fetch(`/api/treasury/outflows/${result.data.id}/attachment`, { method: 'POST', body });
        const json = (await res.json().catch(() => null)) as { success?: boolean; error?: string } | null;
        if (!res.ok || !json?.success) toast.error(`El egreso quedó registrado, pero el comprobante no se pudo adjuntar: ${json?.error ?? 'error desconocido'}`);
      }
      reset();
      setOpen(false);
      router.refresh();
    });
  }

  async function voidRow(o: OutflowRow) {
    const reason = await confirm({ title: '¿Anular este egreso?', description: 'Queda en el historial como anulado, su asiento contable se reversa y los cobros trazados quedan libres otra vez. Esta acción no se puede deshacer.', confirmLabel: 'Anular' }).then((ok) => (ok ? 'Anulado por el usuario' : null));
    if (!reason) return;
    startTransition(async () => {
      const result = await voidOutflowAction(o.id, { reason });
      if (!result.success) return void toast.error(result.error);
      toast.success(result.message ?? 'Egreso anulado');
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
          Ver también los anulados
        </label>
        {canWrite && (
          <Button onClick={() => setOpen((v) => !v)}>
            <Plus className="size-4" aria-hidden />
            {open ? 'Cerrar' : 'Registrar egreso'}
          </Button>
        )}
      </div>

      {open && canWrite && (
        <form onSubmit={submit} className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-card">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="of-kind">Tipo</Label>
              <select id="of-kind" className={nativeSelectClass} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as OutflowKind })}>
                {(Object.keys(OUTFLOW_KIND_LABELS) as OutflowKind[]).map((k) => <option key={k} value={k}>{OUTFLOW_KIND_LABELS[k]}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="of-date">Fecha</Label><Input id="of-date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="of-amount">Monto</Label><CurrencyInput id="of-amount" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} /></div>
            <div className="space-y-1">
              <Label htmlFor="of-method">Medio</Label>
              <select id="of-method" className={nativeSelectClass} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as typeof form.method })}>
                {PAYMENT_METHOD_TYPES.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_TYPE_LABELS[m]}</option>)}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="of-concept">Motivo</Label><Input id="of-concept" required maxLength={160} placeholder="Ej. Pago al entrenador de febrero" value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} /></div>
            <div className="space-y-1">
              <Label htmlFor="of-from">Sale de{form.method === 'EFECTIVO' ? ' (opcional)' : ''}</Label>
              <select id="of-from" className={nativeSelectClass} value={form.fromBankAccountId} onChange={(e) => setForm({ ...form, fromBankAccountId: e.target.value })}>
                <option value="">{form.method === 'EFECTIVO' ? 'Caja (efectivo)' : 'Sin indicar'}</option>
                {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </div>
            {form.kind === 'TRANSFER' ? (
              <div className="space-y-1">
                <Label htmlFor="of-to">Llega a</Label>
                <select id="of-to" required className={nativeSelectClass} value={form.toBankAccountId} onChange={(e) => setForm({ ...form, toBankAccountId: e.target.value })}>
                  <option value="">Elige una cuenta propia</option>
                  {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
              </div>
            ) : (
              <>
                {ledgerActive && (
                  <div className="space-y-1">
                    <Label htmlFor="of-acc">Cuenta de gasto</Label>
                    <select id="of-acc" required className={nativeSelectClass} value={form.expenseAccountId} onChange={(e) => setForm({ ...form, expenseAccountId: e.target.value })}>
                      <option value="">Elige la cuenta</option>
                      {expenseAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </div>
                )}
                <div className="space-y-1"><Label htmlFor="of-cp">Pagado a (opcional)</Label><Input id="of-cp" maxLength={120} value={form.counterpartyName} onChange={(e) => setForm({ ...form, counterpartyName: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="of-rut">RUT (opcional)</Label><Input id="of-rut" maxLength={20} value={form.counterpartyRut} onChange={(e) => setForm({ ...form, counterpartyRut: e.target.value })} /></div>
              </>
            )}
          </div>
          {form.kind === 'TRANSFER' && form.method !== 'EFECTIVO' && <p className="text-xs text-muted-foreground">Un traspaso entre dos cuentas bancarias propias no genera asiento: las dos son la misma cuenta contable «Banco». Un depósito de efectivo sí (Debe Banco, Haber Caja).</p>}

          <details className="rounded-lg border border-border p-3" open={Object.keys(traced).length > 0}>
            <summary className="cursor-pointer text-sm font-medium">Trazabilidad del dinero (opcional)</summary>
            <div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="of-op">N° de operación del banco</Label><Input id="of-op" maxLength={60} value={form.operationRef} onChange={(e) => setForm({ ...form, operationRef: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label htmlFor="of-file">Comprobante de la transferencia</Label>
                  <input id="of-file" ref={fileRef} type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm" />
                </div>
                <div className="space-y-1 sm:col-span-2"><Label htmlFor="of-note">Nota de trazabilidad</Label><Input id="of-note" maxLength={300} placeholder="Ej. Retiro de lo recaudado en la mensualidad de enero" value={form.traceNote} onChange={(e) => setForm({ ...form, traceNote: e.target.value })} /></div>
              </div>
              {traceablePayments.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Marca los cobros de Socios y Cobros de los que salió esta plata. Asignado: <strong className="text-foreground">{formatCurrency(tracedTotal)}</strong> de {formatCurrency(form.amount)}.</p>
                  <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
                    {traceablePayments.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                        <input type="checkbox" aria-label={`Trazar el pago de ${p.personName}`} checked={p.id in traced} onChange={(e) => toggleSource(p, e.target.checked)} />
                        <span className="min-w-0 flex-1">{p.personName} · {p.concept} <span className="text-muted-foreground">· {fmtDay(p.paidOnIso)} · Comprobante {receipt(p.receiptNo)}</span></span>
                        {p.id in traced ? (
                          <span className="w-36"><CurrencyInput value={traced[p.id] ?? 0} onChange={(v) => setTraced((c) => ({ ...c, [p.id]: Math.min(v, p.remaining) }))} /></span>
                        ) : null}
                        <span className="text-xs text-muted-foreground">Disponible {formatCurrency(p.remaining)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </details>

          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar egreso'}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { reset(); setOpen(false); }}>Cancelar</Button>
          </div>
        </form>
      )}

      {rows.length === 0 ? (
        <EmptyState title="Sin egresos registrados" description="Cuando saques plata de la caja o del banco sin un documento de compra, regístralo aquí para que quede su rastro." />
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border text-sm">
          {rows.map((o) => (
            <div key={o.id} className={`space-y-1 px-4 py-3 ${o.status === 'VOIDED' ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{fmtDay(o.dateIso)} · {o.concept}</div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={o.kind === 'TRANSFER' ? 'info' : 'warning'}>{OUTFLOW_KIND_LABELS[o.kind]}</StatusBadge>
                  {o.status === 'VOIDED' && <StatusBadge tone="neutral">Anulado</StatusBadge>}
                  <strong>{formatCurrency(o.amount)}</strong>
                </div>
              </div>
              <div className="text-xs text-muted-foreground">
                {[
                  PAYMENT_METHOD_TYPE_LABELS[o.method],
                  o.fromBankAccountName && `Sale de ${o.fromBankAccountName}`,
                  o.toBankAccountName && `Llega a ${o.toBankAccountName}`,
                  o.expenseAccountLabel,
                  o.counterpartyName && `Pagado a ${o.counterpartyName}${o.counterpartyRut ? ` (${o.counterpartyRut})` : ''}`,
                  o.operationRef && `Operación ${o.operationRef}`,
                  o.hasJournalEntry && 'Con asiento contable',
                ].filter(Boolean).join(' · ')}
              </div>
              {o.traceNote && <div className="text-xs">{o.traceNote}</div>}
              {o.sources.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {o.sources.map((s) => <li key={s.billingPaymentId}>↳ {formatCurrency(s.amount)} del pago de {s.personName} ({s.concept}, {fmtDay(s.paidOnIso)}, Comprobante {receipt(s.receiptNo)})</li>)}
                </ul>
              )}
              {o.voidReason && <div className="text-xs text-muted-foreground">Motivo de anulación: {o.voidReason}</div>}
              <div className="flex flex-wrap gap-2 pt-1">
                {o.hasAttachment && (
                  <a href={`/api/treasury/outflows/${o.id}/attachment`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline underline-offset-2">
                    <Paperclip className="size-3" aria-hidden />{o.attachmentName ?? 'Comprobante'}
                  </a>
                )}
                {canWrite && o.status === 'ACTIVE' && <Button size="xs" variant="ghost" disabled={busy} onClick={() => voidRow(o)}>Anular</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
