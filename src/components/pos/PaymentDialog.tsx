'use client';

import { useEffect, useRef, useState } from 'react';
import { Delete, Split, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { changeFor, parseCashDigits, suggestTenders } from '@/lib/pos/cash';
import { MAX_TENDERS, POS_PAYMENT_METHODS, POS_TENDER_METHOD_LABELS, type PosTenderMethod } from '@/modules/pos/schema';

/** Tecla que elige cada medio de pago con el diálogo abierto. */
const METHOD_KEYS: Record<PosTenderMethod, string> = { EFECTIVO: 'E', TARJETA_DEBITO: 'D', TARJETA_CREDITO: 'C', TRANSFERENCIA: 'T', FIADO: 'F' };
const KEYPAD = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '00', '000'];

/** Una parte ya cobrada con un medio; el resto lo paga el medio elegido abajo. */
export interface PaymentPart {
  method: PosTenderMethod;
  amount: number;
  authCode?: string;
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
  saving: boolean;
  canCharge: boolean;
  /** Por qué no se puede cobrar todavía (catálogo desactualizado, sin conexión…). */
  blockedReason: string | null;
  onCharge: () => void;
  onClose: () => void;
}

/**
 * Pantalla de cobro: todo con el teclado. E/D/C/T eligen el medio, los números
 * escriben el efectivo recibido, X es «exacto», P divide el pago, Enter cobra y
 * Esc vuelve. El vuelto se ve enorme y en vivo, que es lo que el cajero
 * necesita mientras cuenta los billetes.
 *
 * Pago dividido: el cajero cobra una parte con un medio («Agregar parte») y el
 * medio elegido al final paga lo que falta. El servidor exige que las partes
 * sumen exactamente el total.
 *
 * Fiado (F): solo aparece si el cliente identificado tiene límite de crédito.
 * Lo fiado queda como deuda del cliente; el servidor vuelve a revisar el
 * límite bajo el lock del cliente.
 */
