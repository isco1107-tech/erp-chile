import { CASH_PAYMENT_METHODS, MAX_CHEQUE_DAYS_AHEAD, MIXED_PAYMENT_METHOD, POS_CREDIT_METHOD, type PosChequeInput, type PosTenderMethod } from './schema';

/**
 * Aritmética del arqueo, sin dependencias de servidor para que sea testeable.
 *
 * Es el cálculo que decide si un cajero tiene un faltante: enterrarlo dentro de
 * una consulta a Prisma lo dejaba fuera del alcance de cualquier test.
 */

export interface CashDrawerInput {
  initialAmount: number;
  cashSales: number;
  /** Efectivo de deudas cobradas en esta caja (fiado). */
  cashCollections?: number;
  inflows: number;
  outflows: number;
}

/**
 * Efectivo que debería haber físicamente en el cajón.
 *
 * Solo entra lo que se pagó en efectivo: débito, crédito y transferencia se
 * concilian contra el banco. Sumarlos aquí haría que toda caja apareciera con
 * un faltante gigante igual al monto cobrado con tarjeta.
 */
export function computeExpectedAmount(input: CashDrawerInput): number {
  return input.initialAmount + input.cashSales + (input.cashCollections ?? 0) + input.inflows - input.outflows;
}

/**
 * Descuadre: positivo es sobrante, negativo es faltante.
 * Siempre contado − esperado, nunca al revés: el signo es lo que distingue
 * "sobró plata" de "falta plata" en la bitácora.
 */
export function computeDifference(actualAmount: number, expectedAmount: number): number {
  return actualAmount - expectedAmount;
}

export interface PaymentTotal {
  method: string;
  total: number;
}

/**
 * Junta totales por medio de varias listas (ventas del turno + cobros de
 * deuda): el cierre del terminal de pagos incluye ambos.
 */
export function mergeMethodTotals(...lists: PaymentTotal[][]): PaymentTotal[] {
  const totals = new Map<string, number>();
  for (const row of lists.flat()) totals.set(row.method, (totals.get(row.method) ?? 0) + row.total);
  return [...totals].map(([method, total]) => ({ method, total }));
}

/** Suma solo lo cobrado en medios que entran al cajón. */
export function sumCashPayments(totals: PaymentTotal[]): number {
  return totals
    .filter((row) => (CASH_PAYMENT_METHODS as readonly string[]).includes(row.method))
    .reduce((sum, row) => sum + row.total, 0);
}

/** Vuelto a entregar. Nunca negativo: si falta dinero, la venta no debe cerrarse. */
export function computeChange(cashReceived: number, totalAmount: number): number {
  return Math.max(0, cashReceived - totalAmount);
}

export function isPaymentSufficient(cashReceived: number, totalAmount: number): boolean {
  return cashReceived >= totalAmount;
}

export interface Tender {
  method: PosTenderMethod;
  amount: number;
  authCode?: string;
  /** «Otro medio»: el nombre que escribió el cajero (Mercado Pago, gift card…). */
  detail?: string;
  /** «Cheque»: sus datos, para dejarlo en la cartera de Tesorería. */
  cheque?: PosChequeInput;
}

export interface TenderInput {
  paymentMethod?: PosTenderMethod;
  payments?: { method: PosTenderMethod; amount: number; authCode?: string; detail?: string; cheque?: PosChequeInput }[];
  cashReceived?: number;
}

export type TenderResolution =
  | {
      ok: true;
      tenders: Tender[];
      /** Lo que se pagó en efectivo: es lo único que entra al cajón. */
      cashPortion: number;
      /** Vuelto: efectivo recibido menos la parte en efectivo. */
      change: number;
      /** Lo que el cliente queda debiendo (fiado). No genera cobro. */
      creditPortion: number;
      /** Lo que se guarda en `SalesDocument.paymentMethod`. */
      documentMethod: string;
    }
  | { ok: false; error: string };

/**
 * Medio que se guarda en la boleta: el único medio usado, o «MIXTO» si hubo
 * dos distintos. Dos tarjetas de débito siguen siendo «débito». No necesita el
 * total, así que sirve también para comparar un reintento idempotente.
 */
