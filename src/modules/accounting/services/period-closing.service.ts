import type { AccountingPeriodStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { calculateAndStoreF29, type F29Result } from '@/lib/chile/f29';
import { santiagoDateParts } from '@/lib/chile/timezone';
import type { TxClient } from './journal.service';

/**
 * Cierre contable mensual.
 *
 * Cerrar un mes deja su `AccountingPeriod` en CLOSED (la base rechaza desde
 * ahí todo asiento nuevo en ese mes: trigger `trg_journal_entry_period_open`)
 * y congela su F29 con la tasa de PPM vigente en ese momento.
 *
 * Los meses se cierran en orden y se reabren en orden inverso: el F29 de un
 * mes arrastra el remanente de crédito del anterior, así que cerrar marzo con
 * febrero abierto (o reabrir febrero con marzo cerrado) dejaría un remanente
 * congelado que ya no coincide con su origen.
 */

export class PeriodClosingError extends Error {}

export interface YearMonth {
  year: number;
  month: number;
}

export interface PeriodState extends YearMonth {
  status: AccountingPeriodStatus;
}

export interface ClosingPlan {
  /** El único mes que se puede cerrar ahora, o `null` si todos los meses terminados ya están cerrados. */
  nextToClose: YearMonth | null;
  /** El último mes cerrado, el único que se puede reabrir (si no está LOCKED). */
  lastClosed: PeriodState | null;
}

const key = ({ year, month }: YearMonth) => year * 12 + (month - 1);
const fromKey = (value: number): YearMonth => ({ year: Math.floor(value / 12), month: (value % 12) + 1 });

export function periodLabel({ year, month }: YearMonth): string {
  return `${String(month).padStart(2, '0')}/${year}`;
}

/**
 * Qué mes toca cerrar y cuál se puede reabrir. Pura, para poder probarla sin base.
 *
 * - Se cierra el mes ABIERTO más antiguo que ya terminó (en Santiago).
 * - Si no queda ninguno abierto, el siguiente al último cerrado; y si nunca se
 *   cerró nada, el mes anterior al actual.
 * - Nunca el mes en curso ni uno futuro.
 */
export function planClosing(periods: PeriodState[], today: YearMonth): ClosingPlan {
  const current = key(today);
  const sorted = [...periods].sort((a, b) => key(a) - key(b));

  const closed = sorted.filter((period) => period.status !== 'OPEN');
  const lastClosed = closed.at(-1) ?? null;

  const oldestOpen = sorted.find((period) => period.status === 'OPEN' && key(period) < current);
  let candidate: number;
  if (oldestOpen) candidate = key(oldestOpen);
  else if (lastClosed) candidate = key(lastClosed) + 1;
  else candidate = current - 1;

  // Un mes abierto anterior al último cerrado no debería existir (se cierra en
  // orden), pero si existe es el primero que hay que resolver.
  const nextToClose = candidate < current ? fromKey(candidate) : null;
  return { nextToClose, lastClosed: lastClosed ? { year: lastClosed.year, month: lastClosed.month, status: lastClosed.status } : null };
}

function sameMonth(a: YearMonth | null, b: YearMonth): boolean {
  return a !== null && a.year === b.year && a.month === b.month;
}

async function loadPlan(tx: TxClient, companyId: string, now: Date): Promise<ClosingPlan> {
  const periods = await tx.accountingPeriod.findMany({ where: { companyId }, select: { year: true, month: true, status: true } });
  const { year, month } = santiagoDateParts(now);
  return planClosing(periods, { year, month });
}

/**
 * Un cierre o una reapertura a la vez por empresa: `loadPlan` decide sobre
 * TODOS los meses, así que cerrar marzo mientras otro reabre febrero (filas
 * distintas) dejaría marzo congelado sobre un febrero abierto.
 */
async function lockCompanyClosing(tx: TxClient, companyId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`accounting-closing:${companyId}`}))`;
}

/** Toma la fila del período con `FOR UPDATE`: serializa contra asientos que entran (que la leen con `FOR SHARE`). */
async function lockPeriod(tx: TxClient, companyId: string, periodId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "AccountingPeriod" WHERE "id" = ${periodId} AND "companyId" = ${companyId} FOR UPDATE`;
}

