'use client';

import { useCallback, useEffect, useState } from 'react';
import { Banknote, FileCheck, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/confirm-provider';
import { formatCurrency } from '@/lib/chile/tax';
import { getAcademyPaymentSettingsAction, getPaymentBoardAction, listAcademyTransfersAction, listGroupsAction, reviewAcademyTransferAction, saveAcademyBankTransferInfoAction, setMonthPaidAction, shareAcademyPaymentLinkAction } from '@/modules/academy/actions/academy.actions';
import type { AcademyPaymentSettings, AcademyTransferRow } from '@/modules/academy/services/academy-payment.service';
import type { GroupRow, PaymentBoardRow } from '@/modules/academy/services/academy.service';
import { ENROLLMENT_PERIOD, isEnrollmentPeriod } from '@/lib/academy/billing';
import { currentPeriod, fieldClass, periodLabel } from './shared';

export default function PaymentsPanel({ canWrite, canManage }: { canWrite: boolean; canManage: boolean }) {
  const confirm = useConfirm();
  const [period, setPeriod] = useState(currentPeriod());
  const [monthPeriod, setMonthPeriod] = useState(currentPeriod());
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [groupId, setGroupId] = useState('');
  const [rows, setRows] = useState<PaymentBoardRow[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<AcademyTransferRow[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [paymentLink, setPaymentLink] = useState<{ student: string; url: string } | null>(null);
  const [settings, setSettings] = useState<AcademyPaymentSettings | null>(null);
  const [bankInfo, setBankInfo] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadTransfers = useCallback(async () => {
    if (!canWrite) return;
    const result = await listAcademyTransfersAction();
    if (result.success) setTransfers(result.data);
    else toast.error(result.error);
  }, [canWrite]);

  useEffect(() => {
    void loadTransfers();
    if (canManage) {
      void getAcademyPaymentSettingsAction().then((result) => {
        if (!result.success) return void toast.error(result.error);
        setSettings(result.data);
        setBankInfo(result.data.academyBankTransferInfo);
      });
    }
  }, [canManage, loadTransfers]);

  useEffect(() => {
    void listGroupsAction().then((result) => {
      if (result.success) setGroups(result.data);
    });
  }, []);

  const load = useCallback(async () => {
    if (!period) return;
    const result = await getPaymentBoardAction(period, groupId || undefined);
    if (result.success) setRows(result.data);
    else toast.error(result.error);
    setLoading(false);
  }, [period, groupId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(row: PaymentBoardRow) {
    setBusy(row.studentId);
    const typed = amounts[row.studentId]?.trim();
    const amount = typed ? Number(typed) : row.suggestedAmount ?? undefined;
    const result = await setMonthPaidAction({ studentId: row.studentId, period, paid: !row.paid, amount });
    setBusy(null);
    if (!result.success) return void toast.error(result.error);
    toast.success(result.message ?? 'Listo');
    await load();
  }

  async function share(row: PaymentBoardRow) {
    setBusy(row.studentId);
    const result = await shareAcademyPaymentLinkAction(row.studentId);
    setBusy(null);
    if (!result.success) return void toast.error(result.error);
    setPaymentLink({ student: row.fullName, url: result.data });
    try {
      await navigator.clipboard.writeText(result.data);
      toast.success('Enlace de pago copiado');
    } catch {
      toast.info('Puedes copiar el enlace desde el cuadro de texto');
    }
  }

  async function review(transfer: AcademyTransferRow, approve: boolean) {
    const note = notes[transfer.id]?.trim();
    if (!approve && !note) return void toast.error('Indica por qué no se pudo aprobar el comprobante');
    if (approve && !(await confirm({
      title: '¿Aprobar la transferencia?',
      description: 'Confirma que recibiste ' + formatCurrency(transfer.amount) + ' por la cuota de ' + periodLabel(transfer.period) + ' de ' + transfer.studentName + '.',
      confirmLabel: 'Aprobar y marcar pagada',
      destructive: false,
    }))) return;
    setBusy(transfer.id);
    const result = await reviewAcademyTransferAction({ id: transfer.id, approve, note });
    setBusy(null);
    if (!result.success) return void toast.error(result.error);
    toast.success(result.message);
    await Promise.all([load(), loadTransfers()]);
  }

  async function saveBankInfo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingSettings(true);
    const result = await saveAcademyBankTransferInfoAction(bankInfo);
    setSavingSettings(false);
    if (!result.success) return void toast.error(result.error);
    setSettings((current) => current && { ...current, academyBankTransferInfo: bankInfo.trim() });
    toast.success(result.message);
  }

  const paidCount = rows.filter((r) => r.paid).length;
  const totalPaid = rows.reduce((sum, r) => sum + (r.paid?.amount ?? 0), 0);

  return (
    <div className="space-y-4">
      {settings && (
        <details className="rounded-xl border border-border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            <Banknote aria-hidden="true" className="mr-2 inline size-4 text-primary" /> Datos de transferencia
          </summary>
          <form onSubmit={saveBankInfo} className="mt-4 space-y-3">
            <p className="text-sm text-muted-foreground">{settings.khipuEnabled ? 'Khipu está conectado. Estos datos se mostrarán si desconectas la pasarela.' : 'Estos datos se mostrarán junto al campo para adjuntar el comprobante.'}</p>
            <label className="block space-y-1 text-sm font-medium">
              Cuenta para mensualidades
              <textarea className={fieldClass} value={bankInfo} onChange={(event) => setBankInfo(event.target.value)} rows={4} maxLength={600} placeholder={settings.defaultBankTransferInfo ?? 'Banco, tipo y número de cuenta, titular y RUT'} />
            </label>
            {settings.defaultBankTransferInfo && <p className="text-xs text-muted-foreground">Si dejas este campo vacío, se usarán los datos bancarios de la empresa.</p>}
            <Button type="submit" size="sm" disabled={savingSettings || bankInfo.trim() === settings.academyBankTransferInfo}>Guardar datos bancarios</Button>
          </form>
        </details>
      )}

      {canWrite && (
        <section className="rounded-xl border border-primary/25 bg-card" aria-label="Comprobantes por verificar">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-primary/5 p-4">
            <h3 className="text-sm font-semibold"><FileCheck aria-hidden="true" className="mr-2 inline size-4 text-primary" /> Comprobantes por verificar</h3>
            {transfers && <StatusBadge tone={transfers.length ? 'warning' : 'neutral'}>{transfers.length} pendientes</StatusBadge>}
          </div>
          {transfers === null ? (
            <p className="p-4 text-sm text-muted-foreground">Cargando comprobantes…</p>
          ) : transfers.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Los comprobantes enviados desde el enlace de pago aparecerán aquí.</p>
          ) : (
            <ul className="divide-y divide-border">
              {transfers.map((transfer) => (
                <li key={transfer.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{transfer.studentName}</p>
                      <p className="text-sm text-muted-foreground">{periodLabel(transfer.period)} · {formatCurrency(transfer.amount)}{transfer.groupName && ' · ' + transfer.groupName}</p>
                    </div>
                    <a href={'/api/academy/payments/' + transfer.id + '/receipt'} className={buttonVariants({ size: 'sm', variant: 'outline' })}>Descargar comprobante</a>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <Button size="sm" disabled={busy !== null} onClick={() => void review(transfer, true)}>Aprobar y marcar pagada</Button>
                    <Input className="min-w-48 flex-1" aria-label={'Motivo de rechazo del comprobante de ' + transfer.studentName} maxLength={200} placeholder="Motivo de rechazo visible para la alumna" value={notes[transfer.id] ?? ''} onChange={(event) => setNotes({ ...notes, [transfer.id]: event.target.value })} />
                    <Button size="sm" variant="outline" disabled={busy !== null || !notes[transfer.id]?.trim()} onClick={() => void review(transfer, false)}>Rechazar</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {paymentLink && (
        <label className="block space-y-1 rounded-xl border border-border bg-card p-3 text-sm font-medium">
          Enlace de pago para {paymentLink.student}
          <Input readOnly value={paymentLink.url} onFocus={(event) => event.target.select()} />
        </label>
      )}

      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1 text-sm font-medium">Cobro
          <select className={fieldClass} value={isEnrollmentPeriod(period) ? ENROLLMENT_PERIOD : 'month'} onChange={(e) => setPeriod(e.target.value === ENROLLMENT_PERIOD ? ENROLLMENT_PERIOD : monthPeriod)}>
            <option value="month">Mensualidad</option>
            <option value={ENROLLMENT_PERIOD}>Inscripción</option>
          </select>
        </label>
        {!isEnrollmentPeriod(period) && (
          <label className="space-y-1 text-sm font-medium">Mes<Input type="month" value={period} onChange={(e) => { setPeriod(e.target.value); setMonthPeriod(e.target.value); }} /></label>
        )}
        <label className="space-y-1 text-sm font-medium">Grupo
          <select className={fieldClass} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Todos</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        {rows.length > 0 && <p className="pb-2 text-sm text-muted-foreground">{periodLabel(period)}: {paidCount} de {rows.length} pagaron · ${totalPaid.toLocaleString('es-CL')}</p>}
      </div>

      <section className="rounded-lg border border-border bg-card" aria-label="Mensualidades e inscripciones">
        {loading ? (
          <p className="p-4 text-sm text-muted-foreground">Cargando…</p>
        ) : rows.length === 0 ? (
          <EmptyState title={isEnrollmentPeriod(period) ? 'No hay alumnas activas' : 'No hay alumnas con mensualidad en este mes'} description={isEnrollmentPeriod(period) ? 'La inscripción se cobra a las alumnas activas.' : 'Aparecen las alumnas activas cuyo primer mes de cobro es este mes o uno anterior.'} />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.studentId} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{row.fullName}</p>
                  {row.groupName && <p className="text-xs text-muted-foreground">{row.groupName}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {row.paid ? (
                    <StatusBadge tone="success">Pagada · ${row.paid.amount.toLocaleString('es-CL')}</StatusBadge>
                  ) : row.pendingMethod ? (
                    <StatusBadge tone="warning">{row.pendingMethod === 'TRANSFER' ? 'Comprobante en revisión' : 'Khipu pendiente'}</StatusBadge>
                  ) : (
                    <>
                      <StatusBadge tone="danger">Pendiente</StatusBadge>
                      {canWrite && row.suggestedAmount === null && (
                        <Input aria-label={`Monto pagado por ${row.fullName}`} className="w-28" type="number" min={0} step={1} placeholder="Monto" value={amounts[row.studentId] ?? ''} onChange={(e) => setAmounts({ ...amounts, [row.studentId]: e.target.value })} />
                      )}
                    </>
                  )}
                  {canWrite && row.verified?.method === 'TRANSFER' && (
                    <a href={'/api/academy/payments/' + row.verified.id + '/receipt'} className={buttonVariants({ size: 'sm', variant: 'ghost' })}>Comprobante</a>
                  )}
                  {canWrite && (
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void share(row)}>
                      <Link2 aria-hidden="true" /> Compartir enlace
                    </Button>
                  )}
                  {canWrite && !row.pendingMethod && !row.verified && (
                    <Button size="sm" variant={row.paid ? 'ghost' : 'default'} disabled={busy === row.studentId || (!row.paid && row.suggestedAmount === null && !amounts[row.studentId])} onClick={() => toggle(row)}>
                      {row.paid ? 'Desmarcar' : 'Marcar pagada'}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
