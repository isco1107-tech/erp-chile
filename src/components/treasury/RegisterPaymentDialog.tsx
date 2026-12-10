'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  listBudgetLineOptionsForPaymentsAction,
  registerPurchasePaymentAction,
  getPaymentCurrencyContextAction,
  registerSalesPaymentAction,
  registerPurchasePaymentSplitAction,
  registerSalesPaymentSplitAction,
  type PaymentCurrencyContext,
} from '@/modules/treasury/actions/treasury.actions';
import { listBankAccountsAction } from '@/modules/treasury/actions/banks.actions';
import { PAYMENT_METHOD_TYPES, PAYMENT_METHOD_TYPE_LABELS } from '@/modules/treasury/schema';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { allCurrencyCodes, currencyName, formatMoney } from '@/lib/currency/codes';
import { fromMinor, toMinor } from '@/lib/currency/minor';
import { baseMinorToForeignMinor, foreignMinorToBaseMinor, resolveForeignPayment } from '@/lib/currency/amounts';
import { checkSplit } from '@/lib/payments/split';
import SplitPaymentRows, { splitRowAmount, type SplitRow } from '@/components/payments/SplitPaymentRows';

const selectClass =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30';

interface RegisterPaymentDialogProps {
  kind: 'sales' | 'purchase';
  documentId: string;
  totalAmount: number;
  paidAmount: number;
  contactLabel: string;
  triggerLabel?: string;
  size?: 'sm' | 'default';
  onRegistered?: () => void;
}

