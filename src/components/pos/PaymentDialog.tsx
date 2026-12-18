'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Banknote, CreditCard, Delete, HandCoins, Landmark, ReceiptText, Split, WalletCards, X, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { changeFor, parseCashDigits, suggestTenders } from '@/lib/pos/cash';
import { chequeFromDraft, todayKey, EMPTY_CHEQUE_DRAFT, type ChequeDraft } from '@/lib/pos/tender-draft';
import { formatRut } from '@/lib/chile/rut';
import { CHILEAN_BANKS } from '@/lib/treasury/banks';
import { cn } from '@/lib/utils';
import {
  MAX_CHEQUE_DAYS_AHEAD,
  MAX_TENDERS,
  OTHER_TENDER_SUGGESTIONS,
  POS_PAYMENT_METHODS,
  POS_TENDER_METHOD_LABELS,
  posTenderLabel,
  type PosChequeInput,
  type PosTenderMethod,
} from '@/modules/pos/schema';

/** Tecla que elige cada medio de pago con el diálogo abierto. */
export const METHOD_KEYS: Record<PosTenderMethod, string> = {
  EFECTIVO: 'E',
  TARJETA_DEBITO: 'D',
  TARJETA_CREDITO: 'C',
  TRANSFERENCIA: 'T',
  CHEQUE: 'H',
  OTRO: 'O',
  FIADO: 'F',
};

const METHOD_ICONS: Record<PosTenderMethod, LucideIcon> = {
  EFECTIVO: Banknote,
  TARJETA_DEBITO: CreditCard,
  TARJETA_CREDITO: CreditCard,
  TRANSFERENCIA: ArrowLeftRight,
  CHEQUE: ReceiptText,
  OTRO: WalletCards,
  FIADO: HandCoins,
};

const KEYPAD = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0', '000'];

/** Una parte ya cobrada con un medio; el resto lo paga el medio elegido abajo. */
export interface PaymentPart {
  method: PosTenderMethod;
  amount: number;
  authCode?: string;
  /** Solo «Otro medio»: cuál fue. */
  detail?: string;
  /** Solo «Cheque»: sus datos para la cartera de Tesorería. */
  cheque?: PosChequeInput;
}

interface Props {
  open: boolean;
  total: number;
  itemCount: string;
  method: PosTenderMethod;
  onMethodChange: (method: PosTenderMethod) => void;
  /**
   * Cuánto puede quedar fiado este cliente (límite menos lo que ya debe);
   * `null` = sin fiado (consumidor final o cliente sin límite): no se ofrece.
   */
  fiadoAvailable: number | null;
  /** Solo dígitos, tal como se guarda para enviar al servidor. */
  cashReceived: string;
  onCashChange: (digits: string) => void;
  /** Partes ya cobradas con otros medios (pago dividido). */
  parts: PaymentPart[];
  onAddPart: (part: PaymentPart) => void;
  onRemovePart: (index: number) => void;
  /** N° de operación del voucher para el medio elegido (opcional). */
  authCode: string;
  onAuthCodeChange: (value: string) => void;
  /** Cheque en curso (medio «Cheque»). */
  cheque: ChequeDraft;
  onChequeChange: (draft: ChequeDraft) => void;
  /** Nombre del medio en «Otro medio». */
  detail: string;
  onDetailChange: (value: string) => void;
  /** Lo que falta en los datos del medio elegido (cheque u otro medio); `null` si está completo. */
  methodProblem: string | null;
  /** Cliente identificado: sus datos proponen quién gira el cheque. */
  customerRut: string | null;
  customerName: string | null;
  saving: boolean;
  canCharge: boolean;
  /** Por qué no se puede cobrar todavía (catálogo desactualizado, sin conexión…). */
  blockedReason: string | null;
  onCharge: () => void;
  onClose: () => void;
}

const fieldClass = `${nativeSelectClass} h-11 rounded-xl`;

