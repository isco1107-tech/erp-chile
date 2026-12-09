import {
  MAX_OFFLINE_AGE_MS,
  MAX_OFFLINE_SALES,
  OFFLINE_CLOCK_SKEW_MS,
  markOfflineConflict,
  needsReview,
  offlineCaptureProblem,
  offlineTenderProblem,
  offlineTotals,
  parseOfflineSales,
  pendingForShift,
  queueOfflineSale,
  removeOfflineSale,
  retryOfflineSale,
  serializeOfflineSales,
  type OfflineSale,
} from '@/lib/pos/offline-sales';
import { ticketHeading } from '@/lib/pos/ticket';
import { offlineDiscardSchema, posSaleSchema } from '@/modules/pos/schema';

function sale(overrides: Partial<OfflineSale> = {}): OfflineSale {
  return {
    id: 'k-1',
    shiftId: 'shift-a',
    capturedAt: 1_700_000_000_000,
    total: 1190,
    payload: { items: [{ productId: 'p1', quantity: 1 }], paymentMethod: 'EFECTIVO', cashReceived: 2000 },
    lines: [{ name: 'Pan', quantity: 1, grossPrice: 1190 }],
    customerLabel: 'Consumidor final',
    methodLabel: 'Efectivo',
    status: 'PENDING',
    ...overrides,
  };
}

describe('cola de ventas sin conexión', () => {
  it('guarda una venta una sola vez por clave', () => {
    const first = queueOfflineSale([], sale());
    expect(first).toMatchObject({ ok: true });
    if (!first.ok) throw new Error('debía guardarse');
    const again = queueOfflineSale(first.list, sale({ total: 999 }));
    expect(again).toEqual({ ok: true, list: first.list });
  });

  it('no guarda una venta vacía, fiada ni más allá del tope', () => {
    expect(queueOfflineSale([], sale({ payload: { items: [], paymentMethod: 'EFECTIVO' } }))).toMatchObject({ ok: false });
    expect(queueOfflineSale([], sale({ payload: { items: [{ productId: 'p1', quantity: 1 }], paymentMethod: 'FIADO' } }))).toMatchObject({ ok: false, error: expect.stringContaining('fiado') });
    expect(queueOfflineSale([], sale({ payload: { items: [{ productId: 'p1', quantity: 1 }], payments: [{ method: 'EFECTIVO', amount: 190 }, { method: 'FIADO', amount: 1000 }], cashReceived: 190 } }))).toMatchObject({ ok: false });
    const full = Array.from({ length: MAX_OFFLINE_SALES }, (_, i) => sale({ id: `k-${i}` }));
    expect(queueOfflineSale(full, sale({ id: 'nueva' }))).toMatchObject({ ok: false, error: expect.stringContaining(String(MAX_OFFLINE_SALES)) });
  });

  it('el fiado es el único medio bloqueado sin conexión', () => {
    expect(offlineTenderProblem({ paymentMethod: 'EFECTIVO' })).toBeNull();
    expect(offlineTenderProblem({ payments: [{ method: 'TARJETA_DEBITO', amount: 1 }, { method: 'TRANSFERENCIA', amount: 1 }] })).toBeNull();
    expect(offlineTenderProblem({ paymentMethod: 'FIADO' })).toContain('conexión');
  });

  it('sube las pendientes del turno de la más antigua a la más nueva y separa las que necesitan revisión', () => {
    const list = [
      sale({ id: 'c', capturedAt: 30 }),
      sale({ id: 'a', capturedAt: 10 }),
      sale({ id: 'b', capturedAt: 20, status: 'CONFLICT', error: 'El precio cambió' }),
      sale({ id: 'otro', capturedAt: 5, shiftId: 'shift-b' }),
    ];
    expect(pendingForShift(list, 'shift-a').map((item) => item.id)).toEqual(['a', 'c']);
    expect(needsReview(list, 'shift-a').map((item) => item.id)).toEqual(['otro', 'b']);
  });

  it('marca, reintenta (también en otro turno) y quita ventas', () => {
    let list = [sale({ id: 'a' }), sale({ id: 'b' })];
    list = markOfflineConflict(list, 'a', 'x'.repeat(800));
    expect(list[0]).toMatchObject({ status: 'CONFLICT' });
    expect(list[0]!.error).toHaveLength(500);
    list = retryOfflineSale(list, 'a', 'shift-b');
    expect(list[0]).toMatchObject({ status: 'PENDING', shiftId: 'shift-b', error: undefined });
    expect(removeOfflineSale(list, 'a').map((item) => item.id)).toEqual(['b']);
  });

  it('suma por turno el total y la parte en efectivo aún sin registrar', () => {
    const list = [
      sale({ id: 'a', total: 1190 }),
      sale({ id: 'b', total: 5000, payload: { items: [{ productId: 'p1', quantity: 1 }], payments: [{ method: 'EFECTIVO', amount: 2000 }, { method: 'TARJETA_DEBITO', amount: 3000 }], cashReceived: 2000 } }),
      sale({ id: 'c', total: 800, payload: { items: [{ productId: 'p1', quantity: 1 }], paymentMethod: 'TRANSFERENCIA' }, status: 'CONFLICT' }),
      sale({ id: 'd', shiftId: 'shift-b', total: 9999 }),
    ];
    expect(offlineTotals(list, 'shift-a')).toEqual({ count: 3, total: 6990, cash: 3190 });
    expect(offlineTotals(list, 'shift-z')).toEqual({ count: 0, total: 0, cash: 0 });
  });

  it('acota la hora declarada por la caja', () => {
    const now = new Date('2026-12-09T15:00:00Z');
    expect(offlineCaptureProblem(new Date(now.getTime() - 3_600_000), now)).toBeNull();
    expect(offlineCaptureProblem(new Date(now.getTime() + OFFLINE_CLOCK_SKEW_MS - 1), now)).toBeNull();
    expect(offlineCaptureProblem(new Date(now.getTime() + OFFLINE_CLOCK_SKEW_MS + 1000), now)).toContain('futuro');
    expect(offlineCaptureProblem(new Date(now.getTime() - MAX_OFFLINE_AGE_MS - 1000), now)).toContain('7 días');
    expect(offlineCaptureProblem(new Date('no es fecha'), now)).toContain('no es válida');
  });

  it('lee el almacenamiento sin romperse: descarta lo corrupto y lo repetido', () => {
    const good = sale();
    expect(parseOfflineSales(serializeOfflineSales([good]))).toEqual([good]);
    expect(parseOfflineSales(null)).toEqual([]);
    expect(parseOfflineSales('{no es json')).toEqual([]);
    expect(parseOfflineSales('{"a":1}')).toEqual([]);
    const raw = JSON.stringify([good, { ...good }, { ...good, id: 'x', total: -5 }, { id: 'y' }]);
    expect(parseOfflineSales(raw)).toEqual([good]);
  });
});

