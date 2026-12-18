import { z } from 'zod';
import { MAX_LINE_QUANTITY } from './cart';

/**
 * Ventas cobradas SIN CONEXIÓN (ADR 0022): la caja las guarda en el equipo y
 * las sube al volver la conexión con la MISMA clave idempotente con que se
 * cobraron, así que subirlas dos veces (dos pestañas, una respuesta perdida)
 * nunca duplica la boleta. El servidor sigue decidiendo todo: precio, impuesto,
 * stock y folio se resuelven al subir, y si el total ya no coincide con lo que
 * se cobró la venta queda «con problema» para que alguien la revise.
 *
 * Aquí solo hay reglas puras: el almacenamiento está en `offline-sales-store.ts`.
 */

/** Tope de ventas guardadas en un equipo: más que eso es una caja que lleva demasiado sin conexión. */
export const MAX_OFFLINE_SALES = 200;
/** Una venta guardada hace más de esto no se sube sola: hay que revisarla. */
export const MAX_OFFLINE_AGE_MS = 7 * 86_400_000;
/** Holgura para el reloj del equipo (una caja adelantada unos minutos no es un error). */
export const OFFLINE_CLOCK_SKEW_MS = 5 * 60_000;

export type OfflineSaleStatus = 'PENDING' | 'CONFLICT';

export interface OfflineTender {
  method: string;
  amount: number;
  authCode?: string;
  /** «Otro medio»: el nombre que escribió el cajero. */
  detail?: string;
}

/** Cuerpo de la venta tal como se cobró, sin la clave ni el bloque `offline` (se agregan al subir). */
export interface OfflineSalePayload {
  items: { productId: string; quantity: number; serials?: string[] }[];
  paymentMethod?: string;
  payments?: OfflineTender[];
  cashReceived?: number;
  customerRut?: string;
}

export interface OfflineSale {
  /** Clave idempotente de la venta: la misma con que se sube. */
  id: string;
  /** Turno en que se cobró (o al que se movió para subirla). */
  shiftId: string;
  /** Epoch ms del cobro en la caja. */
  capturedAt: number;
  /** Total que vio y cobró el cajero, con impuesto. */
  total: number;
  payload: OfflineSalePayload;
  /** Para mostrar y reimprimir el comprobante provisorio. */
  lines: { name: string; quantity: number; grossPrice: number }[];
  customerLabel: string;
  methodLabel: string;
  status: OfflineSaleStatus;
  /** Por qué el servidor no la aceptó (solo con `CONFLICT`). */
  error?: string;
}

const tenderSchema = z.object({
  method: z.string().min(1).max(40),
  amount: z.number().int().positive(),
  authCode: z.string().max(40).optional(),
  detail: z.string().max(40).optional(),
});

const offlineSaleSchema = z.object({
  id: z.string().min(1).max(100),
  shiftId: z.string().min(1).max(100),
  capturedAt: z.number().int().positive(),
  total: z.number().int().min(0),
  payload: z.object({
    items: z
      .array(z.object({ productId: z.string().min(1).max(100), quantity: z.number().positive().max(MAX_LINE_QUANTITY), serials: z.array(z.string().max(64)).max(500).optional() }))
      .min(1),
    paymentMethod: z.string().min(1).max(40).optional(),
    payments: z.array(tenderSchema).min(1).max(5).optional(),
    cashReceived: z.number().int().min(0).optional(),
    customerRut: z.string().max(20).optional(),
  }),
  lines: z.array(z.object({ name: z.string().max(300), quantity: z.number(), grossPrice: z.number() })).max(500),
  customerLabel: z.string().max(200),
  methodLabel: z.string().max(200),
  status: z.enum(['PENDING', 'CONFLICT']),
  error: z.string().max(500).optional(),
});

export type QueueResult = { ok: true; list: OfflineSale[] } | { ok: false; error: string };

/**
 * Medios que no se pueden cobrar sin conexión: el fiado necesita revisar el
 * límite del cliente en el servidor, y el cheque debe quedar en la cartera de
 * Tesorería en el momento (sus datos no se guardan en el equipo).
 */
export const OFFLINE_BLOCKED_METHODS: readonly string[] = ['FIADO', 'CHEQUE'];

/** Motivo por el que este cobro no se puede guardar sin conexión, o `null` si se puede. */
export function offlineTenderProblem(payload: Pick<OfflineSalePayload, 'paymentMethod' | 'payments'>): string | null {
  const methods = [payload.paymentMethod, ...(payload.payments ?? []).map((tender) => tender.method)];
  if (methods.includes('FIADO')) return 'El fiado necesita conexión: cobra con otro medio o espera a que vuelva internet';
  if (methods.includes('CHEQUE')) return 'El cheque necesita conexión: cobra con otro medio o espera a que vuelva internet';
  return null;
}

