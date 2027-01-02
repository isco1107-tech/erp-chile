'use client';

import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { createIdempotencyTracker } from '@/lib/idempotency';
import { parseCashDigits } from '@/lib/pos/cash';
import { validateRut } from '@/lib/chile/rut';
import { collectPosDebtAction, getPosCustomerDebtAction } from '@/modules/pos/actions/pos.actions';
import { MAX_TENDERS, POS_DEBT_PAYMENT_METHODS, POS_PAYMENT_METHOD_LABELS, posPaymentMethodLabel, type PosDebtPaymentMethod } from '@/modules/pos/schema';
import type { PosCustomerDebt, PosDebtCollectionResult } from '@/modules/pos/services/pos.service';

interface Row {
  method: PosDebtPaymentMethod;
  /** Solo dígitos. */
  digits: string;
  authCode: string;
}

interface Props {
  open: boolean;
  shiftId: string;
  /** Turno cerrado o sin conexión: se puede consultar la deuda, no cobrarla. */
  disabledReason: string | null;
  onClose: () => void;
  /** Tras cobrar: abre el cajón si hubo efectivo (un fallo de cajón no deshace el cobro). */
  onCollected: (result: PosDebtCollectionResult, cashCollected: boolean) => void;
}

const firstRow = (amount: number): Row => ({ method: 'EFECTIVO', digits: amount > 0 ? String(amount) : '', authCode: '' });

/**
 * Cobrar en la caja lo que debe un cliente (fiado u otra venta a crédito):
 * RUT → deuda → uno o varios medios → cobro. El servidor reparte el pago
 * desde el documento más antiguo y lo registra como cobro de Tesorería; el
 * efectivo entra al arqueo de este turno.
 */