describe('comprobante de una venta sin conexión', () => {
  it('nunca se imprime como boleta', () => {
    expect(ticketHeading({ stamped: false, provisional: true }).title).toBe('COMPROBANTE PROVISORIO');
    expect(ticketHeading({ stamped: true, provisional: true }).notice).toContain('no es boleta');
    expect(ticketHeading({ stamped: true }).title).toBe('BOLETA ELECTRÓNICA');
    expect(ticketHeading({ stamped: false }).title).toBe('COMPROBANTE DE VENTA');
  });
});

describe('esquemas de la venta sin conexión', () => {
  const base = { items: [{ productId: 'p1', quantity: 1 }], paymentMethod: 'EFECTIVO', cashReceived: 2000 };

  it('exige la clave idempotente con que se cobró', () => {
    const offline = { capturedAt: '2026-12-09T12:00:00.000Z', expectedTotal: 1190 };
    expect(posSaleSchema.safeParse({ ...base, offline }).success).toBe(false);
    expect(posSaleSchema.safeParse({ ...base, offline, idempotencyKey: 'k-1' }).success).toBe(true);
    expect(posSaleSchema.safeParse({ ...base, offline: { ...offline, capturedAt: 'ayer' }, idempotencyKey: 'k-1' }).success).toBe(false);
    expect(posSaleSchema.safeParse({ ...base, offline: { ...offline, expectedTotal: -1 }, idempotencyKey: 'k-1' }).success).toBe(false);
  });

  it('valida lo que queda en la bitácora al descartar', () => {
    const discard = { saleKey: 'k-1', originalShiftId: 'shift-a', capturedAt: '2026-12-09T12:00:00.000Z', total: 1190, methodLabel: 'Efectivo' };
    expect(offlineDiscardSchema.safeParse(discard).success).toBe(true);
    expect(offlineDiscardSchema.safeParse({ ...discard, saleKey: '' }).success).toBe(false);
    expect(offlineDiscardSchema.safeParse({ ...discard, total: 1.5 }).success).toBe(false);
  });
});
