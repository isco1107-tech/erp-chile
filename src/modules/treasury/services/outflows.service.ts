import type { Prisma, PaymentMethodType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { dueDateToIso, isoToDueDate } from '@/lib/member-billing/calc';
import { allocationProblem, outflowShapeProblem, unallocatedOf } from '@/lib/treasury/outflows';
import { postOutflowEntry } from '@/modules/accounting/posting-rules/treasury-posting';
import { isLedgerActive, reverseDocumentEntries } from '@/modules/accounting/posting-rules/shared';
import type { OutflowData } from '../schema';

/** Error con mensaje ya listo para mostrarle a la persona. */
export class OutflowError extends Error {}

export interface OutflowRow {
  id: string;
  kind: 'EXPENSE' | 'TRANSFER';
  dateIso: string;
  amount: number;
  concept: string;
  method: PaymentMethodType;
  fromBankAccountName: string | null;
  toBankAccountName: string | null;
  expenseAccountLabel: string | null;
  counterpartyName: string | null;
  counterpartyRut: string | null;
  operationRef: string | null;
  traceNote: string | null;
  hasAttachment: boolean;
  attachmentName: string | null;
  status: 'ACTIVE' | 'VOIDED';
  voidReason: string | null;
  hasJournalEntry: boolean;
  sources: Array<{ billingPaymentId: string; amount: number; personName: string; concept: string; paidOnIso: string; receiptNo: number | null }>;
}

export interface TraceablePayment {
  id: string;
  personName: string;
  concept: string;
  paidOnIso: string;
  amount: number;
  remaining: number;
  receiptNo: number | null;
}

/** Lo ya asignado a egresos ACTIVOS, por pago. Un egreso anulado devuelve su trazabilidad. */
async function allocatedByPayment(db: Prisma.TransactionClient | typeof prisma, companyId: string, paymentIds: string[]): Promise<Map<string, number>> {
  if (paymentIds.length === 0) return new Map();
  const rows = await db.treasuryOutflowSource.groupBy({
    by: ['billingPaymentId'],
    where: { companyId, billingPaymentId: { in: paymentIds }, outflow: { status: 'ACTIVE' } },
    _sum: { amount: true },
  });
  return new Map(rows.map((r) => [r.billingPaymentId, r._sum.amount ?? 0]));
}

async function assertBankAccount(companyId: string, id: string | null): Promise<void> {
  if (!id) return;
  const account = await prisma.bankAccount.findFirst({ where: { id, companyId }, select: { id: true } });
  if (!account) throw new OutflowError('La cuenta bancaria no existe');
}

export async function createOutflow(companyId: string, userId: string, data: OutflowData): Promise<{ id: string; journalEntryId: string | null }> {
  const problem = outflowShapeProblem({
    kind: data.kind,
    amount: data.amount,
    method: data.method,
    fromBankAccountId: data.fromBankAccountId,
    toBankAccountId: data.toBankAccountId,
    expenseAccountId: data.expenseAccountId,
  });
  if (problem) throw new OutflowError(problem);
  await Promise.all([assertBankAccount(companyId, data.fromBankAccountId), assertBankAccount(companyId, data.toBankAccountId)]);

  if (data.expenseAccountId) {
    const account = await prisma.account.findFirst({ where: { id: data.expenseAccountId, companyId, isActive: true }, select: { id: true, isPostable: true } });
    if (!account || !account.isPostable) throw new OutflowError('La cuenta contable elegida no existe o no admite movimientos');
  }

  return prisma.$transaction(async (tx) => {
    if (data.kind === 'EXPENSE' && !data.expenseAccountId && (await isLedgerActive(tx, companyId))) {
      throw new OutflowError('Elige la cuenta contable de gasto a la que se carga este egreso');
    }

    // Trazabilidad: se bloquean los pagos (en orden fijo, sin interbloqueos) antes de calcular lo disponible.
    const ids = [...new Set(data.sources.map((s) => s.billingPaymentId))].sort();
    if (ids.length > 0) {
      for (const id of ids) await tx.$queryRaw`SELECT id FROM "BillingPayment" WHERE id = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
      const payments = await tx.billingPayment.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, amount: true } });
      const allocated = await allocatedByPayment(tx, companyId, ids);
      const remaining = new Map(payments.map((p) => [p.id, unallocatedOf(p.amount, allocated.get(p.id) ?? 0)]));
      const sourceProblem = allocationProblem(data.sources, remaining, data.amount);
      if (sourceProblem) throw new OutflowError(sourceProblem);
    }

    const outflow = await tx.treasuryOutflow.create({
      data: {
        companyId,
        kind: data.kind,
        date: isoToDueDate(data.date),
        amount: data.amount,
        concept: data.concept,
        method: data.method,
        fromBankAccountId: data.fromBankAccountId,
        toBankAccountId: data.kind === 'TRANSFER' ? data.toBankAccountId : null,
        expenseAccountId: data.kind === 'EXPENSE' ? data.expenseAccountId : null,
        counterpartyName: data.counterpartyName ?? null,
        counterpartyRut: data.counterpartyRut ?? null,
        operationRef: data.operationRef ?? null,
        traceNote: data.traceNote ?? null,
        createdById: userId,
        sources: { create: data.sources.map((s) => ({ companyId, billingPaymentId: s.billingPaymentId, amount: s.amount })) },
      },
      select: { id: true },
    });

    const journalEntryId = await postOutflowEntry(
      tx,
      companyId,
      { id: outflow.id, kind: data.kind, date: data.date, amount: data.amount, concept: data.concept, method: data.method, expenseAccountId: data.kind === 'EXPENSE' ? data.expenseAccountId : null },
      { createdByUserId: userId }
    );
    if (journalEntryId) await tx.treasuryOutflow.updateMany({ where: { id: outflow.id, companyId }, data: { journalEntryId } });
    return { id: outflow.id, journalEntryId };
  }, LOCKING_TX_OPTIONS);
}

/** Anula un egreso: se conserva en el historial, su asiento se reversa y sus cobros quedan libres otra vez. */
export async function voidOutflow(companyId: string, userId: string, id: string, reason: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const result = await tx.treasuryOutflow.updateMany({ where: { id, companyId, status: 'ACTIVE' }, data: { status: 'VOIDED', voidedAt: new Date(), voidReason: reason } });
    if (result.count === 0) throw new OutflowError('El egreso no existe o ya está anulado');
    await reverseDocumentEntries(tx, companyId, 'MANUAL', id, `Anulación de egreso: ${reason}`, userId);
  }, LOCKING_TX_OPTIONS);
}

export async function listOutflows(companyId: string, filter: { fromIso?: string; toIso?: string; includeVoided?: boolean } = {}): Promise<OutflowRow[]> {
  const rows = await prisma.treasuryOutflow.findMany({
    where: {
      companyId,
      ...(filter.includeVoided ? {} : { status: 'ACTIVE' }),
      ...(filter.fromIso || filter.toIso ? { date: { ...(filter.fromIso ? { gte: isoToDueDate(filter.fromIso) } : {}), ...(filter.toIso ? { lte: isoToDueDate(filter.toIso) } : {}) } } : {}),
    },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 500,
    include: {
      fromBankAccount: { select: { name: true } },
      toBankAccount: { select: { name: true } },
      expenseAccount: { select: { code: true, name: true } },
      sources: { include: { billingPayment: { select: { paidOn: true, receiptNo: true, person: { select: { name: true } }, charge: { select: { concept: true } } } } } },
    },
  });
  return rows.map((o) => ({
    id: o.id,
    kind: o.kind,
    dateIso: dueDateToIso(o.date),
    amount: o.amount,
    concept: o.concept,
    method: o.method,
    fromBankAccountName: o.fromBankAccount?.name ?? null,
    toBankAccountName: o.toBankAccount?.name ?? null,
    expenseAccountLabel: o.expenseAccount ? `${o.expenseAccount.code} ${o.expenseAccount.name}` : null,
    counterpartyName: o.counterpartyName,
    counterpartyRut: o.counterpartyRut,
    operationRef: o.operationRef,
    traceNote: o.traceNote,
    hasAttachment: o.attachmentRef !== null,
    attachmentName: o.attachmentName,
    status: o.status,
    voidReason: o.voidReason,
    hasJournalEntry: o.journalEntryId !== null,
    sources: o.sources.map((s) => ({
      billingPaymentId: s.billingPaymentId,
      amount: s.amount,
      personName: s.billingPayment.person.name,
      concept: s.billingPayment.charge.concept,
      paidOnIso: dueDateToIso(s.billingPayment.paidOn),
      receiptNo: s.billingPayment.receiptNo,
    })),
  }));
}

/** Pagos de Socios y Cobros que aún tienen plata sin asignar a un egreso, los más recientes primero. */
export async function listTraceablePayments(companyId: string, limit = 150): Promise<TraceablePayment[]> {
  const payments = await prisma.billingPayment.findMany({
    where: { companyId },
    orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    take: 400,
    select: { id: true, amount: true, paidOn: true, receiptNo: true, person: { select: { name: true } }, charge: { select: { concept: true } } },
  });
  const allocated = await allocatedByPayment(prisma, companyId, payments.map((p) => p.id));
  return payments
    .map((p) => ({ id: p.id, personName: p.person.name, concept: p.charge.concept, paidOnIso: dueDateToIso(p.paidOn), amount: p.amount, remaining: unallocatedOf(p.amount, allocated.get(p.id) ?? 0), receiptNo: p.receiptNo }))
    .filter((p) => p.remaining > 0)
    .slice(0, limit);
}

/** Cuentas contables de resultado (gasto o costo) que admiten movimientos: las que se pueden cargar con un egreso. */
export async function listExpenseAccounts(companyId: string): Promise<Array<{ id: string; label: string }>> {
  const accounts = await prisma.account.findMany({
    where: { companyId, isActive: true, isPostable: true, type: { in: ['EXPENSE', 'COST'] } },
    orderBy: { code: 'asc' },
    select: { id: true, code: true, name: true },
  });
  return accounts.map((a) => ({ id: a.id, label: `${a.code} · ${a.name}` }));
}

export async function setOutflowAttachment(companyId: string, id: string, ref: { url: string; name: string }): Promise<{ previous: string | null }> {
  const current = await prisma.treasuryOutflow.findFirst({ where: { id, companyId }, select: { attachmentRef: true } });
  if (!current) throw new OutflowError('El egreso no existe');
  await prisma.treasuryOutflow.updateMany({ where: { id, companyId }, data: { attachmentRef: ref.url, attachmentName: ref.name } });
  return { previous: current.attachmentRef };
}

export async function getOutflowAttachment(companyId: string, id: string): Promise<{ ref: string; name: string | null } | null> {
  const row = await prisma.treasuryOutflow.findFirst({ where: { id, companyId }, select: { attachmentRef: true, attachmentName: true } });
  return row?.attachmentRef ? { ref: row.attachmentRef, name: row.attachmentName } : null;
}