/** Agrega una venta cobrada sin conexión; nunca dos con la misma clave ni más del tope. */
export function queueOfflineSale(list: OfflineSale[], sale: OfflineSale): QueueResult {
  if (sale.payload.items.length === 0) return { ok: false, error: 'No hay productos en la venta' };
  if (list.some((item) => item.id === sale.id)) return { ok: true, list };
  const problem = offlineTenderProblem(sale.payload);
  if (problem) return { ok: false, error: problem };
  if (list.length >= MAX_OFFLINE_SALES) {
    return { ok: false, error: `Este equipo ya guarda ${MAX_OFFLINE_SALES} ventas sin conexión. Conéctalo para subirlas antes de seguir vendiendo` };
  }
  return { ok: true, list: [...list, sale] };
}

/** Pendientes de un turno, de la más antigua a la más nueva (el orden en que se suben). */
export function pendingForShift(list: OfflineSale[], shiftId: string): OfflineSale[] {
  return list.filter((sale) => sale.shiftId === shiftId && sale.status === 'PENDING').sort((a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id));
}

/** Lo que necesita a una persona: con problema, o guardadas en otro turno de este equipo. */
export function needsReview(list: OfflineSale[], shiftId: string): OfflineSale[] {
  return list.filter((sale) => sale.status === 'CONFLICT' || sale.shiftId !== shiftId).sort((a, b) => a.capturedAt - b.capturedAt);
}

export function removeOfflineSale(list: OfflineSale[], id: string): OfflineSale[] {
  return list.filter((sale) => sale.id !== id);
}

export function markOfflineConflict(list: OfflineSale[], id: string, error: string): OfflineSale[] {
  return list.map((sale) => (sale.id === id ? { ...sale, status: 'CONFLICT' as const, error: error.slice(0, 500) } : sale));
}

/** Vuelve a intentar una venta con problema, en el turno indicado (el suyo u otro abierto de este equipo). */
export function retryOfflineSale(list: OfflineSale[], id: string, shiftId: string): OfflineSale[] {
  return list.map((sale) => (sale.id === id ? { ...sale, shiftId, status: 'PENDING' as const, error: undefined } : sale));
}

/** Cuánto suman las ventas aún sin subir de un turno, y cuánto de eso entró en efectivo al cajón. */
export function offlineTotals(list: OfflineSale[], shiftId: string): { count: number; total: number; cash: number } {
  let count = 0;
  let total = 0;
  let cash = 0;
  for (const sale of list) {
    if (sale.shiftId !== shiftId) continue;
    count++;
    total += sale.total;
    if (sale.payload.payments) cash += sale.payload.payments.filter((tender) => tender.method === 'EFECTIVO').reduce((sum, tender) => sum + tender.amount, 0);
    else if (sale.payload.paymentMethod === 'EFECTIVO') cash += sale.total;
  }
  return { count, total, cash };
}

/**
 * Hora de cobro que declara la caja: no puede venir del futuro (con holgura
 * para el reloj) ni ser tan antigua que ya no corresponda subirla sola.
 */
export function offlineCaptureProblem(capturedAt: Date, now: Date): string | null {
  const at = capturedAt.getTime();
  if (!Number.isFinite(at)) return 'La hora de la venta sin conexión no es válida';
  if (at > now.getTime() + OFFLINE_CLOCK_SKEW_MS) return 'La hora de la venta sin conexión está en el futuro: revisa la hora del equipo';
  if (at < now.getTime() - MAX_OFFLINE_AGE_MS) return 'La venta sin conexión tiene más de 7 días: regístrala a mano después de revisarla';
  return null;
}

export function serializeOfflineSales(list: OfflineSale[]): string {
  return JSON.stringify(list);
}

/** Lee el almacenamiento del equipo: lo corrupto se descarta, nunca rompe la caja. */
export function parseOfflineSales(raw: string | null): OfflineSale[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const valid: OfflineSale[] = [];
    const seen = new Set<string>();
    for (const item of data) {
      const parsed = offlineSaleSchema.safeParse(item);
      if (parsed.success && !seen.has(parsed.data.id)) {
        seen.add(parsed.data.id);
        valid.push(parsed.data);
      }
    }
    return valid.slice(0, MAX_OFFLINE_SALES);
  } catch {
    return [];
  }
}
