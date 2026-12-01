import { planClosing, closeAccountingPeriod, reopenAccountingPeriod, PeriodClosingError } from '@/modules/accounting/services/period-closing.service';
import { calculateAndStoreF29 } from '@/lib/chile/f29';
import { createEntry, postEntry, JournalError } from '@/modules/accounting/services/journal.service';

/**
 * Cierre contable mensual: qué mes toca cerrar, que el F29 cerrado no se
 * recalcule con la tasa de PPM nueva y que un mes cerrado no reciba asientos.
 */

const mockTransaction = jest.fn();
jest.mock('@/lib/prisma', () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => mockTransaction(fn) },
}));

describe('planClosing', () => {
  const today = { year: 2026, month: 12 };

  it('sin períodos, propone el mes anterior al actual', () => {
    expect(planClosing([], today)).toEqual({ nextToClose: { year: 2026, month: 11 }, lastClosed: null });
  });

  it('propone el mes abierto más antiguo que ya terminó', () => {
    const plan = planClosing(
      [
        { year: 2026, month: 10, status: 'OPEN' },
        { year: 2026, month: 9, status: 'OPEN' },
        { year: 2026, month: 12, status: 'OPEN' },
      ],
      today
    );
    expect(plan.nextToClose).toEqual({ year: 2026, month: 9 });
  });

  it('sin abiertos terminados, propone el siguiente al último cerrado (aunque no tenga asientos)', () => {
    const plan = planClosing([{ year: 2026, month: 9, status: 'CLOSED' }, { year: 2026, month: 12, status: 'OPEN' }], today);
    expect(plan.nextToClose).toEqual({ year: 2026, month: 10 });
    expect(plan.lastClosed).toEqual({ year: 2026, month: 9, status: 'CLOSED' });
  });

  it('cruza el año: tras diciembre cerrado propone enero', () => {
    const plan = planClosing([{ year: 2025, month: 12, status: 'CLOSED' }], { year: 2026, month: 3 });
    expect(plan.nextToClose).toEqual({ year: 2026, month: 1 });
  });

  it('nunca propone el mes en curso', () => {
    const plan = planClosing([{ year: 2026, month: 11, status: 'CLOSED' }, { year: 2026, month: 12, status: 'OPEN' }], today);
    expect(plan.nextToClose).toBeNull();
  });
});

function taxRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    companyId: 'c1',
    year: 2026,
    month: 10,
    debitVat: 1900,
    creditVat: 0,
    previousRemanent: 0,
    remanentCredit: 0,
    ppmAmount: 100,
    determinedTax: 2000,
    netSales: 10000,
    honorariumRetentionAmount: 0,
    ppmRateBasisPoints: 100,
    frozenAt: null,
    calculatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function f29Db(initial: ReturnType<typeof taxRow> | null, ppmRateBasisPoints = 250) {
  let current = initial;
  return {
    taxPeriod: {
      findUnique: jest.fn(async ({ where }: { where: { companyId_year_month: { month: number } } }) =>
        where.companyId_year_month.month === 10 ? current : null
      ),
      upsert: jest.fn(async ({ create }: { create: Record<string, unknown> }) => taxRow(create)),
      updateMany: jest.fn(async ({ where, data }: { where: { frozenAt?: null }; data: Record<string, unknown> }) => {
        if (!current || (where.frozenAt === null && current.frozenAt !== null)) return { count: 0 };
        current = taxRow({ ...current, ...data });
        return { count: 1 };
      }),
    },
    companySettings: { findUnique: jest.fn(async () => ({ ppmRateBasisPoints })) },
    salesDocument: { findMany: jest.fn(async () => [{ dteType: 'FACTURA', netAmount: 10000, exemptAmount: 0, ivaAmount: 1900 }]) },
    purchaseDocument: { findMany: jest.fn(async () => []) },
    feeDocument: { findMany: jest.fn(async () => []) },
  };
}