export function documentMethodOf(input: TenderInput): string | null {
  if (input.payments && input.payments.length > 0) {
    const methods = new Set(input.payments.map((tender) => tender.method));
    return methods.size === 1 ? input.payments[0]!.method : MIXED_PAYMENT_METHOD;
  }
  return input.paymentMethod ?? null;
}

/** ¿El cobro deja una parte fiada? No necesita el total (sirve antes de calcularlo). */
export function hasCreditTender(input: TenderInput): boolean {
  return input.paymentMethod === POS_CREDIT_METHOD || (input.payments ?? []).some((tender) => tender.method === POS_CREDIT_METHOD);
}

/** ¿El cobro incluye un cheque? Un cheque puede protestarse, así que su cobro necesita asiento propio. */
export function hasChequeTender(input: TenderInput): boolean {
  return input.paymentMethod === 'CHEQUE' || (input.payments ?? []).some((tender) => tender.method === 'CHEQUE');
}

function creditPortionOf(tenders: Tender[]): number {
  return tenders.filter((tender) => tender.method === POS_CREDIT_METHOD).reduce((sum, tender) => sum + tender.amount, 0);
}

/** Parte en efectivo de un cobro, conocido el total (un solo medio en efectivo = el total). */
export function cashPortionOf(input: TenderInput, total: number): number {
  if (input.payments && input.payments.length > 0) {
    return input.payments.filter((tender) => (CASH_PAYMENT_METHODS as readonly string[]).includes(tender.method)).reduce((sum, tender) => sum + tender.amount, 0);
  }
  return input.paymentMethod && (CASH_PAYMENT_METHODS as readonly string[]).includes(input.paymentMethod) ? total : 0;
}

/**
 * Convierte lo que mandó la caja en las partes del cobro, contra el total que
 * calculó el SERVIDOR. Reglas:
 * - un solo medio (`paymentMethod`) paga el total;
 * - con `payments`, las partes deben sumar exactamente el total: si el precio
 *   cambió entre que la caja cargó el catálogo y el cobro, se rechaza, porque
 *   la parte con tarjeta ya pasó por el terminal con otro monto;
 * - el efectivo recibido debe cubrir la parte en efectivo (no el total) y el
 *   vuelto es la diferencia.
 */
export function resolveTenders(input: TenderInput, total: number): TenderResolution {
  const documentMethod = documentMethodOf(input);
  if (!documentMethod) return { ok: false, error: 'Selecciona una forma de pago' };

  const tenders: Tender[] =
    input.payments && input.payments.length > 0
      ? input.payments.map((tender) => ({
          method: tender.method,
          amount: tender.amount,
          authCode: tender.authCode?.trim() || undefined,
          detail: tender.method === 'OTRO' ? tender.detail?.trim() || undefined : undefined,
          cheque: tender.method === 'CHEQUE' ? tender.cheque : undefined,
        }))
      : [{ method: input.paymentMethod!, amount: total }];

  // Un solo medio paga el total tal cual (una venta de $0 sigue siendo posible, como antes).
  if (tenders.length > 1 && tenders.some((tender) => !Number.isInteger(tender.amount) || tender.amount <= 0)) {
    return { ok: false, error: 'Cada parte del pago debe ser mayor a cero' };
  }
  const paid = tenders.reduce((sum, tender) => sum + tender.amount, 0);
  if (paid !== total) {
    return { ok: false, error: 'Los medios de pago no suman el total de la venta (el precio pudo cambiar). Vuelve a abrir el cobro y revisa los montos' };
  }

  const cashPortion = cashPortionOf(input, total);
  if (cashPortion > 0) {
    const received = input.cashReceived ?? 0;
    if (received < cashPortion) {
      return { ok: false, error: tenders.length > 1 ? 'El efectivo recibido es menor a la parte en efectivo' : 'El efectivo recibido es menor al total de la venta' };
    }
    return { ok: true, tenders, cashPortion, change: received - cashPortion, creditPortion: creditPortionOf(tenders), documentMethod };
  }
  return { ok: true, tenders, cashPortion: 0, change: 0, creditPortion: creditPortionOf(tenders), documentMethod };
}

