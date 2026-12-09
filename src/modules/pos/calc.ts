import { CASH_PAYMENT_METHODS, MIXED_PAYMENT_METHOD, type PosPaymentMethod } from './schema';

/**
 * Aritmética del arqueo, sin dependencias de servidor para que sea testeable.
 *
 * Es el cálculo que decide si un cajero tiene un faltante: enterrarlo dentro de
 * una consulta a Prisma lo dejaba fuera del alcance de cualquier test.
 */

export interface CashDrawerInput {
  initialAmount: number;
  cashSales: number;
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
  return input.initialAmount + input.cashSales + input.inflows - input.outflows;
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
  method: PosPaymentMethod;
  amount: number;
  authCode?: string;
}

export interface TenderInput {
  paymentMethod?: PosPaymentMethod;
  payments?: { method: PosPaymentMethod; amount: number; authCode?: string }[];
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
      ? input.payments.map((tender) => ({ method: tender.method, amount: tender.amount, authCode: tender.authCode?.trim() || undefined }))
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
    return { ok: true, tenders, cashPortion, change: received - cashPortion, documentMethod };
  }
  return { ok: true, tenders, cashPortion: 0, change: 0, documentMethod };
}

/** Medios que no entran al cajón y que el cajero puede cuadrar contra el terminal o la cartola. */
export const DECLARABLE_METHODS = ['TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA'] as const;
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
