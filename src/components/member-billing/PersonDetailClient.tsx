'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useConfirm } from '@/components/ui/confirm-provider';
import { nativeSelectClass } from '@/components/ui/field-classes';
import type { Tone } from '@/components/ui/tone';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import type { ChargeState } from '@/lib/member-billing/calc';
import {
  cancelChargeAction,
  createChargesAction,
  createSubscriptionAction,
  registerPaymentAction,
  sendReceiptAction,
  sendStatementAction,
  setPersonActiveAction,
  setPersonGroupAction,
  setSubscriptionActiveAction,
} from '@/modules/member-billing/actions/member-billing.actions';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '@/modules/member-billing/schema';
import type { PersonDetail } from '@/modules/member-billing/services/member-billing.service';
import BulkPaymentPanel from './BulkPaymentPanel';

const STATE_LABEL: Record<ChargeState, { label: string; tone: Tone }> = {
  PAID: { label: 'Pagado', tone: 'success' },
  CANCELLED: { label: 'Anulado', tone: 'neutral' },
  OVERDUE: { label: 'Vencido', tone: 'danger' },
  DUE_SOON: { label: 'Por vencer', tone: 'warning' },
  PENDING: { label: 'Pendiente', tone: 'info' },
};

const fmtDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

type Panel = null | 'charge' | 'installments' | 'subscription';