/** Día calendario (AAAA-MM-DD) de un instante en la zona horaria de la empresa. */
export function localDateKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * Problema con la fecha de cobro de un cheque que se recibe HOY, o `null` si
 * sirve: una fecha real, no anterior a hoy (un cheque al día lleva la fecha de
 * hoy) y no más allá de `maxDaysAhead` días (casi siempre un año mal escrito).
 */
export function chequeDueDateProblem(dueDate: string, todayKey: string, maxDaysAhead: number = MAX_CHEQUE_DAYS_AHEAD): string | null {
  const due = new Date(`${dueDate}T12:00:00Z`);
  // `Date` acepta el 31 de febrero y lo pasa a marzo: se exige que la fecha vuelva igual.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(due.getTime()) || due.toISOString().slice(0, 10) !== dueDate) {
    return 'La fecha de cobro del cheque no es válida';
  }
  if (dueDate < todayKey) return 'La fecha de cobro del cheque no puede ser anterior a hoy: si es al día, deja la fecha de hoy';
  const today = new Date(`${todayKey}T12:00:00Z`);
  if (due.getTime() - today.getTime() > maxDaysAhead * 86_400_000) return 'La fecha de cobro del cheque está demasiado lejos: revisa el año';
  return null;
}

/**
 * Medios que no son efectivo y que el cajero puede cuadrar al cerrar: contra
 * el terminal o la cartola (tarjetas, transferencias), contra los cheques que
 * hay en el cajón o contra lo que informan las otras plataformas.
 */
export const DECLARABLE_METHODS = ['TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'CHEQUE', 'OTRO'] as const;
export type DeclarableMethod = (typeof DECLARABLE_METHODS)[number];
export type DeclaredTenders = Partial<Record<DeclarableMethod, number>>;

/** Solo los medios conocidos con un entero no negativo; `null` si no se declaró nada. */
export function cleanDeclaredTenders(input: unknown): DeclaredTenders | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const clean: DeclaredTenders = {};
  for (const method of DECLARABLE_METHODS) {
    const value = (input as Record<string, unknown>)[method];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) clean[method] = value;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

export interface TenderCheckRow {
  method: DeclarableMethod;
  recorded: number;
  declared: number;
  /** Declarado − registrado: negativo = el terminal informa menos de lo que se registró. */
  difference: number;
}

/**
 * Cuadre por medio: lo registrado en el turno contra lo que el cajero leyó en
 * el cierre del terminal o la cartola. Solo para los medios que declaró.
 */
export function compareDeclaredTenders(recorded: PaymentTotal[], declared: DeclaredTenders | null): TenderCheckRow[] {
  if (!declared) return [];
  return DECLARABLE_METHODS.filter((method) => declared[method] !== undefined).map((method) => {
    const recordedTotal = recorded.filter((row) => row.method === method).reduce((sum, row) => sum + row.total, 0);
    const declaredTotal = declared[method] ?? 0;
    return { method, recorded: recordedTotal, declared: declaredTotal, difference: declaredTotal - recordedTotal };
  });
}

export interface DebtAllocation {
  documentId: string;
  amount: number;
}

/**
 * Reparte lo que paga el cliente entre sus documentos pendientes, del más
 * antiguo al más nuevo (los documentos vienen ya ordenados). Cada medio se
 * aplica en orden; una parte puede cubrir varios documentos. Devuelve, por
 * parte, cuánto va a cada documento. Lanza si se paga más de lo que se debe.
 */
export function allocateDebtPayment(
  documents: { id: string; pending: number }[],
  tenders: { amount: number }[],
): DebtAllocation[][] {
  const remaining = documents.map((document) => ({ id: document.id, pending: Math.max(0, document.pending) }));
  const owed = remaining.reduce((sum, document) => sum + document.pending, 0);
  const paying = tenders.reduce((sum, tender) => sum + tender.amount, 0);
  if (paying > owed) throw new Error('El pago supera lo que el cliente debe');
  let cursor = 0;
  return tenders.map((tender) => {
    let left = tender.amount;
    const parts: DebtAllocation[] = [];
    while (left > 0 && cursor < remaining.length) {
      const document = remaining[cursor]!;
      const take = Math.min(left, document.pending);
      if (take > 0) {
        parts.push({ documentId: document.id, amount: take });
        document.pending -= take;
        left -= take;
      }
      if (document.pending === 0) cursor += 1;
    }
    return parts;
  });
}
