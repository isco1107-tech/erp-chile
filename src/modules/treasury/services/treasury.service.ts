import { getCompanyMoneySettings } from '@/modules/sales/tax-rate';
import { getRateBook } from '@/modules/currency/services/rates.service';
import { resolveForeignPayment } from '@/lib/currency/amounts';
import { prisma } from '@/lib/prisma';
import type {
  Contact,
  Payment,
  PaymentMethodType,
  PaymentStatus,
  Prisma,
  PurchaseDocument,
  SalesDocument,
} from '@prisma/client';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { startOfMonthSantiago } from '@/lib/chile/timezone';
import { postPurchasePaymentEntry, postSalesPaymentEntry } from '@/modules/accounting/posting-rules/treasury-posting';
import { reverseDocumentEntries } from '@/modules/accounting/posting-rules/shared';
import { resolveOpenBudgetLineId } from '@/modules/budgets/services/budgets.service';
import type { RegisterPaymentInput, RegisterSplitPaymentInput } from '../schema';
import { checkSplit } from '@/lib/payments/split';

interface RegisterPaymentData extends RegisterPaymentInput {
  paymentMethod: PaymentMethodType;
}

interface PaymentValue {
  /** Lo que abona al documento, en la unidad menor de la moneda base. */
  amount: number;
  currency?: string;
  foreignAmount?: number;
  exchangeRate?: number;
}

/**
 * Cuánto vale un pago en la moneda base. En la base es el monto tal cual; en
 * otra moneda el servidor lo valoriza (al tipo de cambio congelado del
 * documento si se paga en su moneda, o al vigente si no): el navegador nunca
 * fija el tipo de cambio.
 */
async function resolvePaymentValue(
  tx: Prisma.TransactionClient,
  companyId: string,
  data: RegisterPaymentData,
  pendingBalance: number,
  doc: { currency: string | null; exchangeRate: number | null },
): Promise<PaymentValue> {
  const { baseCurrency } = await getCompanyMoneySettings(companyId, tx);
  if (!data.currency || data.currency === baseCurrency) {
    if (data.amount === undefined) throw new Error('Ingrese un monto válido');
    return { amount: data.amount };
  }
  if (!data.foreignAmount) throw new Error('Ingrese un monto válido');
  const isDocumentCurrency = doc.currency === data.currency && !!doc.exchangeRate;
  const rate = isDocumentCurrency ? doc.exchangeRate : (await getRateBook(companyId, baseCurrency)).ratePerUnit[data.currency];
  if (!rate || !(rate > 0)) throw new Error(`No hay tipo de cambio para ${data.currency}. Revísalo en Tesorería → Monedas y tipo de cambio`);
  const { amountBase } = resolveForeignPayment({
    pendingBase: pendingBalance,
    base: baseCurrency,
    currency: data.currency,
    foreignMinor: data.foreignAmount,
    rate,
    isDocumentCurrency,
  });
  return { amount: amountBase, currency: data.currency, foreignAmount: data.foreignAmount, exchangeRate: rate };
}

/** La cuenta bancaria viene del cliente: se comprueba que sea de esta empresa. */
async function resolveBankAccountId(tx: Prisma.TransactionClient, companyId: string, bankAccountId: string | undefined): Promise<string | undefined> {
  if (!bankAccountId) return undefined;
  const account = await tx.bankAccount.findFirst({ where: { id: bankAccountId, companyId }, select: { id: true } });
  if (!account) throw new Error('Cuenta bancaria no encontrada');
  return account.id;
}

/**
 * Deuda vigente de un cliente: suma de `SalesDocument` emitidos y no pagados
 * en su totalidad. Alimenta tanto el resumen de CxC como la validación de
 * límite de crédito al emitir una venta nueva — por eso acepta un cliente de
 * transacción opcional, para poder correr atómicamente junto a la emisión.
 */