describe('calculateAndStoreF29 — congelado al cierre', () => {
  it('un mes congelado devuelve lo guardado y no recalcula con la tasa actual', async () => {
    const frozenAt = new Date('2026-11-03T12:00:00Z');
    const db = f29Db(taxRow({ frozenAt, ppmRateBasisPoints: 100 }), 250);
    const result = await calculateAndStoreF29('c1', 2026, 10, { db: db as never });

    expect(result.ppmAmount).toBe(100);
    expect(result.ppmRateBasisPoints).toBe(100);
    expect(result.frozenAt).toEqual(frozenAt);
    expect(db.salesDocument.findMany).not.toHaveBeenCalled();
    expect(db.taxPeriod.upsert).not.toHaveBeenCalled();
  });

  it('al congelar, calcula con la tasa vigente y la guarda junto al F29', async () => {
    const db = f29Db(null, 250);
    const result = await calculateAndStoreF29('c1', 2026, 10, { db: db as never, freeze: true });

    expect(result.ppmAmount).toBe(250); // 10.000 × 2,5%
    expect(result.ppmRateBasisPoints).toBe(250);
    expect(result.frozenAt).toBeInstanceOf(Date);
    const call = db.taxPeriod.upsert.mock.calls[0]![0] as { create: Record<string, unknown> };
    expect(call.create).toMatchObject({ ppmRateBasisPoints: 250, netSales: 10000 });
    expect(call.create.frozenAt).toBeInstanceOf(Date);
  });

  it('un mes abierto se recalcula y queda sin congelar', async () => {
    const db = f29Db(taxRow(), 250);
    const result = await calculateAndStoreF29('c1', 2026, 10, { db: db as never });
    expect(result.ppmAmount).toBe(250);
    expect(result.frozenAt).toBeNull();
  });

  it('un recálculo normal nunca pisa un mes que se congeló mientras calculaba', async () => {
    const db = f29Db(taxRow(), 250);
    // El cierre se confirma entre la lectura inicial y la escritura.
    db.salesDocument.findMany.mockImplementationOnce(async () => {
      await db.taxPeriod.updateMany({ where: {}, data: { frozenAt: new Date(), ppmAmount: 100, ppmRateBasisPoints: 100 } });
      return [{ dteType: 'FACTURA', netAmount: 10000, exemptAmount: 0, ivaAmount: 1900 }];
    });
    const result = await calculateAndStoreF29('c1', 2026, 10, { db: db as never });
    expect(result.frozenAt).toBeInstanceOf(Date);
    expect(result.ppmAmount).toBe(100);
  });
});

describe('asientos en un mes cerrado', () => {
  const lines = [
    { accountId: 'acc-1', debit: 1000, credit: 0 },
    { accountId: 'acc-1', debit: 0, credit: 1000 },
  ];

  function journalTx(periodStatus: string, laterClosed: { year: number; month: number } | null = null) {
    return {
      accountingPeriod: {
        upsert: jest.fn(async () => ({ id: 'p1', status: periodStatus })),
        findFirst: jest.fn(async () => laterClosed),
      },
      account: { findMany: jest.fn(async () => [{ id: 'acc-1', code: '1', name: 'Cuenta', isPostable: true, isActive: true }]) },
      journalEntrySequence: { upsert: jest.fn(async () => ({ currentNumber: 1 })) },
      journalEntry: { create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, lines: [] })) },
    };
  }

  const input = { companyId: 'c1', date: new Date('2026-10-15T15:00:00Z'), description: 'Test', sourceType: 'MANUAL' as const, lines };

  it('rechaza un asiento en un período cerrado', async () => {
    const tx = journalTx('CLOSED');
    await expect(createEntry(tx as never, input)).rejects.toThrow(/cerrado/);
    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rechaza un asiento en un mes sin fila si uno posterior ya está cerrado', async () => {
    const tx = journalTx('OPEN', { year: 2026, month: 11 });
    await expect(createEntry(tx as never, input)).rejects.toThrow(JournalError);
    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('no contabiliza un borrador que quedó en un mes cerrado', async () => {
    const tx = {
      journalEntry: {
        findUnique: jest.fn(async () => ({ id: 'e1', companyId: 'c1', periodId: 'p1', status: 'DRAFT', lines }) ),
        update: jest.fn(),
      },
      accountingPeriod: { findFirst: jest.fn(async () => ({ status: 'CLOSED', year: 2026, month: 10 })) },
    };
    await expect(postEntry(tx as never, 'e1')).rejects.toThrow(/cerrado/);
    expect(tx.journalEntry.update).not.toHaveBeenCalled();
  });
});