export default function DebtCollectionDialog(props: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const [rut, setRut] = useState('');
  const [loading, setLoading] = useState(false);
  const [debt, setDebt] = useState<PosCustomerDebt | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [rows, setRows] = useState<Row[]>([firstRow(0)]);
  const [cashDigits, setCashDigits] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<PosDebtCollectionResult | null>(null);
  const idempotency = useRef(createIdempotencyTracker());

  useEffect(() => {
    if (props.open) return;
    setRut('');
    setDebt(null);
    setNotFound(false);
    setRows([firstRow(0)]);
    setCashDigits('');
    setDone(null);
    idempotency.current.reset();
  }, [props.open]);

  const amounts = rows.map((row) => parseCashDigits(row.digits));
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const cashPart = rows.reduce((sum, row, index) => sum + (row.method === 'EFECTIVO' ? amounts[index] : 0), 0);
  const received = parseCashDigits(cashDigits);
  const pending = debt?.totalPending ?? 0;
  const problem = !debt
    ? null
    : amounts.some((amount) => amount <= 0)
      ? 'Indica el monto de cada medio.'
      : total > pending
        ? `El pago supera lo que debe (${formatCurrency(pending)}).`
        : cashPart > 0 && received < cashPart
          ? `Falta efectivo: recibe al menos ${formatCurrency(cashPart)}.`
          : null;
  const canCollect = Boolean(debt) && total > 0 && !problem && !saving && !props.disabledReason;

  async function lookup() {
    const value = rut.trim();
    if (!validateRut(value)) {
      toast.error('RUT inválido');
      return;
    }
    setLoading(true);
    setNotFound(false);
    try {
      const result = await getPosCustomerDebtAction(value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setDebt(result.data);
      setNotFound(result.data === null || result.data.totalPending <= 0);
      setRows([firstRow(result.data?.totalPending ?? 0)]);
      setCashDigits('');
    } catch {
      toast.error('No se pudo consultar la deuda. Revisa la conexión.');
    } finally {
      setLoading(false);
    }
  }

  function updateRow(index: number, patch: Partial<Row>) {
    setRows((previous) => previous.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function collect() {
    if (!canCollect || !debt) return;
    setSaving(true);
    const payload = {
      customerRut: rut.trim(),
      payments: rows.map((row, index) => ({ method: row.method, amount: amounts[index], authCode: row.method === 'EFECTIVO' ? undefined : row.authCode.trim() || undefined })),
      cashReceived: cashPart > 0 ? received : undefined,
    };
    try {
      const result = await collectPosDebtAction(props.shiftId, { ...payload, idempotencyKey: idempotency.current.keyFor({ shiftId: props.shiftId, ...payload }) });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      idempotency.current.reset();
      setDone(result.data);
      props.onCollected(result.data, cashPart > 0);
    } catch {
      // El reintento sin cambios usa la misma clave: si el cobro alcanzó a guardarse, no se duplica.
      toast.error('No se pudo confirmar el cobro. Reintenta sin cambiar los montos para recuperar el resultado sin duplicarlo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={(next) => { if (!next && !saving) props.onClose(); }}>
      <DialogContent className="theme-saas-light max-w-lg">
        <DialogHeader>
          <DialogTitle>Cobrar fiado</DialogTitle>
          <DialogDescription>Cobra lo que debe un cliente, con uno o varios medios. Se abona desde la deuda más antigua.</DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-3 text-sm" role="status">
            <p className="font-medium">Cobro registrado a {done.customerName}: {formatCurrency(done.total)}</p>
            <ul className="divide-y rounded-xl border">
              {done.tenders.map((tender, index) => (
                <li key={`${tender.method}-${index}`} className="flex justify-between px-3 py-2">
                  <span>{posPaymentMethodLabel(tender.method)}</span>
                  <span className="tabular-nums">{formatCurrency(tender.amount)}</span>
                </li>
              ))}
            </ul>
            {done.changeDue > 0 && (
              <div className="flex items-baseline justify-between rounded-2xl border border-success/25 bg-success-soft px-4 py-3 text-success">
                <span className="text-lg font-semibold">Vuelto</span>
                <span className="text-3xl font-bold tabular-nums">{formatCurrency(done.changeDue)}</span>
              </div>
            )}
            <p className="text-muted-foreground">
              Abonado a {done.applied.map((item) => `${item.label}${item.folio ? ` #${item.folio}` : ''} (${formatCurrency(item.amount)})`).join(', ')}.
            </p>
            <p className="font-medium">{done.remainingDebt > 0 ? `Sigue debiendo ${formatCurrency(done.remainingDebt)}.` : 'Quedó sin deuda.'}</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input
                autoFocus
                aria-label="RUT del cliente"
                placeholder="RUT del cliente"
                autoComplete="off"
                maxLength={20}
                value={rut}
                disabled={loading || saving}
                onChange={(event) => { setRut(event.target.value); setDebt(null); setNotFound(false); }}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void lookup(); } }}
              />
              <Button type="button" variant="outline" disabled={loading || saving || rut.trim().length < 3} onClick={() => void lookup()}>
                {loading ? 'Buscando…' : 'Buscar'}
              </Button>
            </div>

            {notFound && <p className="text-sm text-muted-foreground" role="status">Este RUT no tiene deuda pendiente con la empresa.</p>}

            {debt && debt.totalPending > 0 && (
              <>
                <div className="rounded-xl border p-3 text-sm">
                  <p className="font-medium">{debt.customerName}</p>
                  <p className="mt-1">Debe <span className="font-semibold tabular-nums">{formatCurrency(debt.totalPending)}</span> en {debt.documents.length} {debt.documents.length === 1 ? 'documento' : 'documentos'}</p>
                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                    {debt.documents.map((doc) => (
                      <li key={doc.id} className="flex justify-between gap-2">
                        <span>{doc.label}{doc.folio ? ` #${doc.folio}` : ''} · {new Date(doc.issueDate).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}</span>
                        <span className="tabular-nums">{formatCurrency(doc.pending)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  {rows.map((row, index) => (
                    <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                      <select
                        aria-label={`Medio de pago ${index + 1}`}
                        className="h-10 rounded-md border bg-background px-2 text-sm"
                        value={row.method}
                        disabled={saving}
                        onChange={(event) => updateRow(index, { method: event.target.value as PosDebtPaymentMethod })}
                      >
                        {POS_DEBT_PAYMENT_METHODS.map((method) => <option key={method} value={method}>{POS_PAYMENT_METHOD_LABELS[method]}</option>)}
                      </select>
                      <Input
                        aria-label={`Monto ${index + 1}`}
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="0"
                        disabled={saving}
                        value={row.digits ? amounts[index].toLocaleString('es-CL') : ''}
                        onChange={(event) => updateRow(index, { digits: event.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9) })}
                        className="text-right tabular-nums"
                      />
                      {rows.length > 1 ? (
                        <Button type="button" variant="ghost" size="icon" aria-label={`Quitar el medio ${index + 1}`} disabled={saving} onClick={() => setRows((previous) => previous.filter((_, i) => i !== index))}>
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      ) : <span className="size-9" />}
                      {row.method !== 'EFECTIVO' && (
                        <Input
                          className="col-span-2"
                          aria-label={`N° de operación ${index + 1} (opcional)`}
                          placeholder="N° de operación del voucher (opcional)"
                          maxLength={40}
                          disabled={saving}
                          value={row.authCode}
                          onChange={(event) => updateRow(index, { authCode: event.target.value })}
                        />
                      )}
                    </div>
                  ))}
                  {rows.length < MAX_TENDERS && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      onClick={() => setRows((previous) => [...previous, { method: previous.some((row) => row.method === 'EFECTIVO') ? 'TARJETA_DEBITO' : 'EFECTIVO', digits: String(Math.max(0, pending - total) || ''), authCode: '' }])}
                    >
                      <Plus className="mr-1.5 size-4" aria-hidden="true" /> Agregar otro medio de pago
                    </Button>
                  )}
                </div>

                {cashPart > 0 && (
                  <div className="space-y-1">
                    <label htmlFor="pos-debt-cash" className="text-sm font-medium">Efectivo recibido</label>
                    <Input
                      id="pos-debt-cash"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={cashPart.toLocaleString('es-CL')}
                      disabled={saving}
                      value={cashDigits ? received.toLocaleString('es-CL') : ''}
                      onChange={(event) => setCashDigits(event.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9))}
                      className="h-12 text-right text-2xl font-semibold tabular-nums"
                    />
                    {received >= cashPart && received > cashPart && <p className="text-sm text-success">Vuelto: {formatCurrency(received - cashPart)}</p>}
                  </div>
                )}

                <p className="text-sm">Total a cobrar: <span className="font-semibold tabular-nums">{formatCurrency(total)}</span>{total > 0 && total < pending ? ` · queda debiendo ${formatCurrency(pending - total)}` : ''}</p>
                {(problem || props.disabledReason) && <p role="alert" className="text-sm font-medium text-destructive">{props.disabledReason ?? problem}</p>}
              </>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={props.onClose}>{done ? 'Listo' : 'Cancelar'}</Button>
          {!done && debt && debt.totalPending > 0 && (
            <Button type="button" disabled={!canCollect} onClick={() => void collect()}>
              {saving ? 'Cobrando…' : `Cobrar ${formatCurrency(total)}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