export async function getContactOutstandingBalance(
  companyId: string,
  contactId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<number> {
  const result = await db.salesDocument.aggregate({
    where: {
      companyId,
      contactId,
      status: 'ISSUED',
      paymentStatus: { not: 'PAID' },
      // Una Guía de Despacho no es su propia cuenta por cobrar: en el ciclo
      // guía + factura diferida (ver sales.service.ts), la factura que
      // formaliza la guía queda como un SalesDocument aparte, así que sumar
      // ambas duplicaría la misma venta económica.
      dteType: { not: 'GUIA_DESPACHO_52' },
    },
    _sum: { totalAmount: true, paidAmount: true },
  });
  return (result._sum.totalAmount ?? 0) - (result._sum.paidAmount ?? 0);
}

/**
 * `externalTx` permite encadenar este cobro dentro de una transacción más
 * amplia que ya está abierta (ej. el webhook de n8n, que necesita que el
 * cobro y el marcado del evento como procesado confirmen o reviertan juntos
 * — ver `n8n-handler.service.ts`). Sin ella, abre su propia transacción como
 * siempre.
 */
export async function registerSalesPayment(
  companyId: string,
  salesDocumentId: string,
  data: RegisterPaymentData,
  externalTx?: Prisma.TransactionClient
): Promise<Payment> {
  const run = async (tx: Prisma.TransactionClient): Promise<Payment> => {
    // Lock sobre el documento: sin él, dos cobros concurrentes leían el mismo
    // paidAmount y el segundo pisaba al primero, dando por pagado un documento
    // que no lo estaba.
    await tx.$queryRaw`SELECT id FROM "SalesDocument" WHERE id = ${salesDocumentId} AND "companyId" = ${companyId} FOR UPDATE`;

    const doc = await tx.salesDocument.findFirst({ where: { id: salesDocumentId, companyId } });
    if (!doc) throw new Error('Documento de venta no encontrado');
    if (doc.status !== 'ISSUED') throw new Error('Solo se pueden registrar cobros sobre documentos emitidos');

    const pendingBalance = doc.totalAmount - doc.paidAmount;
    const value = await resolvePaymentValue(tx, companyId, data, pendingBalance, doc);
    if (value.amount > pendingBalance) throw new Error('El monto cobrado supera el saldo pendiente del documento');

    const newPaidAmount = doc.paidAmount + value.amount;
    const paymentStatus: PaymentStatus = newPaidAmount >= doc.totalAmount ? 'PAID' : 'PARTIAL';
    const bankAccountId = await resolveBankAccountId(tx, companyId, data.bankAccountId);

    const payment = await tx.payment.create({
      data: {
        companyId,
        type: 'INCOME',
        contactId: doc.contactId,
        salesDocumentId: doc.id,
        amount: value.amount,
        currency: value.currency,
        foreignAmount: value.foreignAmount,
        exchangeRate: value.exchangeRate,
        paymentMethod: data.paymentMethod,
        paymentDate: data.paymentDate ? new Date(data.paymentDate) : undefined,
        referenceNumber: data.referenceNumber,
        bankAccount: data.bankAccount,
        bankAccountId,
        notes: data.notes,
      },
    });

    await tx.salesDocument.update({
      where: { id: doc.id },
      data: { paidAmount: newPaidAmount, paymentStatus },
    });

    await postSalesPaymentEntry(tx, companyId, payment);

    return payment;
  };

  if (externalTx) return run(externalTx);
  return prisma.$transaction(run, LOCKING_TX_OPTIONS);
}

/** Ver nota de `externalTx` en `registerSalesPayment`. */
export async function registerPurchasePayment(
  companyId: string,
  purchaseDocumentId: string,
  data: RegisterPaymentData,
  externalTx?: Prisma.TransactionClient
): Promise<Payment> {
  const run = async (tx: Prisma.TransactionClient): Promise<Payment> => {
    // Mismo lock que en cobros: evita que dos pagos concurrentes se pisen.
    await tx.$queryRaw`SELECT id FROM "PurchaseDocument" WHERE id = ${purchaseDocumentId} AND "companyId" = ${companyId} FOR UPDATE`;

    const doc = await tx.purchaseDocument.findFirst({ where: { id: purchaseDocumentId, companyId } });
    if (!doc) throw new Error('Documento de compra no encontrado');
    if (doc.status !== 'ISSUED') throw new Error('Solo se pueden registrar pagos sobre documentos registrados');
    // Matching de 3 vías: una factura que no cuadra con su Orden de Compra
    // no libera pago hasta que alguien con `purchases:override_match` la
    // fuerce explícitamente (pasa a OVERRIDDEN) o se corrija el documento.
    if (doc.matchStatus === 'MISMATCHED') {
      throw new Error(
        `El pago está bloqueado: esta factura no coincide con su Orden de Compra${doc.matchNotes ? ` (${doc.matchNotes})` : ''}`
      );
    }

    const pendingBalance = doc.totalAmount - doc.paidAmount;
    const value = await resolvePaymentValue(tx, companyId, data, pendingBalance, { currency: null, exchangeRate: null });
    if (value.amount > pendingBalance) throw new Error('El monto pagado supera el saldo pendiente del documento');

    const newPaidAmount = doc.paidAmount + value.amount;
    const paymentStatus: PaymentStatus = newPaidAmount >= doc.totalAmount ? 'PAID' : 'PARTIAL';
    const bankAccountId = await resolveBankAccountId(tx, companyId, data.bankAccountId);
    const budgetLineId = await resolveOpenBudgetLineId(tx, companyId, data.budgetLineId);

    const payment = await tx.payment.create({
      data: {
        companyId,
        type: 'EXPENSE',
        contactId: doc.contactId,
        purchaseDocumentId: doc.id,
        budgetLineId,
        amount: value.amount,
        currency: value.currency,
        foreignAmount: value.foreignAmount,
        exchangeRate: value.exchangeRate,
        paymentMethod: data.paymentMethod,
        paymentDate: data.paymentDate ? new Date(data.paymentDate) : undefined,
        referenceNumber: data.referenceNumber,
        bankAccount: data.bankAccount,
        bankAccountId,
        notes: data.notes,
      },
    });

    await tx.purchaseDocument.updateMany({
      where: { id: doc.id, companyId },
      data: { paidAmount: newPaidAmount, paymentStatus },
    });

    await postPurchasePaymentEntry(tx, companyId, payment);

    return payment;
  };

  if (externalTx) return run(externalTx);
  return prisma.$transaction(run, LOCKING_TX_OPTIONS);
}

/**
 * Cobro de un documento de venta con varios medios: cada parte es un cobro
 * normal (`registerSalesPayment`, con su lock, su validación de saldo y su
 * asiento), todas dentro de UNA transacción: si una parte falla (por ejemplo,
 * la suma supera el saldo), no queda ninguna.
 */
export async function registerSalesPaymentSplit(companyId: string, salesDocumentId: string, input: RegisterSplitPaymentInput): Promise<Payment[]> {
  return prisma.$transaction(async (tx) => {
    const doc = await tx.salesDocument.findFirst({ where: { id: salesDocumentId, companyId }, select: { totalAmount: true, paidAmount: true } });
    if (!doc) throw new Error('Documento de venta no encontrado');
    const check = checkSplit(input.parts, doc.totalAmount - doc.paidAmount);
    if (!check.ok) throw new Error(check.error);
    const payments: Payment[] = [];
    for (const part of input.parts) payments.push(await registerSalesPayment(companyId, salesDocumentId, splitPartData(part, input), tx));
    return payments;
  }, LOCKING_TX_OPTIONS);
}

/** Pago a proveedor con varios medios. Mismas reglas que `registerSalesPaymentSplit`. */
export async function registerPurchasePaymentSplit(companyId: string, purchaseDocumentId: string, input: RegisterSplitPaymentInput): Promise<Payment[]> {
  return prisma.$transaction(async (tx) => {
    const doc = await tx.purchaseDocument.findFirst({ where: { id: purchaseDocumentId, companyId }, select: { totalAmount: true, paidAmount: true } });
    if (!doc) throw new Error('Documento de compra no encontrado');
    const check = checkSplit(input.parts, doc.totalAmount - doc.paidAmount);
    if (!check.ok) throw new Error(check.error);
    const payments: Payment[] = [];
    for (const part of input.parts) payments.push(await registerPurchasePayment(companyId, purchaseDocumentId, { ...splitPartData(part, input), budgetLineId: input.budgetLineId }, tx));
    return payments;
  }, LOCKING_TX_OPTIONS);
}

function splitPartData(part: RegisterSplitPaymentInput['parts'][number], input: RegisterSplitPaymentInput): RegisterPaymentData {
  return {
    amount: part.amount,
    paymentMethod: part.paymentMethod,
    referenceNumber: part.referenceNumber || undefined,
    // El efectivo no pasa por una cuenta bancaria.
    bankAccountId: part.paymentMethod === 'EFECTIVO' ? undefined : part.bankAccountId,
    bankAccount: part.paymentMethod === 'EFECTIVO' ? undefined : input.bankAccount,
    paymentDate: input.paymentDate,
    notes: input.notes,
  };
}

/**
 * Deja sin efecto un cobro o pago ya registrado (cheque protestado o anulado):
 * reversa su asiento, crea el movimiento compensatorio —mismo patrón que la
 * anulación de una venta— y devuelve el saldo al documento. Nunca borra el
 * pago original: el historial de tesorería queda completo.
 */
export async function reversePayment(tx: Prisma.TransactionClient, companyId: string, paymentId: string, note: string, userId?: string): Promise<Payment> {
  const payment = await tx.payment.findFirst({ where: { id: paymentId, companyId } });
  if (!payment) throw new Error('Pago no encontrado');

  if (payment.salesDocumentId) {
    await tx.$queryRaw`SELECT id FROM "SalesDocument" WHERE id = ${payment.salesDocumentId} AND "companyId" = ${companyId} FOR UPDATE`;
    const doc = await tx.salesDocument.findFirst({ where: { id: payment.salesDocumentId, companyId } });
    if (!doc) throw new Error('Documento de venta no encontrado');
    if (doc.status !== 'ISSUED') throw new Error('El documento está anulado: su cobro ya se reversó con la anulación');
    const paidAmount = Math.max(0, doc.paidAmount - payment.amount);
    await tx.salesDocument.updateMany({
      where: { id: doc.id, companyId },
      data: { paidAmount, paymentStatus: paidAmount <= 0 ? 'UNPAID' : paidAmount >= doc.totalAmount ? 'PAID' : 'PARTIAL' },
    });
  } else if (payment.purchaseDocumentId) {
    await tx.$queryRaw`SELECT id FROM "PurchaseDocument" WHERE id = ${payment.purchaseDocumentId} AND "companyId" = ${companyId} FOR UPDATE`;
    const doc = await tx.purchaseDocument.findFirst({ where: { id: payment.purchaseDocumentId, companyId } });
    if (!doc) throw new Error('Documento de compra no encontrado');
    if (doc.status !== 'ISSUED') throw new Error('El documento está anulado: su pago ya no está vigente');
    const paidAmount = Math.max(0, doc.paidAmount - payment.amount);
    await tx.purchaseDocument.updateMany({
      where: { id: doc.id, companyId },
      data: { paidAmount, paymentStatus: paidAmount <= 0 ? 'UNPAID' : paidAmount >= doc.totalAmount ? 'PAID' : 'PARTIAL' },
    });
  }

  await reverseDocumentEntries(tx, companyId, 'PAYMENT', payment.id, note, userId);

  return tx.payment.create({
    data: {
      companyId,
      type: payment.type === 'INCOME' ? 'EXPENSE' : 'INCOME',
      contactId: payment.contactId,
      salesDocumentId: payment.salesDocumentId,
      purchaseDocumentId: payment.purchaseDocumentId,
      // La reversa lleva la misma línea de presupuesto: así el gasto real
      // de esa línea descuenta el pago que quedó sin efecto.
      budgetLineId: payment.budgetLineId,
      reversalOfId: payment.id,
      amount: payment.amount,
      paymentMethod: payment.paymentMethod,
      paymentDate: new Date(),
      referenceNumber: payment.referenceNumber,
      bankAccountId: payment.bankAccountId,
      notes: note,
    },
  });
}

export type ReceivableRow = SalesDocument & { contact: Contact };

export async function listReceivables(companyId: string): Promise<ReceivableRow[]> {
  return prisma.salesDocument.findMany({
    where: {
      companyId,
      status: 'ISSUED',
      paymentStatus: { not: 'PAID' },
      // Misma exclusión que `getContactOutstandingBalance`: en el ciclo guía +
      // factura diferida, la guía nunca queda marcada PAID cuando se emite la
      // factura que la formaliza (son dos SalesDocument distintos para la
      // misma venta económica) — sin este filtro, esta lista dobla el monto
      // pendiente de cada venta que pasó por guía.
      dteType: { not: 'GUIA_DESPACHO_52' },
    },
    include: { contact: true },
    orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }],
    take: 200,
  });
}