export default function PaymentDialog(props: Props) {
  const { formatBase: formatCurrency } = useMoney();
  const { method, onMethodChange, onCashChange, onCharge, onClose, total, parts } = props;
  const cashInput = useRef<HTMLInputElement>(null);
  const splitInput = useRef<HTMLInputElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitDigits, setSplitDigits] = useState('');
  const isCash = method === 'EFECTIVO';
  const isFiado = method === 'FIADO';
  const methods: PosTenderMethod[] = props.fiadoAvailable !== null ? [...POS_PAYMENT_METHODS, 'FIADO'] : [...POS_PAYMENT_METHODS];
  const paidByParts = parts.reduce((sum, part) => sum + part.amount, 0);
  const remaining = total - paidByParts;
  const received = parseCashDigits(props.cashReceived);
  const change = changeFor(remaining, received);
  const splitAmount = parseCashDigits(splitDigits);
  const canAddPart = !props.saving && splitAmount > 0 && splitAmount < remaining && parts.length < MAX_TENDERS - 1;

  useEffect(() => {
    if (!props.open) {
      setSplitOpen(false);
      setSplitDigits('');
      return;
    }
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const timer = window.setTimeout(() => (splitOpen ? splitInput.current : isCash ? cashInput.current : confirmButton.current)?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [props.open, isCash, splitOpen]);

  function addPart() {
    if (!canAddPart) return;
    props.onAddPart({ method, amount: splitAmount, authCode: isCash || isFiado ? undefined : props.authCode.trim() || undefined });
    setSplitDigits('');
    setSplitOpen(false);
    props.onAuthCodeChange('');
    onCashChange('');
    // Lo más común es pagar el resto con otro medio: si fue efectivo, se sugiere débito, y viceversa.
    onMethodChange(isCash ? 'TARJETA_DEBITO' : 'EFECTIVO');
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    // En el campo del código de autorización las letras se escriben, no eligen medio.
    const typingText = target.dataset.freeText === 'true';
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
      if (target.tagName === 'BUTTON') return;
      event.preventDefault();
      if (target === splitInput.current) addPart();
      else if (props.canCharge) onCharge();
    }
  }

  function pressKey(key: string) {
    onCashChange(`${props.cashReceived}${key}`.replace(/^0+(?=\d)/, '').slice(0, 9));
  }

  return (
    <Dialog open={props.open} onOpenChange={(next) => { if (!next && !props.saving) onClose(); }}>
      <DialogContent className="theme-saas-light max-w-xl" showClose={false} onKeyDown={handleKeyDown} initialFocus={() => window.matchMedia('(pointer: coarse)').matches ? true : (isCash ? cashInput : confirmButton).current}>
        <DialogTitle className="sr-only">Cobrar la venta</DialogTitle>
        <DialogDescription className="sr-only">Elige el medio de pago, ingresa el efectivo recibido y confirma el cobro. Puedes dividir el pago entre varios medios{props.fiadoAvailable !== null ? ' o dejar una parte fiada' : ''}.</DialogDescription>

        <div className="rounded-2xl bg-primary p-5 text-primary-foreground">
          <p className="text-[11px] font-medium tracking-wide uppercase opacity-70">Total a pagar · {props.itemCount} {props.itemCount === '1' ? 'unidad' : 'unidades'}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-5xl" aria-live="polite">{formatCurrency(total)}</p>
          {parts.length > 0 && (
            <p className="mt-1 text-sm opacity-90" aria-live="polite">Falta por pagar: <span className="font-semibold tabular-nums">{formatCurrency(remaining)}</span></p>
          )}
        </div>

        {parts.length > 0 && (
          <ul aria-label="Partes ya cobradas" className="mt-3 divide-y rounded-xl border">
            {parts.map((part, index) => (
              <li key={`${part.method}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  {POS_TENDER_METHOD_LABELS[part.method]}
                  {part.authCode && <span className="ml-2 text-xs text-muted-foreground">N° {part.authCode}</span>}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{formatCurrency(part.amount)}</span>
                  <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`Quitar la parte en ${POS_TENDER_METHOD_LABELS[part.method]}`} disabled={props.saving} onClick={() => props.onRemovePart(index)}>
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div role="radiogroup" aria-label={parts.length > 0 ? 'Medio para lo que falta' : 'Medio de pago'} className={`mt-4 grid grid-cols-2 gap-2 ${methods.length > 4 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
          {methods.map((item) => (
            <Button
              key={item}
              type="button"
              role="radio"
              aria-checked={method === item}
              variant={method === item ? 'default' : 'outline'}
              className="h-12 flex-col gap-0 text-sm"
              disabled={props.saving}
              onClick={() => onMethodChange(item)}
            >
              {POS_TENDER_METHOD_LABELS[item]}
              <kbd className="text-[10px] font-normal opacity-70 pointer-coarse:hidden">{METHOD_KEYS[item]}</kbd>
            </Button>
          ))}
        </div>

        {splitOpen ? (
          <div className="mt-4 space-y-2 rounded-xl border border-dashed p-3">
            <label htmlFor="pos-split-amount" className="text-sm font-medium">
              {isFiado ? 'Monto que queda fiado' : `Monto que paga con ${POS_TENDER_METHOD_LABELS[method].toLowerCase()}`}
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
                  : 'Cobra ese monto en el terminal y luego elige el medio para lo que falta.'}{' '}
              Debe ser menor a {formatCurrency(remaining)}.
            </p>
          </div>
        ) : (
          parts.length < MAX_TENDERS - 1 && (
            <Button type="button" variant="ghost" className="mt-3 h-10 px-2 text-sm" disabled={props.saving} onClick={() => setSplitOpen(true)}>
              <Split className="mr-2 size-4" aria-hidden="true" /> Dividir el pago entre varios medios
              <kbd className="ml-2 text-[10px] opacity-70 pointer-coarse:hidden">P</kbd>
            </Button>
          )
        )}

        {isCash ? (
          <div className="mt-4 space-y-3">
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
              className="h-16 text-right text-4xl font-semibold tabular-nums"
              aria-label="Efectivo recibido"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={props.saving} onClick={() => onCashChange(String(remaining))}>
                Exacto <kbd className="ml-2 text-[10px] opacity-70 pointer-coarse:hidden">X</kbd>
              </Button>
              {suggestTenders(remaining).map((amount) => (
                <Button key={amount} type="button" variant="outline" disabled={props.saving} onClick={() => onCashChange(String(amount))}>
                  {formatCurrency(amount)}
                </Button>
              ))}
              <Button type="button" variant="ghost" disabled={props.saving} onClick={() => onCashChange('')}>Borrar</Button>
            </div>
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Teclado táctil</summary>
              <div className="grid grid-cols-3 gap-1">
                {KEYPAD.map((key) => (
                  <Button key={key} type="button" variant="outline" className="h-12 text-lg" disabled={props.saving} onClick={() => pressKey(key)}>{key}</Button>
                ))}
                <Button type="button" variant="outline" className="col-span-3 h-12" aria-label="Borrar último dígito" disabled={props.saving} onClick={() => onCashChange(props.cashReceived.slice(0, -1))}>
                  <Delete className="size-5" />
                </Button>
              </div>
            </details>
            <div
              className={`flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border px-4 py-4 ${
                change < 0 ? 'border-danger/25 bg-danger-soft text-danger' : 'border-success/25 bg-success-soft text-success'
              }`}
            >
              <span className="text-lg font-semibold">{change < 0 ? 'Falta' : 'Vuelto'}</span>
              <span className="text-3xl font-bold tabular-nums [overflow-wrap:anywhere] sm:text-5xl" aria-live="polite">{formatCurrency(Math.abs(change))}</span>
            </div>
          </div>
        ) : isFiado ? (
          <div className="mt-4 space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
            <p>
              {parts.length > 0 ? formatCurrency(remaining) : 'El total'} queda como deuda del cliente. Se cobra después en esta caja («Cobrar fiado») o en Tesorería.
            </p>
            <p className="font-medium">Fiado disponible: {formatCurrency(props.fiadoAvailable ?? 0)}</p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
              Cobra {parts.length > 0 ? formatCurrency(remaining) : 'primero'} en el terminal de pagos y confirma aquí cuando salga aprobado: el sistema no se conecta al terminal.
            </p>
            <div className="space-y-1">
              <label htmlFor="pos-auth-code" className="text-sm font-medium">N° de operación del voucher <span className="font-normal text-muted-foreground">(opcional)</span></label>
              <Input
                id="pos-auth-code"
                data-free-text="true"
                autoComplete="off"
                maxLength={40}
                disabled={props.saving}
                value={props.authCode}
                onChange={(event) => props.onAuthCodeChange(event.target.value)}
                placeholder="Sirve para cuadrar con el cierre del terminal"
              />
            </div>
          </div>
        )}

        {props.blockedReason && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{props.blockedReason}</p>}

        <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
          <Button type="button" variant="outline" className="h-14" disabled={props.saving} onClick={onClose}>
            Volver <kbd className="ml-2 text-[10px] opacity-70 pointer-coarse:hidden">Esc</kbd>
          </Button>
          <Button ref={confirmButton} type="button" className="min-h-14 whitespace-normal text-base sm:text-lg" disabled={!props.canCharge} onClick={onCharge}>
            {props.saving
              ? 'Emitiendo boleta…'
              : isFiado
                ? `Dejar ${formatCurrency(remaining)} fiado y emitir`
                : parts.length > 0 ? `Cobrar ${formatCurrency(remaining)} y emitir` : `Cobrar ${formatCurrency(total)}`}
            {!props.saving && <kbd className="ml-3 rounded border border-primary-foreground/40 px-1 text-[10px] pointer-coarse:hidden">Enter</kbd>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