/**
 * Pantalla de cobro: todo con el teclado. E/D/C/T/H/O eligen el medio, los
 * números escriben el efectivo recibido, X es «exacto», P divide el pago,
 * Enter cobra y Esc vuelve. El vuelto se ve enorme y en vivo, que es lo que el
 * cajero necesita mientras cuenta los billetes.
 *
 * Pago dividido: el cajero cobra una parte con un medio («Agregar parte») y el
 * medio elegido al final paga lo que falta. El servidor exige que las partes
 * sumen exactamente el total.
 *
 * Cheque (H): pide sus datos y queda en la cartera de Tesorería. Otro medio
 * (O): el cajero escribe cuál fue (Mercado Pago, gift card…); el POS no se
 * conecta con ninguno.
 *
 * Fiado (F): solo aparece si el cliente identificado tiene límite de crédito.
 * Lo fiado queda como deuda del cliente; el servidor vuelve a revisar el
 * límite bajo el lock del cliente.
 */
export default function PaymentDialog(props: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const { method, onMethodChange, onCashChange, onCharge, onClose, total, parts, cheque, onChequeChange } = props;
  const cashInput = useRef<HTMLInputElement>(null);
  const splitInput = useRef<HTMLInputElement>(null);
  const chequeNumberInput = useRef<HTMLInputElement>(null);
  const detailInput = useRef<HTMLInputElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitDigits, setSplitDigits] = useState('');
  const isCash = method === 'EFECTIVO';
  const isFiado = method === 'FIADO';
  const isCheque = method === 'CHEQUE';
  const isOther = method === 'OTRO';
  const methods: PosTenderMethod[] = props.fiadoAvailable !== null ? [...POS_PAYMENT_METHODS, 'FIADO'] : [...POS_PAYMENT_METHODS];
  const paidByParts = parts.reduce((sum, part) => sum + part.amount, 0);
  const remaining = total - paidByParts;
  const received = parseCashDigits(props.cashReceived);
  const change = changeFor(remaining, received);
  const splitAmount = parseCashDigits(splitDigits);
  const canAddPart = !props.saving && splitAmount > 0 && splitAmount < remaining && parts.length < MAX_TENDERS - 1 && props.methodProblem === null;
  const today = todayKey();
  const lastChequeDay = new Date(Date.parse(`${today}T12:00:00Z`) + MAX_CHEQUE_DAYS_AHEAD * 86_400_000).toISOString().slice(0, 10);

  // El cheque lo gira casi siempre el mismo cliente: se propone su RUT y su nombre.
  useEffect(() => {
    if (!props.open || !isCheque || cheque.drawerRut || !props.customerRut) return;
    onChequeChange({ ...cheque, drawerRut: formatRut(props.customerRut), drawerName: cheque.drawerName || props.customerName || '' });
  }, [props.open, isCheque, cheque, props.customerRut, props.customerName, onChequeChange]);

  useEffect(() => {
    if (!props.open) {
      setSplitOpen(false);
      setSplitDigits('');
      return;
    }
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const target = splitOpen ? splitInput : isCash ? cashInput : isCheque ? chequeNumberInput : isOther ? detailInput : confirmButton;
    const timer = window.setTimeout(() => target.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [props.open, isCash, isCheque, isOther, splitOpen]);

  function addPart() {
    if (!canAddPart) return;
    props.onAddPart({
      method,
      amount: splitAmount,
      authCode: isCash || isFiado || isCheque ? undefined : props.authCode.trim() || undefined,
      detail: isOther ? props.detail.trim() : undefined,
      cheque: isCheque ? chequeFromDraft(cheque, today) : undefined,
    });
    setSplitDigits('');
    setSplitOpen(false);
    props.onAuthCodeChange('');
    props.onDetailChange('');
    onChequeChange(EMPTY_CHEQUE_DRAFT);
    onCashChange('');
    // Lo más común es pagar el resto con otro medio: si fue efectivo, se sugiere débito, y viceversa.
    onMethodChange(isCash ? 'TARJETA_DEBITO' : 'EFECTIVO');
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    // En los campos de texto (voucher, cheque, otro medio) las letras se escriben, no eligen medio.
    const typingText = target.dataset.freeText === 'true' || target.tagName === 'SELECT';
    const key = event.key.toUpperCase();
    const chosen = typingText ? undefined : methods.find((item) => METHOD_KEYS[item] === key);
    if (chosen && !props.saving) {
      event.preventDefault();
      onMethodChange(chosen);
    } else if (!typingText && key === 'X' && isCash && !props.saving) {
      event.preventDefault();
      onCashChange(String(remaining));
    } else if (!typingText && key === 'P' && !props.saving && parts.length < MAX_TENDERS - 1) {
      event.preventDefault();
      setSplitOpen((value) => !value);
    } else if (event.key === 'Enter') {
      // Enter sobre un botón lo activa ese botón; en el monto de la parte la agrega; en el resto cobra.
      if (target.tagName === 'BUTTON' || target.tagName === 'SELECT') return;
      event.preventDefault();
      if (target === splitInput.current) addPart();
      else if (props.canCharge) onCharge();
    }
  }

  function pressKey(key: string) {
    onCashChange(`${props.cashReceived}${key}`.replace(/^0+(?=\d)/, '').slice(0, 9));
  }

  const confirmLabel = props.saving
    ? 'Emitiendo boleta…'
    : isFiado
      ? `Dejar ${formatCurrency(remaining)} fiado y emitir`
      : parts.length > 0 ? `Cobrar ${formatCurrency(remaining)} y emitir` : `Cobrar ${formatCurrency(total)}`;

  return (
    <Dialog open={props.open} onOpenChange={(next) => { if (!next && !props.saving) onClose(); }}>
      <DialogContent
        className="theme-saas-light max-w-4xl bg-background"
        showClose={false}
        onKeyDown={handleKeyDown}
        initialFocus={() => window.matchMedia('(pointer: coarse)').matches ? true : (isCash ? cashInput : confirmButton).current}
      >
        <DialogTitle className="sr-only">Cobrar la venta</DialogTitle>
        <DialogDescription className="sr-only">Elige el medio de pago, ingresa el efectivo recibido y confirma el cobro. Puedes dividir el pago entre varios medios{props.fiadoAvailable !== null ? ' o dejar una parte fiada' : ''}.</DialogDescription>

        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          {/* Columna izquierda: cuánto y con qué. */}
          <div className="min-w-0 space-y-4">
            <div className="relative overflow-hidden rounded-2xl bg-primary p-5 text-primary-foreground">
              <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-brand-gold/20 blur-2xl" />
              <p className="text-[11px] font-medium tracking-wide uppercase opacity-70">Total a pagar · {props.itemCount} {props.itemCount === '1' ? 'unidad' : 'unidades'}</p>
              <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-5xl" aria-live="polite">{formatCurrency(total)}</p>
              {parts.length > 0 && (
                <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-primary-foreground/10 px-3 py-1 text-sm" aria-live="polite">
                  Falta por pagar <span className="font-semibold tabular-nums text-brand-gold">{formatCurrency(remaining)}</span>
                </p>
              )}
            </div>

            <div role="radiogroup" aria-label={parts.length > 0 ? 'Medio para lo que falta' : 'Medio de pago'} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {methods.map((item) => {
                const Icon = METHOD_ICONS[item];
                const selected = method === item;
                return (
                  <button
                    key={item}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={props.saving}
                    onClick={() => onMethodChange(item)}
                    className={cn(
                      'group relative flex min-h-16 flex-col items-start justify-between gap-1 rounded-xl border p-2.5 text-left text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground shadow-card'
                        : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted/60',
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      {POS_TENDER_METHOD_LABELS[item]}
                      <kbd className={cn('rounded-md border px-1.5 text-[10px] font-medium pointer-coarse:hidden', selected ? 'border-primary-foreground/30 text-primary-foreground/80' : 'border-border text-muted-foreground')}>{METHOD_KEYS[item]}</kbd>
                    </span>
                    <Icon className={cn('size-5', selected ? 'text-brand-gold' : 'text-muted-foreground group-hover:text-foreground')} aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {parts.length > 0 && (
              <ul aria-label="Partes ya cobradas" className="divide-y divide-border rounded-xl border border-border bg-card">
                {parts.map((part, index) => (
                  <li key={`${part.method}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="font-medium">{posTenderLabel(part)}</span>
                      {part.authCode && <span className="ml-2 text-xs text-muted-foreground">N° {part.authCode}</span>}
                      {part.cheque && <span className="ml-2 text-xs text-muted-foreground">N° {part.cheque.number}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums">{formatCurrency(part.amount)}</span>
                      <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`Quitar la parte en ${posTenderLabel(part)}`} disabled={props.saving} onClick={() => props.onRemovePart(index)}>
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {splitOpen ? (
              <div className="space-y-2 rounded-xl border border-dashed border-primary/40 bg-card p-3">
                <label htmlFor="pos-split-amount" className="text-sm font-medium">
                  {isFiado ? 'Monto que queda fiado' : `Monto que paga con ${posTenderLabel({ method, detail: props.detail }).toLowerCase()}`}
                </label>
                <div className="flex gap-2">
                  <Input
                    id="pos-split-amount"
                    ref={splitInput}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    disabled={props.saving}
                    value={splitDigits ? splitAmount.toLocaleString('es-CL') : ''}
                    onChange={(event) => setSplitDigits(event.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9))}
                    className="h-12 text-right text-2xl font-semibold tabular-nums"
                  />
                  <Button type="button" className="h-12" disabled={!canAddPart} onClick={addPart}>Agregar parte</Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {isCash
                    ? 'Recibe ese monto en efectivo (sin vuelto) y paga lo que falta con otro medio.'
                    : isFiado
                      ? 'Ese monto queda como deuda del cliente; lo que falta se paga ahora.'
                      : isCheque
                        ? 'Completa los datos del cheque por ese monto y luego elige el medio para lo que falta.'
                        : 'Cobra ese monto y luego elige el medio para lo que falta.'}{' '}
                  Debe ser menor a {formatCurrency(remaining)}.
                </p>
              </div>
            ) : (
              parts.length < MAX_TENDERS - 1 && (
                <Button type="button" variant="outline" className="h-11 w-full justify-start rounded-xl px-3 text-sm" disabled={props.saving} onClick={() => setSplitOpen(true)}>
                  <Split className="mr-2 size-4" aria-hidden="true" /> Dividir el pago entre varios medios
                  <kbd className="ml-auto text-[10px] opacity-70 pointer-coarse:hidden">P</kbd>
                </Button>
              )
            )}
          </div>

          {/* Columna derecha: el detalle del medio elegido y la confirmación. */}
          <div className="flex min-w-0 flex-col gap-4">
            {isCash ? (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="pos-cash-received" className="text-sm font-medium">Efectivo recibido{parts.length > 0 ? ' por lo que falta' : ''}</label>
                  <span className="text-xs text-muted-foreground">Escribe el monto o elige uno</span>
                </div>
                <Input
                  id="pos-cash-received"
                  ref={cashInput}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  disabled={props.saving}
                  value={props.cashReceived ? received.toLocaleString('es-CL') : ''}
                  onChange={(event) => onCashChange(event.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9))}
                  className="h-16 rounded-xl text-right text-4xl font-semibold tabular-nums"
                  aria-label="Efectivo recibido"
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={props.saving} onClick={() => onCashChange(String(remaining))}>
                    Exacto <kbd className="ml-2 text-[10px] opacity-70 pointer-coarse:hidden">X</kbd>
                  </Button>
                  {suggestTenders(remaining).map((amount) => (
                    <Button key={amount} type="button" variant="outline" className="h-10 rounded-xl border-success/30 bg-success-soft/60 font-semibold text-success hover:bg-success-soft" disabled={props.saving} onClick={() => onCashChange(String(amount))}>
                      {formatCurrency(amount)}
                    </Button>
                  ))}
                </div>
                {/* Teclado táctil: tres columnas de dígitos y, a la derecha, borrar un dígito o todo. */}
                <div className="grid grid-cols-4 grid-rows-4 gap-1.5" aria-label="Teclado táctil" role="group">
                  {KEYPAD.map((key, index) => (
                    <Button
                      key={key}
                      type="button"
                      variant="outline"
                      className="h-11 rounded-xl text-lg font-semibold tabular-nums"
                      style={{ gridColumnStart: (index % 3) + 1, gridRowStart: Math.floor(index / 3) + 1 }}
                      disabled={props.saving}
                      onClick={() => pressKey(key)}
                    >
                      {key}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    className="col-start-4 row-span-2 row-start-1 h-auto rounded-xl"
                    aria-label="Borrar último dígito"
                    disabled={props.saving}
                    onClick={() => onCashChange(props.cashReceived.slice(0, -1))}
                  >
                    <Delete className="size-5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="col-start-4 row-span-2 row-start-3 h-auto rounded-xl text-sm"
                    disabled={props.saving}
                    onClick={() => onCashChange('')}
                  >
                    Borrar
                  </Button>
                </div>
                <div
                  className={cn(
                    'flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border px-4 py-4',
                    change < 0 ? 'border-danger/25 bg-danger-soft text-danger' : 'border-success/25 bg-success-soft text-success',
                  )}
                >
                  <span className="text-lg font-semibold">{change < 0 ? 'Falta' : 'Vuelto'}</span>
                  <span className="text-4xl font-bold tabular-nums [overflow-wrap:anywhere] sm:text-5xl" aria-live="polite">{formatCurrency(Math.abs(change))}</span>
                </div>
              </div>
            ) : isFiado ? (
              <div className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
                <p>
                  {parts.length > 0 ? formatCurrency(remaining) : 'El total'} queda como deuda del cliente. Se cobra después en esta caja («Cobrar fiado») o en Tesorería.
                </p>
                <p className="font-semibold">Fiado disponible: {formatCurrency(props.fiadoAvailable ?? 0)}</p>
              </div>
            ) : isCheque ? (
              <div className="space-y-3">
                <p className="rounded-xl border border-info/25 bg-info-soft p-3 text-sm text-info">
                  El cheque por {formatCurrency(remaining)} queda en la cartera de Tesorería para depositarlo. Si el banco lo rechaza, el protesto vuelve a dejar la deuda del cliente.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor="pos-cheque-number" className="text-sm font-medium">N° de cheque</label>
                    <Input
                      id="pos-cheque-number"
                      ref={chequeNumberInput}
                      data-free-text="true"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={12}
                      disabled={props.saving}
                      value={cheque.number}
                      onChange={(event) => onChequeChange({ ...cheque, number: event.target.value.replace(/\D/g, '').slice(0, 12) })}
                      className="h-11 rounded-xl tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pos-cheque-bank" className="text-sm font-medium">Banco</label>
                    <select id="pos-cheque-bank" className={fieldClass} disabled={props.saving} value={cheque.bankCode} onChange={(event) => onChequeChange({ ...cheque, bankCode: event.target.value })}>
                      <option value="">Elige el banco…</option>
                      {CHILEAN_BANKS.map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pos-cheque-date" className="text-sm font-medium">Fecha de cobro</label>
                    <Input
                      id="pos-cheque-date"
                      data-free-text="true"
                      type="date"
                      min={today}
                      max={lastChequeDay}
                      disabled={props.saving}
                      value={cheque.dueDate || today}
                      onChange={(event) => onChequeChange({ ...cheque, dueDate: event.target.value })}
                      className="h-11 rounded-xl"
                    />
                    <p className="text-[11px] text-muted-foreground">Hoy si es al día; la fecha escrita si es a fecha.</p>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pos-cheque-rut" className="text-sm font-medium">RUT de quien gira</label>
                    <Input
                      id="pos-cheque-rut"
                      data-free-text="true"
                      autoComplete="off"
                      maxLength={20}
                      placeholder="12.345.678-5"
                      disabled={props.saving}
                      value={cheque.drawerRut}
                      onChange={(event) => onChequeChange({ ...cheque, drawerRut: event.target.value })}
                      onBlur={(event) => { const value = event.target.value.trim(); if (value) onChequeChange({ ...cheque, drawerRut: formatRut(value) }); }}
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="pos-cheque-name" className="text-sm font-medium">Nombre de quien gira <span className="font-normal text-muted-foreground">(opcional)</span></label>
                    <Input
                      id="pos-cheque-name"
                      data-free-text="true"
                      autoComplete="off"
                      maxLength={120}
                      disabled={props.saving}
                      value={cheque.drawerName}
                      onChange={(event) => onChequeChange({ ...cheque, drawerName: event.target.value })}
                      className="h-11 rounded-xl"
                    />
                  </div>
                </div>
              </div>
            ) : isOther ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="pos-other-detail" className="text-sm font-medium">¿Con qué medio pagó?</label>
                  <Input
                    id="pos-other-detail"
                    ref={detailInput}
                    data-free-text="true"
                    autoComplete="off"
                    maxLength={40}
                    placeholder="Ej.: Mercado Pago, gift card, Junaeb"
                    disabled={props.saving}
                    value={props.detail}
                    onChange={(event) => props.onDetailChange(event.target.value.slice(0, 40))}
                    className="h-11 rounded-xl"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Medios frecuentes">
                  {OTHER_TENDER_SUGGESTIONS.map((name) => (
                    <button
                      key={name}
                      type="button"
                      disabled={props.saving}
                      aria-pressed={props.detail.trim() === name}
                      onClick={() => props.onDetailChange(name)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                        props.detail.trim() === name ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted',
                      )}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
                  El POS no se conecta con estos medios: revisa en su app o comprobante que el pago de {formatCurrency(remaining)} llegó antes de confirmar.
                </p>
                <AuthCodeField value={props.authCode} disabled={props.saving} onChange={props.onAuthCodeChange} label="N° de operación" />
              </div>
            ) : (
              <div className="space-y-3">
                <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
                  {method === 'TRANSFERENCIA'
                    ? `Confirma en el banco que llegó la transferencia de ${formatCurrency(remaining)} antes de seguir: el sistema no revisa la cuenta.`
                    : `Cobra ${parts.length > 0 ? formatCurrency(remaining) : 'primero'} en el terminal de pagos y confirma aquí cuando salga aprobado: el sistema no se conecta al terminal.`}
                </p>
                <AuthCodeField
                  value={props.authCode}
                  disabled={props.saving}
                  onChange={props.onAuthCodeChange}
                  label={method === 'TRANSFERENCIA' ? 'N° de operación de la transferencia' : 'N° de operación del voucher'}
                />
              </div>
            )}

            {props.methodProblem && !isCash && <p role="status" className="text-sm font-medium text-warning">{props.methodProblem}</p>}
            {props.blockedReason && <p role="alert" className="text-sm font-medium text-destructive">{props.blockedReason}</p>}

            <div className="mt-auto grid grid-cols-[auto_1fr] gap-2 pt-1">
              <Button type="button" variant="outline" className="h-14 rounded-xl" disabled={props.saving} onClick={onClose}>
                Volver <kbd className="ml-2 text-[10px] opacity-70 pointer-coarse:hidden">Esc</kbd>
              </Button>
              <Button ref={confirmButton} type="button" className="min-h-14 whitespace-normal rounded-xl text-base sm:text-lg" disabled={!props.canCharge} onClick={onCharge}>
                {confirmLabel}
                {!props.saving && <kbd className="ml-3 rounded border border-primary-foreground/40 px-1 text-[10px] pointer-coarse:hidden">Enter</kbd>}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AuthCodeField({ value, disabled, onChange, label }: { value: string; disabled: boolean; onChange: (value: string) => void; label: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor="pos-auth-code" className="text-sm font-medium">{label} <span className="font-normal text-muted-foreground">(opcional)</span></label>
      <Input
        id="pos-auth-code"
        data-free-text="true"
        autoComplete="off"
        maxLength={40}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Sirve para cuadrar con el cierre del terminal o la cartola"
        className="h-11 rounded-xl"
      />
    </div>
  );
}