export type PayableRow = PurchaseDocument & { contact: Contact };

export async function listPayables(companyId: string): Promise<PayableRow[]> {
  return prisma.purchaseDocument.findMany({
    where: { companyId, status: 'ISSUED', paymentStatus: { not: 'PAID' } },
    include: { contact: true },
    orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }],
    take: 200,
  });
}

export async function listPaymentsForSalesDocument(companyId: string, salesDocumentId: string): Promise<Payment[]> {
  return prisma.payment.findMany({ where: { companyId, salesDocumentId }, orderBy: { paymentDate: 'desc' } });
}

export async function listPaymentsForPurchaseDocument(companyId: string, purchaseDocumentId: string): Promise<Payment[]> {
  return prisma.payment.findMany({ where: { companyId, purchaseDocumentId }, orderBy: { paymentDate: 'desc' } });
}

export interface DebtorRow {
  contactId: string;
  razonSocial: string;
  rut: string;
  balance: number;
}

export interface CxCSummary {
  totalReceivable: number;
  overdueAmount: number;
  collectedThisMonth: number;
  topDebtors: DebtorRow[];
}

export async function getCxCSummary(companyId: string): Promise<CxCSummary> {
  const now = new Date();
  // Auditoría 2026-09-27 (hallazgo FIN-01/TRI-03): mes en curso según el
  // calendario de Santiago, no la hora local del proceso (UTC en producción)
  // — evitaba desfases de "cobrado este mes" cerca del cambio de mes.
  const monthStart = startOfMonthSantiago(now);

  // Misma exclusión que `getContactOutstandingBalance`/`listReceivables`: sin
  // ella, una guía y la factura que la formaliza suman el doble de la misma
  // venta económica.
  const pendingWhere: Prisma.SalesDocumentWhereInput = {
    companyId,
    status: 'ISSUED',
    paymentStatus: { not: 'PAID' },
    dteType: { not: 'GUIA_DESPACHO_52' },
  };

  const [totalAgg, overdueAgg, collected, debtorGroups] = await Promise.all([
    prisma.salesDocument.aggregate({ where: pendingWhere, _sum: { totalAmount: true, paidAmount: true } }),
    prisma.salesDocument.aggregate({
      where: { ...pendingWhere, dueDate: { lt: now } },
      _sum: { totalAmount: true, paidAmount: true },
    }),
    prisma.payment.aggregate({
      where: { companyId, type: 'INCOME', paymentDate: { gte: monthStart } },
      _sum: { amount: true },
    }),
    // Agrupado por contacto: acotado por # de deudores, no por # de documentos.
    prisma.salesDocument.groupBy({
      by: ['contactId'],
      where: pendingWhere,
      _sum: { totalAmount: true, paidAmount: true },
    }),
  ]);

  const totalReceivable = (totalAgg._sum.totalAmount ?? 0) - (totalAgg._sum.paidAmount ?? 0);
  const overdueAmount = (overdueAgg._sum.totalAmount ?? 0) - (overdueAgg._sum.paidAmount ?? 0);

  const topDebtorBalances = debtorGroups
    .map((g) => ({ contactId: g.contactId, balance: (g._sum.totalAmount ?? 0) - (g._sum.paidAmount ?? 0) }))
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 10);

  const topDebtorContacts = await prisma.contact.findMany({
    where: { companyId, id: { in: topDebtorBalances.map((d) => d.contactId) } },
    select: { id: true, razonSocial: true, rut: true },
  });
  const contactById = new Map(topDebtorContacts.map((c) => [c.id, c]));
  const topDebtors: DebtorRow[] = topDebtorBalances.map((d) => ({
    contactId: d.contactId,
    razonSocial: contactById.get(d.contactId)?.razonSocial ?? '',
    rut: contactById.get(d.contactId)?.rut ?? '',
    balance: d.balance,
  }));

  return {
    totalReceivable,
    overdueAmount,
    collectedThisMonth: collected._sum.amount ?? 0,
    topDebtors,
  };
}