describe('closeAccountingPeriod / reopenAccountingPeriod', () => {
  const now = new Date('2026-12-01T15:00:00Z');

  function closingTx(periods: Array<{ year: number; month: number; status: string }>, lockedStatus = 'OPEN', drafts = 0) {
    return {
      accountingPeriod: {
        findMany: jest.fn(async () => periods),
        upsert: jest.fn(async () => ({ id: 'p1' })),
        findFirst: jest.fn(async () => ({ id: 'p1', status: lockedStatus })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      $queryRaw: jest.fn(async () => []),
      $executeRaw: jest.fn(async () => 0),
      journalEntry: { count: jest.fn(async () => drafts) },
      taxPeriod: {
        findUnique: jest.fn(async (_args: unknown): Promise<ReturnType<typeof taxRow> | null> => null),
        upsert: jest.fn(async ({ create }: { create: Record<string, unknown> }) => taxRow(create)),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      companySettings: { findUnique: jest.fn(async () => ({ ppmRateBasisPoints: 100 })) },
      salesDocument: { findMany: jest.fn(async () => []) },
      purchaseDocument: { findMany: jest.fn(async () => []) },
      feeDocument: { findMany: jest.fn(async () => []) },
    };
  }

  function useTx(tx: unknown) {
    mockTransaction.mockImplementation((fn: (client: unknown) => unknown) => fn(tx));
  }

  it('cierra el mes que corresponde, congela su F29 y deja quién cerró', async () => {
    const tx = closingTx([{ year: 2026, month: 11, status: 'OPEN' }]);
    useTx(tx);
    const { f29 } = await closeAccountingPeriod('c1', 'u1', { year: 2026, month: 11 }, now);

    expect(f29.frozenAt).toBeInstanceOf(Date);
    expect(tx.$executeRaw).toHaveBeenCalled(); // un cierre a la vez por empresa
    expect(tx.$queryRaw).toHaveBeenCalled(); // FOR UPDATE sobre la fila del período
    // Primer cierre: también calcula (sin congelar) el F29 de octubre, para el remanente.
    const upserts = tx.taxPeriod.upsert.mock.calls.map(([args]) => (args as { create: { month: number; frozenAt: Date | null } }).create);
    expect(upserts.map((row) => [row.month, row.frozenAt === null])).toEqual([[10, true], [11, false]]);
  });

  it('si el mes anterior ya está congelado, no lo recalcula', async () => {
    const tx = closingTx([{ year: 2026, month: 10, status: 'CLOSED' }, { year: 2026, month: 11, status: 'OPEN' }]);
    tx.taxPeriod.findUnique.mockImplementation(async (args: unknown) =>
      (args as { where: { companyId_year_month: { month: number } } }).where.companyId_year_month.month === 10
        ? taxRow({ frozenAt: new Date(), remanentCredit: 500 })
        : null
    );
    useTx(tx);
    const { f29 } = await closeAccountingPeriod('c1', 'u1', { year: 2026, month: 11 }, now);
    expect(f29.previousRemanent).toBe(500);
    expect(tx.taxPeriod.upsert).toHaveBeenCalledTimes(1);
    expect(tx.accountingPeriod.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', companyId: 'c1' },
      data: { status: 'CLOSED', closedAt: now, closedByUserId: 'u1' },
    });
  });

  it('no deja saltarse un mes', async () => {
    useTx(closingTx([{ year: 2026, month: 10, status: 'OPEN' }]));
    await expect(closeAccountingPeriod('c1', 'u1', { year: 2026, month: 11 }, now)).rejects.toThrow(/10\/2026/);
  });

  it('no cierra el mes en curso', async () => {
    useTx(closingTx([{ year: 2026, month: 11, status: 'CLOSED' }]));
    await expect(closeAccountingPeriod('c1', 'u1', { year: 2026, month: 12 }, now)).rejects.toThrow(PeriodClosingError);
  });

  it('no cierra con asientos en borrador', async () => {
    const tx = closingTx([{ year: 2026, month: 11, status: 'OPEN' }], 'OPEN', 2);
    useTx(tx);
    await expect(closeAccountingPeriod('c1', 'u1', { year: 2026, month: 11 }, now)).rejects.toThrow(/borrador/);
    expect(tx.accountingPeriod.updateMany).not.toHaveBeenCalled();
  });

  it('reabre solo el último mes cerrado y descongela su F29', async () => {
    const periods = [
      { year: 2026, month: 10, status: 'CLOSED' },
      { year: 2026, month: 11, status: 'CLOSED' },
    ];
    let tx = closingTx(periods);
    useTx(tx);
    await expect(reopenAccountingPeriod('c1', { year: 2026, month: 10 }, now)).rejects.toThrow(/11\/2026/);

    tx = closingTx(periods);
    useTx(tx);
    await reopenAccountingPeriod('c1', { year: 2026, month: 11 }, now);
    expect(tx.taxPeriod.updateMany).toHaveBeenCalledWith({ where: { companyId: 'c1', year: 2026, month: 11 }, data: { frozenAt: null } });
  });

  it('no reabre un período bloqueado', async () => {
    useTx(closingTx([{ year: 2026, month: 11, status: 'LOCKED' }]));
    await expect(reopenAccountingPeriod('c1', { year: 2026, month: 11 }, now)).rejects.toThrow(/bloqueado/);
  });
});