export async function closeAccountingPeriod(
  companyId: string,
  userId: string,
  target: YearMonth,
  now: Date = new Date()
): Promise<{ f29: F29Result }> {
  return prisma.$transaction(async (tx) => {
    await lockCompanyClosing(tx, companyId);
    const plan = await loadPlan(tx, companyId, now);
    if (!sameMonth(plan.nextToClose, target)) {
      throw new PeriodClosingError(
        plan.nextToClose
          ? `Los meses se cierran en orden: el que corresponde ahora es ${periodLabel(plan.nextToClose)}`
          : 'No hay meses terminados por cerrar: el mes en curso se cierra cuando termine'
      );
    }

    const period = await tx.accountingPeriod.upsert({
      where: { companyId_year_month: { companyId, year: target.year, month: target.month } },
      update: {},
      create: { companyId, year: target.year, month: target.month, status: 'OPEN' },
      select: { id: true },
    });
    await lockPeriod(tx, companyId, period.id);

    const locked = await tx.accountingPeriod.findFirst({ where: { id: period.id, companyId }, select: { status: true } });
    if (locked?.status !== 'OPEN') throw new PeriodClosingError(`El período ${periodLabel(target)} ya está cerrado`);

    const drafts = await tx.journalEntry.count({ where: { companyId, periodId: period.id, status: 'DRAFT' } });
    if (drafts > 0) {
      throw new PeriodClosingError(
        `El período ${periodLabel(target)} tiene ${drafts} asiento(s) en borrador. Contabilízalos o elimínalos antes de cerrar`
      );
    }

    // El remanente que este mes arrastra sale del F29 del mes anterior. Si ese
    // no está congelado (primer cierre, o un mes sin asientos), se recalcula
    // ahora mismo para no congelar un remanente viejo o en 0. Congelado, la
    // llamada devuelve lo guardado sin tocarlo.
    const previous = target.month === 1 ? { year: target.year - 1, month: 12 } : { year: target.year, month: target.month - 1 };
    await calculateAndStoreF29(companyId, previous.year, previous.month, { db: tx });

    const f29 = await calculateAndStoreF29(companyId, target.year, target.month, { freeze: true, db: tx });

    await tx.accountingPeriod.updateMany({
      where: { id: period.id, companyId },
      data: { status: 'CLOSED', closedAt: now, closedByUserId: userId },
    });

    return { f29 };
  }, LOCKING_TX_OPTIONS);
}

export async function reopenAccountingPeriod(companyId: string, target: YearMonth, now: Date = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockCompanyClosing(tx, companyId);
    const plan = await loadPlan(tx, companyId, now);
    if (!sameMonth(plan.lastClosed, target)) {
      throw new PeriodClosingError(
        plan.lastClosed
          ? `Solo se puede reabrir el último mes cerrado (${periodLabel(plan.lastClosed)})`
          : 'No hay meses cerrados'
      );
    }
    if (plan.lastClosed?.status === 'LOCKED') {
      throw new PeriodClosingError(`El período ${periodLabel(target)} está bloqueado en forma definitiva y no se puede reabrir`);
    }

    const period = await tx.accountingPeriod.findFirst({
      where: { companyId, year: target.year, month: target.month },
      select: { id: true },
    });
    if (!period) throw new PeriodClosingError('Período no encontrado');
    await lockPeriod(tx, companyId, period.id);

    const reopened = await tx.accountingPeriod.updateMany({
      where: { id: period.id, companyId, status: 'CLOSED' },
      data: { status: 'OPEN', closedAt: null, closedByUserId: null },
    });
    if (reopened.count === 0) throw new PeriodClosingError(`El período ${periodLabel(target)} ya no está cerrado`);

    // El F29 vuelve a recalcularse con los documentos (y la tasa) del momento.
    await tx.taxPeriod.updateMany({ where: { companyId, year: target.year, month: target.month }, data: { frozenAt: null } });
  }, LOCKING_TX_OPTIONS);
}

export interface ClosingOverviewRow extends YearMonth {
  status: AccountingPeriodStatus;
  closedAt: Date | null;
  closedByName: string | null;
  entryCount: number;
}

export interface ClosingOverview {
  plan: ClosingPlan;
  rows: ClosingOverviewRow[];
  /** F29 del mes por cerrar, calculado ahora (todavía no congelado). */
  pendingF29: F29Result | null;
}

export async function getClosingOverview(companyId: string, now: Date = new Date()): Promise<ClosingOverview> {
  const periods = await prisma.accountingPeriod.findMany({
    where: { companyId },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    take: 24,
    select: {
      year: true,
      month: true,
      status: true,
      closedAt: true,
      closedByUser: { select: { name: true } },
      _count: { select: { entries: true } },
    },
  });
  const { year, month } = santiagoDateParts(now);
  const allStates = await prisma.accountingPeriod.findMany({ where: { companyId }, select: { year: true, month: true, status: true } });
  const plan = planClosing(allStates, { year, month });

  const pendingF29 = plan.nextToClose
    ? await calculateAndStoreF29(companyId, plan.nextToClose.year, plan.nextToClose.month)
    : null;

  return {
    plan,
    pendingF29,
    rows: periods.map((period) => ({
      year: period.year,
      month: period.month,
      status: period.status,
      closedAt: period.closedAt,
      closedByName: period.closedByUser?.name ?? null,
      entryCount: period._count.entries,
    })),
  };
}