export interface CxPSummary {
  totalPayable: number;
  dueThisWeekCount: number;
  dueThisWeekAmount: number;
}

export async function getCxPSummary(companyId: string): Promise<CxPSummary> {
  const now = new Date();
  const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const pendingWhere: Prisma.PurchaseDocumentWhereInput = { companyId, status: 'ISSUED', paymentStatus: { not: 'PAID' } };

  const [totalAgg, dueThisWeekAgg] = await Promise.all([
    prisma.purchaseDocument.aggregate({ where: pendingWhere, _sum: { totalAmount: true, paidAmount: true } }),
    prisma.purchaseDocument.aggregate({
      where: { ...pendingWhere, dueDate: { gte: now, lte: weekEnd } },
      _sum: { totalAmount: true, paidAmount: true },
      _count: true,
    }),
  ]);

  return {
    totalPayable: (totalAgg._sum.totalAmount ?? 0) - (totalAgg._sum.paidAmount ?? 0),
    dueThisWeekCount: dueThisWeekAgg._count,
    dueThisWeekAmount: (dueThisWeekAgg._sum.totalAmount ?? 0) - (dueThisWeekAgg._sum.paidAmount ?? 0),
  };
}

export interface CashFlowPoint {
  date: string;
  income: number;
  expense: number;
}

