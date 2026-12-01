/**
 * Presupuesto versus gasto real contra una base PostgreSQL REAL: etiquetar
 * pagos a proveedor y rendiciones, reversas, presupuestos cerrados y el
 * aislamiento entre empresas.
 *
 * No corre en `npm test` normal: necesita una base desechable. Para correrla:
 *
 *   WAREHOUSE_TEST_DATABASE_URL=postgresql://postgres@localhost:54329/erp_test \
 *     npx jest tests/budgets-db.test.ts
 *
 * Igual que `consignment-db.test.ts`, SE NIEGA a correr si el servidor no es
 * local o si el nombre de la base no termina en `_test` (CLAUDE.md §5).
 */
import type { PrismaClient } from '@prisma/client';

const TEST_URL = process.env.WAREHOUSE_TEST_DATABASE_URL;

function isSafeTestDatabase(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) && /_test$/.test(parsed.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
}

const describeDb = isSafeTestDatabase(TEST_URL) ? describe : describe.skip;

jest.mock('server-only', () => ({}));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn(async () => undefined) }));

describeDb('presupuesto versus gasto real contra PostgreSQL', () => {
  let prisma: PrismaClient;
  let budgets: typeof import('@/modules/budgets/services/budgets.service');
  let treasury: typeof import('@/modules/treasury/services/treasury.service');
  let expenses: typeof import('@/modules/expenses/services/expenses.service');

  const suffix = Math.random().toString(36).slice(2, 8);
  const ids = { companyA: '', companyB: '', supplierA: '', budgetA: '', closedBudgetA: '', otherBudgetA: '', lineA: '', lineA2: '', closedLineA: '', otherLineA: '', lineB: '' };
  let folio = 0;

  const company = (n: number) => prisma.company.create({ data: { rut: `77${suffix}${n}-${n}`, businessName: `Empresa Presupuesto ${n} ${suffix}`, features: { create: { hasBudgets: true } } } });
  const budget = (companyId: string, name: string, status: 'DRAFT' | 'ACTIVE' | 'CLOSED') =>
    prisma.budget.create({ data: { companyId, name, status, periodStart: new Date('2026-01-01T00:00:00Z'), periodEnd: new Date('2026-12-31T00:00:00Z') } });
  const line = (companyId: string, budgetId: string, category: string) => prisma.budgetLine.create({ data: { companyId, budgetId, category, plannedAmount: 1_000_000 } });
  const invoice = (totalAmount: number) =>
    prisma.purchaseDocument.create({
      data: { companyId: ids.companyA, contactId: ids.supplierA, documentType: 'FACTURA', folio: `F-${suffix}-${++folio}`, status: 'ISSUED', totalAmount },
    });
  const ALL = { payments: true, expenseReports: true };
  const pay = (documentId: string, amount: number, budgetLineId?: string, paymentDate = '2026-06-15') =>
    treasury.registerPurchasePayment(ids.companyA, documentId, { amount, paymentMethod: 'TRANSFERENCIA', paymentDate, budgetLineId });
  const approvedReport = (title: string, totalAmount: number) =>
    prisma.expenseReport.create({ data: { companyId: ids.companyA, title, status: 'APPROVED', totalAmount } });
  const actualOf = async (budgetId: string, lineId: string) => (await budgets.getBudgetVsActual(ids.companyA, budgetId))?.lines.find((l) => l.id === lineId);

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    (process.env as Record<string, string>).NODE_ENV = 'production';
    ({ prisma } = await import('@/lib/prisma'));
    budgets = await import('@/modules/budgets/services/budgets.service');
    treasury = await import('@/modules/treasury/services/treasury.service');
    expenses = await import('@/modules/expenses/services/expenses.service');

    ids.companyA = (await company(1)).id;
    ids.companyB = (await company(2)).id;
    ids.supplierA = (await prisma.contact.create({ data: { companyId: ids.companyA, razonSocial: 'Proveedor Arriendos', rut: '78.111.222-3', rutClean: '781112223', isSupplier: true, isCustomer: false } })).id;
    ids.budgetA = (await budget(ids.companyA, 'Operativo 2026', 'ACTIVE')).id;
    ids.otherBudgetA = (await budget(ids.companyA, 'Eventos 2026', 'DRAFT')).id;
    ids.closedBudgetA = (await budget(ids.companyA, 'Operativo 2025', 'CLOSED')).id;
    ids.lineA = (await line(ids.companyA, ids.budgetA, 'Arriendo')).id;
    ids.lineA2 = (await line(ids.companyA, ids.budgetA, 'Insumos')).id;
    ids.otherLineA = (await line(ids.companyA, ids.otherBudgetA, 'Escenario')).id;
    ids.closedLineA = (await line(ids.companyA, ids.closedBudgetA, 'Arriendo viejo')).id;
    ids.lineB = (await line(ids.companyB, (await budget(ids.companyB, 'Ajeno', 'ACTIVE')).id, 'Ajena')).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    for (const companyId of [ids.companyA, ids.companyB].filter(Boolean)) {
      await prisma.payment.deleteMany({ where: { companyId } });
      await prisma.expenseReport.deleteMany({ where: { companyId } });
      await prisma.purchaseDocument.deleteMany({ where: { companyId } });
      await prisma.budget.deleteMany({ where: { companyId } });
      await prisma.contact.deleteMany({ where: { companyId } });
      await prisma.company.delete({ where: { id: companyId } });
    }
    await prisma.$disconnect();
  });

  it('el pago a proveedor con línea suma al real y la reversa lo descuenta', async () => {
    const doc = await invoice(500_000);
    const payment = await pay(doc.id, 400_000, ids.lineA);
    expect(payment.budgetLineId).toBe(ids.lineA);
    expect(await actualOf(ids.budgetA, ids.lineA)).toMatchObject({ actualAmount: 400_000, movementCount: 1, deviation: -600_000, executionPercent: 40 });

    const reversal = await prisma.$transaction((tx) => treasury.reversePayment(tx, ids.companyA, payment.id, 'Cheque protestado'));
    expect(reversal.budgetLineId).toBe(ids.lineA);
    expect(await actualOf(ids.budgetA, ids.lineA)).toMatchObject({ actualAmount: 0, movementCount: 2 });
  });

  it('rechaza una línea de otra empresa o de un presupuesto cerrado, sin registrar el pago', async () => {
    const doc = await invoice(100_000);
    await expect(pay(doc.id, 10_000, ids.lineB)).rejects.toThrow('Línea de presupuesto no encontrada');
    await expect(pay(doc.id, 10_000, ids.closedLineA)).rejects.toThrow(/cerrado/);
    const after = await prisma.purchaseDocument.findUniqueOrThrow({ where: { id: doc.id } });
    expect(after.paidAmount).toBe(0);
    expect(await prisma.payment.count({ where: { purchaseDocumentId: doc.id } })).toBe(0);
  });

  it('la rendición reembolsada con línea suma al real; otra empresa no puede cargarla', async () => {
    const report = await approvedReport('Visita a Temuco', 75_000);
    await expect(expenses.reimburseReport(ids.companyA, report.id, 'TRF 9', ids.lineB)).rejects.toThrow('Línea de presupuesto no encontrada');
    expect((await prisma.expenseReport.findUniqueOrThrow({ where: { id: report.id } })).status).toBe('APPROVED');

    await expenses.reimburseReport(ids.companyA, report.id, 'TRF 9', ids.lineA2);
    expect(await actualOf(ids.budgetA, ids.lineA2)).toMatchObject({ actualAmount: 75_000, movementCount: 1 });
  });

  it('lista los gastos del período sin línea y permite cargarlos una sola vez', async () => {
    const doc = await invoice(200_000);
    const untagged = await pay(doc.id, 200_000);
    const report = await approvedReport('Almuerzo con proveedor', 30_000);
    await expenses.reimburseReport(ids.companyA, report.id, undefined);

    const pending = await budgets.listUnassignedSpending(ids.companyA, ids.budgetA, ALL);
    expect(pending.map((item) => item.id)).toEqual(expect.arrayContaining([untagged.id, report.id]));
    expect(await budgets.listUnassignedSpending(ids.companyB, ids.budgetA, ALL)).toEqual([]);

    // Otra empresa, o una línea de otro presupuesto, no pueden cargarlo.
    await expect(budgets.assignSpendingToLine(ids.companyB, ids.budgetA, { kind: 'payment', id: untagged.id }, ids.lineA)).rejects.toThrow();
    await expect(budgets.assignSpendingToLine(ids.companyA, ids.budgetA, { kind: 'payment', id: untagged.id }, ids.otherLineA)).rejects.toThrow();
    await expect(budgets.assignSpendingToLine(ids.companyA, ids.closedBudgetA, { kind: 'payment', id: untagged.id }, ids.closedLineA)).rejects.toThrow(/cerrado/);

    await budgets.assignSpendingToLine(ids.companyA, ids.budgetA, { kind: 'payment', id: untagged.id }, ids.lineA);
    await budgets.assignSpendingToLine(ids.companyA, ids.budgetA, { kind: 'expenseReport', id: report.id }, ids.lineA2);
    await expect(budgets.assignSpendingToLine(ids.companyA, ids.budgetA, { kind: 'payment', id: untagged.id }, ids.lineA2)).rejects.toThrow(/ya tiene línea/);

    expect(await actualOf(ids.budgetA, ids.lineA)).toMatchObject({ actualAmount: 200_000 });
    expect(await actualOf(ids.budgetA, ids.lineA2)).toMatchObject({ actualAmount: 105_000 });
    const left = await budgets.listUnassignedSpending(ids.companyA, ids.budgetA, ALL);
    expect(left.map((item) => item.id)).not.toEqual(expect.arrayContaining([untagged.id]));
  });

  it('un pago reversado antes de cargarlo se carga junto con su reversa', async () => {
    const doc = await invoice(80_000);
    const payment = await pay(doc.id, 80_000);
    const reversal = await prisma.$transaction((tx) => treasury.reversePayment(tx, ids.companyA, payment.id, 'Cheque anulado'));
    expect(reversal.reversalOfId).toBe(payment.id);

    const pending = await budgets.listUnassignedSpending(ids.companyA, ids.budgetA, ALL);
    expect(pending.find((item) => item.id === payment.id)).toMatchObject({ amount: 0, reversedAmount: 80_000 });
    expect(pending.map((item) => item.id)).not.toContain(reversal.id);

    const before = (await actualOf(ids.budgetA, ids.lineA))?.actualAmount ?? 0;
    await budgets.assignSpendingToLine(ids.companyA, ids.budgetA, { kind: 'payment', id: payment.id }, ids.lineA);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: reversal.id } })).budgetLineId).toBe(ids.lineA);
    expect((await actualOf(ids.budgetA, ids.lineA))?.actualAmount).toBe(before);
  });

  it('el período se cuenta en días de Santiago y no se cargan gastos de fuera', async () => {
    const lastNight = await pay((await invoice(10_000)).id, 10_000, undefined, '2027-01-01T02:30:00Z'); // 31-12 23:30 en Santiago
    const nextYear = await pay((await invoice(10_000)).id, 10_000, undefined, '2027-01-01T03:30:00Z'); // 01-01 00:30 en Santiago
    const pending = (await budgets.listUnassignedSpending(ids.companyA, ids.budgetA, ALL)).map((item) => item.id);
    expect(pending).toContain(lastNight.id);
    expect(pending).not.toContain(nextYear.id);
    await expect(budgets.assignSpendingToLine(ids.companyA, ids.budgetA, { kind: 'payment', id: nextYear.id }, ids.lineA)).rejects.toThrow(/no es del período/);
  });

  it('cada quien ve solo la clase de gasto que puede cargar', async () => {
    const onlyReports = await budgets.listUnassignedSpending(ids.companyA, ids.budgetA, { payments: false, expenseReports: true });
    expect(onlyReports.every((item) => item.kind === 'expenseReport')).toBe(true);
    const onlyPayments = await budgets.listUnassignedSpending(ids.companyA, ids.budgetA, { payments: true, expenseReports: false });
    expect(onlyPayments.every((item) => item.kind === 'payment')).toBe(true);
  });

  it('las opciones solo traen líneas abiertas de la propia empresa', async () => {
    const options = await budgets.listOpenBudgetLineOptions(ids.companyA);
    const optionIds = options.map((option) => option.id);
    expect(optionIds).toEqual(expect.arrayContaining([ids.lineA, ids.lineA2, ids.otherLineA]));
    expect(optionIds).not.toContain(ids.closedLineA);
    expect(optionIds).not.toContain(ids.lineB);
    expect(options.find((option) => option.id === ids.lineA)?.label).toBe('Operativo 2026 · Arriendo');
  });
});
