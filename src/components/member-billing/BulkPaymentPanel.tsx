'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { useConfirm } from '@/components/ui/confirm-provider';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { ADVANCE_MAX_MONTHS, advanceDues, planBulkPayment, subscriptionDueKey } from '@/lib/member-billing/bulk-payment';
import { registerBulkPaymentAction } from '@/modules/member-billing/actions/member-billing.actions';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '@/modules/member-billing/schema';
import type { PersonDetail } from '@/modules/member-billing/services/member-billing.service';

const fmtDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const monthLabel = (ym: string) => new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-01T00:00:00Z`));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type RunAction = (fn: () => Promise<{ success: boolean; error?: string; message?: string }>, after?: () => void) => void;

/**
 * Un pago repartido en varios cobros de la persona: ponerse al día con lo
 * atrasado o pagar por adelantado. La vista previa usa la misma lógica que el
 * servidor (`planBulkPayment`), que la vuelve a calcular al guardar.
 */
export default function BulkPaymentPanel({
  detail,
  bankAccounts,
  today,
  busy,
  run,
  onClose,
}: {
  detail: PersonDetail;
  bankAccounts: Array<{ id: string; label: string }>;
  today: string;
  busy: boolean;
  run: RunAction;
  onClose: () => void;
}) {
  const { formatBase: formatCurrency } = useMoney();
  const confirm = useConfirm();
  const { person } = detail;
  const [form, setForm] = useState({ amount: 0, method: 'TRANSFERENCIA', paidOn: today, note: '', bankAccountId: '', operationRef: '' });
  const [advanceUntil, setAdvanceUntil] = useState('');

  const open = useMemo(
    () => detail.charges.filter((c) => c.state !== 'PAID' && c.state !== 'CANCELLED' && c.pending > 0).map((c) => ({ id: c.id, dueIso: c.dueIso, pending: c.pending })),
    [detail.charges]
  );
  const chargeById = useMemo(() => new Map(detail.charges.map((c) => [c.id, c])), [detail.charges]);
  const owed = open.reduce((sum, c) => sum + c.pending, 0);
  const overdue = open.filter((c) => c.dueIso < today).reduce((sum, c) => sum + c.pending, 0);

  // Mensualidades futuras que todavía no se generan: solo de una persona activa y mensualidades activas.
  const advance = useMemo(() => {
    if (!person.isActive) return [];
    const existing = new Set(detail.charges.filter((c) => c.subscriptionId).map((c) => subscriptionDueKey(c.subscriptionId!, c.dueIso)));
    const subs = detail.subscriptions
      .filter((s) => s.isActive)
      .map((s) => ({ id: s.id, concept: s.concept, amount: s.amount, dayOfMonth: s.dayOfMonth, startsOn: s.startsOnIso, endsOn: s.endsOnIso }));
    return advanceDues(subs, existing, today);
  }, [person.isActive, detail.charges, detail.subscriptions, today]);
  const advanceMonths = useMemo(() => Array.from(new Set(advance.map((d) => d.dueIso.slice(0, 7)))), [advance]);
  const advanceUpTo = (month: string) => advance.filter((d) => d.dueIso.slice(0, 7) <= month);

  const plan = form.amount > 0 ? planBulkPayment({ open, advance, amount: form.amount }) : null;
  const canSubmit = plan !== null && plan.leftover === 0 && plan.applications.length > 0;

  function setAmount(amount: number) {
    setForm((f) => ({ ...f, amount }));
    setAdvanceUntil('');
  }

  function chooseAdvance(month: string) {
    setAdvanceUntil(month);
    const extra = month ? advanceUpTo(month).reduce((sum, d) => sum + d.amount, 0) : 0;
    setForm((f) => ({ ...f, amount: owed + extra }));
  }

  async function submit() {
    if (!plan || !canSubmit) return;
    if (plan.advanced > 0) {
      const last = plan.applications.at(-1)!.target.dueIso;
      const ok = await confirm({
        title: `¿Adelantar ${plural(plan.advanced, 'mensualidad', 'mensualidades')}?`,
        description: `Se generarán las mensualidades que aún no existen hasta el ${fmtDay(last)} y se les aplicará este pago. Aparecerán en la tabla de Cobros.`,
        confirmLabel: 'Adelantar y registrar',
      });
      if (!ok) return;
    }
    run(
      () =>
        registerBulkPaymentAction(person.id, {
          ...form,
          note: form.note || undefined,
          bankAccountId: form.bankAccountId || null,
          operationRef: form.operationRef || undefined,
          allowAdvance: plan.advanced > 0,
        }),
      onClose
    );
  }

  return (
    <form
      className="space-y-4 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div>
        <h3 className="font-medium">Pagar varias cuotas</h3>
        <p className="text-sm text-muted-foreground">
          Escribe cuánto pagó: se aplica del cobro más antiguo al más nuevo y, si no alcanza para el último, ese queda con abono.
          {advance.length > 0 && ' Lo que sobre después de saldar todo paga mensualidades por adelantado.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {overdue > 0 && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAmount(overdue)}>
            Lo vencido · {formatCurrency(overdue)}
          </Button>
        )}
        {owed > 0 && owed !== overdue && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAmount(owed)}>
            Todo lo pendiente · {formatCurrency(owed)}
          </Button>
        )}
        {advanceMonths.length > 0 && (
          <span className="flex items-center gap-2">
            <Label htmlFor="bulk-advance" className="text-muted-foreground">Adelantar mensualidades hasta</Label>
            <select id="bulk-advance" className={`${nativeSelectClass} w-auto min-w-48`} value={advanceUntil} disabled={busy} onChange={(e) => chooseAdvance(e.target.value)}>
              <option value="">Sin adelantar</option>
              {advanceMonths.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)} ({plural(advanceUpTo(m).length, 'mensualidad', 'mensualidades')})
                </option>
              ))}
            </select>
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="bulk-amount">Monto pagado</Label>
          <CurrencyInput id="bulk-amount" value={form.amount} onChange={setAmount} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-date">Fecha de pago</Label>
          <Input id="bulk-date" type="date" required value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-method">Medio</Label>
          <select id="bulk-method" className={nativeSelectClass} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-note">Nota (opcional)</Label>
          <Input id="bulk-note" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-bank">Cuenta donde cayó (opcional)</Label>
          <select id="bulk-bank" className={nativeSelectClass} value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}>
            <option value="">Sin indicar</option>
            {bankAccounts.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-op">N° de operación (opcional)</Label>
          <Input id="bulk-op" maxLength={60} value={form.operationRef} onChange={(e) => setForm({ ...form, operationRef: e.target.value })} />
        </div>
      </div>

      {plan && plan.applications.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">Cómo se reparte el pago</caption>
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Se aplica a</th>
                <th className="px-3 py-2">Vence</th>
                <th className="px-3 py-2 text-right">Monto</th>
                <th className="px-3 py-2">Queda</th>
              </tr>
            </thead>
            <tbody>
              {plan.applications.map((a) => {
                const charge = a.target.kind === 'CHARGE' ? chargeById.get(a.target.chargeId) : undefined;
                const key = a.target.kind === 'CHARGE' ? a.target.chargeId : subscriptionDueKey(a.target.subscriptionId, a.target.dueIso);
                return (
                  <tr key={key} className="border-t border-border">
                    <td className="px-3 py-2">
                      {charge ? charge.concept : a.target.kind === 'ADVANCE' ? a.target.concept : ''}
                      {charge?.installmentLabel && <span className="text-muted-foreground"> · {charge.installmentLabel}</span>}
                      {a.target.kind === 'ADVANCE' && <span className="text-muted-foreground"> · por adelantado</span>}
                    </td>
                    <td className="px-3 py-2">{fmtDay(a.target.dueIso)}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(a.amount)}</td>
                    <td className="px-3 py-2">{a.settles ? <span className="text-success">Saldado</span> : `Abono · falta ${formatCurrency(a.target.pending - a.amount)}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {plan && plan.leftover > 0 && (
        <p className="text-sm text-destructive" role="alert">
          Sobran {formatCurrency(plan.leftover)}: el pago supera lo que debe ({formatCurrency(plan.owed)})
          {advance.length > 0 ? ` más ${ADVANCE_MAX_MONTHS} meses de mensualidades por adelantado.` : '.'}
        </p>
      )}
      {owed === 0 && advance.length === 0 && <p className="text-sm text-muted-foreground">No tiene cobros pendientes ni mensualidades activas para adelantar.</p>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || !canSubmit}>
          {plan && canSubmit ? `Registrar pago en ${plural(plan.applications.length, 'cobro', 'cobros')}` : 'Registrar pago'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
      </div>
    </form>
  );
}