export type CashFlowMovement = Payment & { contact: Contact };

export interface CashFlowMethodBreakdown {
  method: PaymentMethodType;
  income: number;
  expense: number;
  net: number;
}

export interface CashFlowResult {
  totalIncome: number;
  totalExpense: number;
  netAmount: number;
  series: CashFlowPoint[];
  /** Consolidado por medio de pago: cuánto entró y salió de cada uno (efectivo, transferencia, tarjeta, etc). */
  byPaymentMethod: CashFlowMethodBreakdown[];
  movements: CashFlowMovement[];
}

export async function getCashFlow(companyId: string, startDate: Date, endDate: Date): Promise<CashFlowResult> {
  const payments = await prisma.payment.findMany({
    where: { companyId, paymentDate: { gte: startDate, lte: endDate } },
    include: { contact: true },
    orderBy: { paymentDate: 'desc' },
  });

  const totalIncome = payments.filter((p) => p.type === 'INCOME').reduce((sum, p) => sum + p.amount, 0);
  const totalExpense = payments.filter((p) => p.type === 'EXPENSE').reduce((sum, p) => sum + p.amount, 0);

  const byDate = new Map<string, { income: number; expense: number }>();
  const byMethod = new Map<PaymentMethodType, { income: number; expense: number }>();
  for (const p of payments) {
    const dateKey = p.paymentDate.toISOString().slice(0, 10);
    const dateEntry = byDate.get(dateKey) ?? { income: 0, expense: 0 };
    const methodEntry = byMethod.get(p.paymentMethod) ?? { income: 0, expense: 0 };
    if (p.type === 'INCOME') {
      dateEntry.income += p.amount;
      methodEntry.income += p.amount;
    } else {
      dateEntry.expense += p.amount;
      methodEntry.expense += p.amount;
    }
    byDate.set(dateKey, dateEntry);
    byMethod.set(p.paymentMethod, methodEntry);
  }
  const series = Array.from(byDate.entries())
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const byPaymentMethod = Array.from(byMethod.entries())
    .map(([method, v]) => ({ method, ...v, net: v.income - v.expense }))
    .sort((a, b) => b.income + b.expense - (a.income + a.expense));

  return { totalIncome, totalExpense, netAmount: totalIncome - totalExpense, series, byPaymentMethod, movements: payments };
}