export default function RegisterPaymentDialog({
  kind,
  documentId,
  totalAmount,
  paidAmount,
  contactLabel,
  triggerLabel,
  size = 'sm',
  onRegistered,
}: RegisterPaymentDialogProps) {
  const { formatBase: formatCurrency, base } = useMoney();
  const [open, setOpen] = useState(false);
  // Multimoneda: en qué moneda se cobra o paga (por defecto la del documento, si tiene una).
  const [currencyContext, setCurrencyContext] = useState<PaymentCurrencyContext | null | undefined>(undefined);
  const [payCurrency, setPayCurrency] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<(typeof PAYMENT_METHOD_TYPES)[number]>('EFECTIVO');
  const [paymentDate, setPaymentDate] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  // Cuenta bancaria propia (Tesorería → Bancos): deja el movimiento listo para conciliar.
  const [ownAccounts, setOwnAccounts] = useState<{ id: string; name: string; isDefault: boolean }[] | null>(null);
  const [bankAccountId, setBankAccountId] = useState('none');
  // Línea de presupuesto (solo pagos a proveedor y si la empresa usa Presupuestos).
  const [budgetLines, setBudgetLines] = useState<{ id: string; label: string }[] | null>(null);
  const [budgetLineId, setBudgetLineId] = useState('none');
  // Pago con varios medios: partes además de la principal (solo en la moneda base).
  const [extraParts, setExtraParts] = useState<SplitRow<(typeof PAYMENT_METHOD_TYPES)[number]>[]>([]);

  useEffect(() => {
    if (!open || ownAccounts !== null) return;
    let cancelled = false;
    void listBankAccountsAction().then((result) => {
      if (cancelled) return;
      setOwnAccounts(result.success ? result.data.map((account) => ({ id: account.id, name: account.name, isDefault: account.isDefault })) : []);
    });
    return () => {
      cancelled = true;
    };
  }, [open, ownAccounts]);

  useEffect(() => {
    if (!open || currencyContext !== undefined) return;
    let cancelled = false;
    void getPaymentCurrencyContextAction(kind, documentId).then((result) => {
      if (cancelled) return;
      setCurrencyContext(result.success ? result.data : null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, currencyContext, kind, documentId]);

  useEffect(() => {
    if (!open || kind !== 'purchase' || budgetLines !== null) return;
    let cancelled = false;
    void listBudgetLineOptionsForPaymentsAction().then((result) => {
      if (!cancelled) setBudgetLines(result.success ? result.data : []);
    });
    return () => {
      cancelled = true;
    };
  }, [open, kind, budgetLines]);

  const usesBank = paymentMethod !== 'EFECTIVO';

  const pendingBalance = totalAmount - paidAmount;
  const splitting = extraParts.length > 0;
  // Con varios medios todo va en la moneda base.
  const currency = splitting ? base : payCurrency ?? currencyContext?.documentCurrency ?? base;
  const isForeign = currency !== base;
  const isDocumentCurrency = isForeign && currencyContext?.documentCurrency === currency;
  const rate = isForeign ? (isDocumentCurrency ? currencyContext?.documentRate : currencyContext?.rates[currency]) ?? null : null;
  // Lo que se escribe está en unidades mayores de la moneda elegida (12,50), se guarda en su unidad menor.
  const typed = Number(amount.replace(',', '.'));
  const parsedAmount = Number.isFinite(typed) && typed > 0 ? toMinor(typed, currency) : 0;
  const amountInBase = !isForeign ? parsedAmount : rate ? Math.min(foreignMinorToBaseMinor(parsedAmount, currency, base, rate), Number.MAX_SAFE_INTEGER) : 0;
  const pendingInCurrency = !isForeign ? pendingBalance : rate ? baseMinorToForeignMinor(pendingBalance, base, currency, rate) : 0;
  const currencyChoices = currencyContext ? [...new Set([base, ...(currencyContext.documentCurrency ? [currencyContext.documentCurrency] : []), ...allCurrencyCodes().filter((code) => currencyContext.rates[code])])] : [base];

  function resetForm() {
    setAmount('');
    setPayCurrency(null);
    setPaymentMethod('EFECTIVO');
    setPaymentDate('');
    setReferenceNumber('');
    setBankAccount('');
    setBankAccountId('none');
    setBudgetLineId('none');
    setNotes('');
    setExtraParts([]);
  }

  async function handleSplitSubmit() {
    const parts = [
      { amount: parsedAmount, paymentMethod, referenceNumber: referenceNumber.trim() || undefined, bankAccountId: usesBank && bankAccountId !== 'none' ? bankAccountId : undefined },
      ...extraParts.map((row) => ({
        amount: splitRowAmount(row.amount),
        paymentMethod: row.method,
        referenceNumber: row.reference.trim() || undefined,
        // La cuenta propia elegida arriba vale también para las otras partes que no son efectivo.
        bankAccountId: row.method !== 'EFECTIVO' && bankAccountId !== 'none' ? bankAccountId : undefined,
      })),
    ];
    const check = checkSplit(parts, pendingBalance);
    if (!check.ok) {
      toast.error(check.error);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        parts,
        paymentDate: paymentDate || undefined,
        bankAccount: bankAccount || undefined,
        budgetLineId: kind === 'purchase' && budgetLineId !== 'none' ? budgetLineId : undefined,
        notes: notes || undefined,
      };
      const result = kind === 'sales' ? await registerSalesPaymentSplitAction(documentId, payload) : await registerPurchasePaymentSplitAction(documentId, payload);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Movimiento registrado');
      resetForm();
      setOpen(false);
      onRegistered?.();
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit() {
    if (splitting) return handleSplitSubmit();
    if (parsedAmount <= 0) {
      toast.error('Ingrese un monto válido');
      return;
    }
    if (isForeign) {
      if (!rate) {
        toast.error(`No hay tipo de cambio para ${currency}`);
        return;
      }
      try {
        resolveForeignPayment({ pendingBase: pendingBalance, base, currency, foreignMinor: parsedAmount, rate, isDocumentCurrency });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Monto inválido');
        return;
      }
    } else if (parsedAmount > pendingBalance) {
      toast.error('El monto no puede superar el saldo pendiente');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(isForeign ? { currency, foreignAmount: parsedAmount } : { amount: parsedAmount }),
        paymentMethod,
        paymentDate: paymentDate || undefined,
        referenceNumber: referenceNumber || undefined,
        bankAccount: bankAccount || undefined,
        bankAccountId: usesBank && bankAccountId !== 'none' ? bankAccountId : undefined,
        budgetLineId: kind === 'purchase' && budgetLineId !== 'none' ? budgetLineId : undefined,
        notes: notes || undefined,
      };
      const result =
        kind === 'sales'
          ? await registerSalesPaymentAction(documentId, payload)
          : await registerPurchasePaymentAction(documentId, payload);

      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Movimiento registrado');
      resetForm();
      setOpen(false);
      onRegistered?.();
    } finally {
      setSaving(false);
    }
  }

  if (pendingBalance <= 0) {
    return <span className="text-xs text-muted-foreground">Pagado en su totalidad</span>;
  }

  return (
    <>
      <Button type="button" size={size} onClick={() => setOpen(true)}>
        {triggerLabel ?? (kind === 'sales' ? 'Registrar Abono / Pago' : 'Registrar Pago a Proveedor')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) resetForm();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{kind === 'sales' ? 'Registrar Abono / Cobro' : 'Registrar Pago a Proveedor'}</DialogTitle>
            <DialogDescription>{contactLabel}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm">
              <span>Saldo pendiente</span>
              <span className="font-semibold">{formatCurrency(pendingBalance)}</span>
            </div>

            {currencyChoices.length > 1 && !splitting && (
              <div>
                <Label htmlFor="payment-currency">Moneda del {kind === 'sales' ? 'cobro' : 'pago'}</Label>
                <select
                  id="payment-currency"
                  className={selectClass}
                  value={currency}
                  onChange={(e) => {
                    setPayCurrency(e.target.value);
                    setAmount('');
                  }}
                >
                  {currencyChoices.map((code) => (
                    <option key={code} value={code}>
                      {code} · {currencyName(code)}
                    </option>
                  ))}
                </select>
                {isForeign && rate && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isDocumentCurrency ? 'Tipo de cambio del documento' : 'Tipo de cambio de hoy'}: 1 {currency} = {new Intl.NumberFormat('es-CL', { maximumFractionDigits: 6 }).format(rate)} {base}. Saldo en {currency}: {formatMoney(fromMinor(pendingInCurrency, currency), currency)}.
                  </p>
                )}
              </div>
            )}

            <div>
              <Label htmlFor="payment-amount">{splitting ? 'Monto medio 1' : `Monto a ${kind === 'sales' ? 'cobrar' : 'pagar'}`}{isForeign ? ` (en ${currency})` : ''}</Label>
              <Input
                id="payment-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {parsedAmount > 0 && !splitting && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {isForeign && <>Equivale a {formatCurrency(amountInBase)}. </>}
                  Saldo restante tras el movimiento: {formatCurrency(Math.max(pendingBalance - amountInBase, 0))}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="payment-method">Medio de pago</Label>
              <select
                id="payment-method"
                className={selectClass}
                value={paymentMethod}
                onChange={(e) => {
                  const method = e.target.value as (typeof PAYMENT_METHOD_TYPES)[number];
                  setPaymentMethod(method);
                  // Una transferencia casi siempre entra/sale por la cuenta principal.
                  if (method === 'TRANSFERENCIA' && bankAccountId === 'none') {
                    const main = ownAccounts?.find((account) => account.isDefault) ?? ownAccounts?.[0];
                    if (main) setBankAccountId(main.id);
                  }
                }}
              >
                {PAYMENT_METHOD_TYPES.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_TYPE_LABELS[method]}
                  </option>
                ))}
              </select>
            </div>

            {(!isForeign || splitting) && (
              <div className="space-y-2">
                <SplitPaymentRows
                  rows={extraParts}
                  onChange={setExtraParts}
                  methods={PAYMENT_METHOD_TYPES}
                  labels={PAYMENT_METHOD_TYPE_LABELS}
                  defaultMethod={paymentMethod === 'EFECTIVO' ? 'TRANSFERENCIA' : 'EFECTIVO'}
                  disabled={saving}
                />
                {splitting && (() => {
                  const splitTotal = parsedAmount + extraParts.reduce((sum, row) => sum + splitRowAmount(row.amount), 0);
                  return (
                    <p className={`text-xs ${splitTotal > pendingBalance ? 'text-destructive' : 'text-muted-foreground'}`}>
                      Total con {extraParts.length + 1} medios: {formatCurrency(splitTotal)} · Saldo restante: {formatCurrency(Math.max(pendingBalance - splitTotal, 0))}
                      {splitTotal > pendingBalance && ' · supera el saldo pendiente'}
                    </p>
                  );
                })()}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="payment-date">Fecha</Label>
                <Input id="payment-date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="payment-reference">N° Comprobante{splitting ? ' (medio 1)' : ''}</Label>
                <Input id="payment-reference" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} />
              </div>
            </div>

            {usesBank && ownAccounts && ownAccounts.length > 0 && (
              <div>
                <Label htmlFor="payment-own-account">{kind === 'sales' ? 'Entró a la cuenta' : 'Salió de la cuenta'}</Label>
                <select id="payment-own-account" className={selectClass} value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}>
                  <option value="none">Sin especificar</option>
                  {ownAccounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">Así se concilia solo al importar la cartola.</p>
              </div>
            )}

            {kind === 'purchase' && budgetLines && budgetLines.length > 0 && (
              <div>
                <Label htmlFor="payment-budget-line">Línea de presupuesto</Label>
                <select id="payment-budget-line" className={selectClass} value={budgetLineId} onChange={(e) => setBudgetLineId(e.target.value)}>
                  <option value="none">Sin asignar</option>
                  {budgetLines.map((line) => (
                    <option key={line.id} value={line.id}>{line.label}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">El pago se suma al gasto real de esa línea en Presupuestos.</p>
              </div>
            )}

            <div>
              <Label htmlFor="payment-bank">Banco / Cuenta</Label>
              <Input id="payment-bank" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} />
            </div>

            <div>
              <Label htmlFor="payment-notes">Notas</Label>
              <Input id="payment-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={saving} onClick={handleSubmit}>
              {saving ? 'Guardando...' : 'Registrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