export default function PersonDetailClient({ detail, groups, bankAccounts, today, canWrite }: { detail: PersonDetail; groups: Array<{ id: string; name: string }>; bankAccounts: Array<{ id: string; label: string }>; today: string; canWrite: boolean }) {
  const { formatBase: formatCurrency } = useMoney();
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, startTransition] = useTransition();
  const [panel, setPanel] = useState<Panel>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [pay, setPay] = useState({ amount: 0, method: 'TRANSFERENCIA', paidOn: today, note: '', bankAccountId: '', operationRef: '' });
  const [one, setOne] = useState({ concept: '', amount: 0, dueDate: today });
  const [inst, setInst] = useState({ concept: '', totalAmount: 0, count: 6, firstDueDate: today });
  const [sub, setSub] = useState({ concept: 'Mensualidad', amount: 0, firstDueDate: today, endsOn: '' });
  const { person } = detail;

  const run = (fn: () => Promise<{ success: boolean; error?: string; message?: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.success) return void toast.error(result.error ?? 'No se pudo completar');
      if (result.message) toast.success(result.message);
      after?.();
      router.refresh();
    });

  function startPaying(chargeId: string, pending: number) {
    setBulkOpen(false);
    setPayingId(chargeId);
    setPay({ amount: pending, method: 'TRANSFERENCIA', paidOn: today, note: '', bankAccountId: '', operationRef: '' });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Socios y Cobros"
        title={person.name}
        description={[person.rut, person.email, person.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/member-billing" className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted">← Volver</Link>
            {canWrite && (
              <>
                <Button variant="outline" disabled={busy} onClick={() => run(() => sendStatementAction(person.id))}>Enviar estado de cuenta</Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    if (person.isActive && !(await confirm({ title: '¿Dar de baja a esta persona?', description: 'Dejarán de generarse sus mensualidades y de enviarse recordatorios. El historial se conserva.' }))) return;
                    run(() => setPersonActiveAction(person.id, !person.isActive));
                  }}
                >
                  {person.isActive ? 'Dar de baja' : 'Reactivar'}
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Label htmlFor="person-group" className="text-muted-foreground">Grupo</Label>
        {canWrite ? (
          <select
            id="person-group"
            className={`${nativeSelectClass} w-auto min-w-40`}
            value={person.groupId ?? ''}
            disabled={busy}
            onChange={(e) => run(() => setPersonGroupAction(person.id, e.target.value || null))}
          >
            <option value="">Sin grupo</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        ) : (
          <span id="person-group">{person.groupName ?? 'Sin grupo'}</span>
        )}
      </div>

      {!person.isActive && <StatusBadge tone="neutral">De baja</StatusBadge>}
      {person.isActive && !person.email && <p className="text-sm text-muted-foreground">Sin correo anotado: no recibe recordatorios automáticos.</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">Debe</p><p className="text-xl font-semibold">{formatCurrency(detail.totals.pending)}</p></div>
        <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">De eso, vencido</p><p className={`text-xl font-semibold ${detail.totals.overdue > 0 ? 'text-destructive' : ''}`}>{formatCurrency(detail.totals.overdue)}</p></div>
        <div className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">Total pagado</p><p className="text-xl font-semibold">{formatCurrency(detail.totals.paid)}</p></div>
      </div>

      {canWrite && person.isActive && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={panel === 'subscription' ? 'default' : 'outline'} onClick={() => setPanel(panel === 'subscription' ? null : 'subscription')} data-tutorial="module-primary-action">Nueva mensualidad</Button>
            <Button size="sm" variant={panel === 'installments' ? 'default' : 'outline'} onClick={() => setPanel(panel === 'installments' ? null : 'installments')}>Plan de cuotas</Button>
            <Button size="sm" variant={panel === 'charge' ? 'default' : 'outline'} onClick={() => setPanel(panel === 'charge' ? null : 'charge')}>Cobro único</Button>
          </div>

          {panel === 'subscription' && (
            <form className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); run(() => createSubscriptionAction(person.id, { ...sub, endsOn: sub.endsOn || null }), () => setPanel(null)); }}>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="s-concept">Concepto</Label><Input id="s-concept" required value={sub.concept} onChange={(e) => setSub({ ...sub, concept: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="s-amount">Monto mensual</Label><CurrencyInput id="s-amount" value={sub.amount} onChange={(v) => setSub({ ...sub, amount: v })} /></div>
              <div className="space-y-1.5"><Label htmlFor="s-first">Primer vencimiento</Label><Input id="s-first" type="date" required value={sub.firstDueDate} onChange={(e) => setSub({ ...sub, firstDueDate: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="s-end">Último vencimiento (opcional)</Label><Input id="s-end" type="date" value={sub.endsOn} onChange={(e) => setSub({ ...sub, endsOn: e.target.value })} /></div>
              <p className="self-end text-xs text-muted-foreground sm:col-span-2">Vence el mismo día de cada mes, sin fin si no pones término. Cada mes se genera sola su cobro.</p>
              <div className="self-end"><Button type="submit" disabled={busy}>Crear mensualidad</Button></div>
            </form>
          )}

          {panel === 'installments' && (
            <form className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); run(() => createChargesAction(person.id, { kind: 'INSTALLMENTS', ...inst }), () => setPanel(null)); }}>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="i-concept">Concepto</Label><Input id="i-concept" required value={inst.concept} onChange={(e) => setInst({ ...inst, concept: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="i-total">Total a pagar</Label><CurrencyInput id="i-total" value={inst.totalAmount} onChange={(v) => setInst({ ...inst, totalAmount: v })} /></div>
              <div className="space-y-1.5"><Label htmlFor="i-count">N° de cuotas</Label><Input id="i-count" type="number" min={2} max={60} value={inst.count} onChange={(e) => setInst({ ...inst, count: Number(e.target.value) })} /></div>
              <div className="space-y-1.5"><Label htmlFor="i-first">Primera cuota vence</Label><Input id="i-first" type="date" required value={inst.firstDueDate} onChange={(e) => setInst({ ...inst, firstDueDate: e.target.value })} /></div>
              <p className="self-end text-xs text-muted-foreground sm:col-span-2">{inst.totalAmount > 0 && inst.count >= 2 ? `≈ ${formatCurrency(Math.floor(inst.totalAmount / inst.count))} por cuota, una por mes.` : 'Una cuota por mes, el mismo día.'}</p>
              <div className="self-end"><Button type="submit" disabled={busy}>Crear cuotas</Button></div>
            </form>
          )}

          {panel === 'charge' && (
            <form className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); run(() => createChargesAction(person.id, { kind: 'ONE', ...one }), () => setPanel(null)); }}>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="c-concept">Concepto</Label><Input id="c-concept" required value={one.concept} onChange={(e) => setOne({ ...one, concept: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="c-amount">Monto</Label><CurrencyInput id="c-amount" value={one.amount} onChange={(v) => setOne({ ...one, amount: v })} /></div>
              <div className="space-y-1.5"><Label htmlFor="c-due">Vence</Label><Input id="c-due" type="date" required value={one.dueDate} onChange={(e) => setOne({ ...one, dueDate: e.target.value })} /></div>
              <div><Button type="submit" disabled={busy}>Crear cobro</Button></div>
            </form>
          )}
        </div>
      )}

      {detail.subscriptions.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Mensualidades</h2>
          <div className="divide-y divide-border rounded-xl border border-border">
            {detail.subscriptions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <div>
                  <span className="font-medium">{s.concept}</span> · {formatCurrency(s.amount)} el día {s.dayOfMonth} de cada mes
                  <div className="text-xs text-muted-foreground">Desde {fmtDay(s.startsOnIso)}{s.endsOnIso ? ` hasta ${fmtDay(s.endsOnIso)}` : ' · sin fin'}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={s.isActive ? 'success' : 'neutral'}>{s.isActive ? 'Activa' : 'Pausada'}</StatusBadge>
                  {canWrite && <Button size="xs" variant="outline" disabled={busy} onClick={() => run(() => setSubscriptionActiveAction(person.id, s.id, !s.isActive))}>{s.isActive ? 'Pausar' : 'Reanudar'}</Button>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Cobros</h2>
          {canWrite && (detail.totals.pending > 0 || (person.isActive && detail.subscriptions.some((s) => s.isActive))) && (
            <Button size="sm" variant={bulkOpen ? 'default' : 'outline'} disabled={busy} onClick={() => { setPayingId(null); setBulkOpen(!bulkOpen); }}>
              Pagar varias cuotas
            </Button>
          )}
        </div>
        {bulkOpen && canWrite && <BulkPaymentPanel detail={detail} bankAccounts={bankAccounts} today={today} busy={busy} run={run} onClose={() => setBulkOpen(false)} />}
        {detail.charges.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no tiene cobros. Crea una mensualidad, un plan de cuotas o un cobro único.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2">Concepto</th><th className="px-3 py-2">Vence</th><th className="px-3 py-2 text-right">Monto</th><th className="px-3 py-2 text-right">Pagado</th><th className="px-3 py-2">Estado</th>{canWrite && <th className="px-3 py-2" aria-hidden />}</tr>
              </thead>
              <tbody>
                {detail.charges.map((c) => (
                  <tr key={c.id} className="border-t border-border align-top">
                    <td className="px-3 py-2">{c.concept}{c.installmentLabel && <span className="text-muted-foreground"> · {c.installmentLabel}</span>}</td>
                    <td className="px-3 py-2">{fmtDay(c.dueIso)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(c.amount)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(c.paidAmount)}</td>
                    <td className="px-3 py-2"><StatusBadge tone={STATE_LABEL[c.state].tone}>{STATE_LABEL[c.state].label}</StatusBadge></td>
                    {canWrite && (
                      <td className="px-3 py-2 text-right">
                        {c.state !== 'PAID' && c.state !== 'CANCELLED' && (
                          <div className="flex justify-end gap-1.5">
                            <Button size="xs" disabled={busy} onClick={() => startPaying(c.id, c.pending)}>Registrar pago</Button>
                            {c.paidAmount === 0 && (
                              <Button size="xs" variant="ghost" disabled={busy} onClick={async () => { if (await confirm({ title: '¿Anular este cobro?', description: 'No se cobrará ni se recordará. Esta acción no se puede deshacer.' })) run(() => cancelChargeAction(person.id, c.id)); }}>Anular</Button>
                            )}
                          </div>
                        )}
                        {payingId === c.id && (
                          <form className="mt-2 grid gap-2 rounded-lg border border-border bg-muted/30 p-3 text-left sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => registerPaymentAction(person.id, c.id, { ...pay, note: pay.note || undefined, bankAccountId: pay.bankAccountId || null, operationRef: pay.operationRef || undefined }), () => setPayingId(null)); }}>
                            <div className="space-y-1"><Label htmlFor={`pa-${c.id}`}>Monto (falta {formatCurrency(c.pending)})</Label><CurrencyInput id={`pa-${c.id}`} value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} /></div>
                            <div className="space-y-1"><Label htmlFor={`pd-${c.id}`}>Fecha de pago</Label><Input id={`pd-${c.id}`} type="date" required value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} /></div>
                            <div className="space-y-1"><Label htmlFor={`pm-${c.id}`}>Medio</Label><select id={`pm-${c.id}`} className={nativeSelectClass} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}</select></div>
                            <div className="space-y-1"><Label htmlFor={`pn-${c.id}`}>Nota (opcional)</Label><Input id={`pn-${c.id}`} maxLength={200} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} /></div>
                            <div className="space-y-1"><Label htmlFor={`pb-${c.id}`}>Cuenta donde cayó (opcional)</Label><select id={`pb-${c.id}`} className={nativeSelectClass} value={pay.bankAccountId} onChange={(e) => setPay({ ...pay, bankAccountId: e.target.value })}><option value="">Sin indicar</option>{bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></div>
                            <div className="space-y-1"><Label htmlFor={`po-${c.id}`}>N° de operación (opcional)</Label><Input id={`po-${c.id}`} maxLength={60} value={pay.operationRef} onChange={(e) => setPay({ ...pay, operationRef: e.target.value })} /></div>
                            <div className="flex gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}>Guardar pago</Button><Button type="button" size="sm" variant="ghost" onClick={() => setPayingId(null)}>Cancelar</Button></div>
                          </form>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {detail.payments.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Pagos registrados</h2>
          <div className="divide-y divide-border rounded-xl border border-border text-sm">
            {detail.payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  {fmtDay(p.paidOnIso)} · {p.chargeConcept}{p.note ? ` · ${p.note}` : ''}
                  {(p.bankAccountName || p.operationRef) && <span className="block text-xs text-muted-foreground">{[p.bankAccountName, p.operationRef && `Operación ${p.operationRef}`].filter(Boolean).join(' · ')}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  <a href={`/api/member-billing/payments/${p.id}/receipt`} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-2 hover:text-foreground">Comprobante{p.receiptNo ? ` N° ${String(p.receiptNo).padStart(6, '0')}` : ''}</a>
                  {canWrite && person.email && <Button size="xs" variant="ghost" disabled={busy} onClick={() => run(() => sendReceiptAction(person.id, p.id))}>Enviar</Button>}
{PAYMENT_METHOD_LABELS[p.method as keyof typeof PAYMENT_METHOD_LABELS] ?? p.method} · <strong className="text-foreground">{formatCurrency(p.amount)}</strong>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
