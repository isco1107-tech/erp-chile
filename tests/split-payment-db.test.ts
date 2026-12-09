/**
 * Pagar una deuda con varios medios, contra PostgreSQL real. Solo corre sobre
 * una base LOCAL desechable terminada en `_test`; nunca usa la DATABASE_URL
 * del .env (producción).
 *
 * WAREHOUSE_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/erp_test \
 *   npx jest tests/split-payment-db.test.ts --runInBand
 */
import type { PrismaClient } from '@prisma/client';

const TEST_URL = process.env.WAREHOUSE_TEST_DATABASE_URL;
const safeDatabase = (url: string | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) && /_test$/.test(parsed.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
};
const describeDb = safeDatabase(TEST_URL) ? describe : describe.skip;

jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn(async () => undefined) }));
jest.mock('@/lib/workflows/engine', () => ({ emitWorkflowEvent: jest.fn(async () => undefined) }));
jest.mock('@/lib/supersuite', () => ({ latidoCajaSupersuite: jest.fn() }));

jest.setTimeout(60_000);

describeDb('deuda pagada con varios medios contra PostgreSQL', () => {
  let prisma: PrismaClient;
  let treasury: typeof import('@/modules/treasury/services/treasury.service');
  const companyIds: string[] = [];
  const run = Math.random().toString(36).slice(2, 10);
  let index = 0;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    (process.env as Record<string, string>).NODE_ENV = 'production';
    ({ prisma } = await import('@/lib/prisma'));
    treasury = await import('@/modules/treasury/services/treasury.service');
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('ALTER TABLE "JournalEntry" DISABLE TRIGGER "trg_journal_entry_immutable"');
        await tx.$executeRawUnsafe('ALTER TABLE "JournalLine" DISABLE TRIGGER "trg_journal_line_immutable"');
        for (const companyId of companyIds) {
          await tx.account.updateMany({ where: { companyId }, data: { parentId: null } });
          await tx.journalEntry.updateMany({ where: { companyId }, data: { reversalOfId: null } });
          await tx.accountMapping.deleteMany({ where: { companyId } });
          await tx.journalLine.deleteMany({ where: { companyId } });
          await tx.journalEntry.deleteMany({ where: { companyId } });
          await tx.journalEntrySequence.deleteMany({ where: { companyId } });
          await tx.account.deleteMany({ where: { companyId } });
          await tx.accountingPeriod.deleteMany({ where: { companyId } });
          await tx.payment.deleteMany({ where: { companyId } });
          await tx.salesDocument.deleteMany({ where: { companyId } });
          await tx.purchaseDocument.deleteMany({ where: { companyId } });
          await tx.contact.deleteMany({ where: { companyId } });
          await tx.warehouse.deleteMany({ where: { companyId } });
          await tx.company.deleteMany({ where: { id: companyId } });
        }
        await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
        await tx.$executeRawUnsafe('ALTER TABLE "JournalEntry" ENABLE TRIGGER "trg_journal_entry_immutable"');
        await tx.$executeRawUnsafe('ALTER TABLE "JournalLine" ENABLE TRIGGER "trg_journal_line_immutable"');
      }, { timeout: 60_000 });
    } finally {
      await prisma.$disconnect();
    }
  });

  async function fixture() {
    const key = `${run}-${++index}`;
    const company = await prisma.company.create({
      data: {
        rut: `split-${key}`,
        businessName: `Deudas prueba ${key}`,
        features: { create: { hasAccounting: true, hasTreasury: true } },
        settings: { create: {} },
      },
    });
    companyIds.push(company.id);
    const { ensureChartOfAccounts } = await import('@/modules/accounting/services/chart-setup.service');
    await ensureChartOfAccounts(company.id);
    const contact = await prisma.contact.create({
      data: { companyId: company.id, rut: '12.345.678-5', rutClean: '123456785', razonSocial: 'Cliente y proveedor', isCustomer: true, isSupplier: true },
    });
    const warehouse = await prisma.warehouse.create({ data: { companyId: company.id, name: 'Bodega', code: 'B1', isDefault: true } });
    const sale = await prisma.salesDocument.create({
      data: { companyId: company.id, contactId: contact.id, warehouseId: warehouse.id, dteType: 'FACTURA_33', folio: 1, status: 'ISSUED', paymentMethod: 'CREDITO_30', netAmount: 8403, ivaAmount: 1597, totalAmount: 10_000, paymentStatus: 'UNPAID' },
    });
    const purchase = await prisma.purchaseDocument.create({
      data: { companyId: company.id, contactId: contact.id, documentType: 'FACTURA', folio: '77', status: 'ISSUED', netAmount: 4202, ivaAmount: 798, totalAmount: 5000 },
    });
    const mapping = async (k: string) => (await prisma.accountMapping.findFirstOrThrow({ where: { companyId: company.id, key: k } })).accountId;
    return { companyId: company.id, saleId: sale.id, purchaseId: purchase.id, mapping };
  }

  it('cobra una factura con efectivo y transferencia: dos cobros, dos asientos y el documento pagado', async () => {
    const f = await fixture();
    const payments = await treasury.registerSalesPaymentSplit(f.companyId, f.saleId, {
      parts: [{ amount: 4000, paymentMethod: 'EFECTIVO' }, { amount: 6000, paymentMethod: 'TRANSFERENCIA', referenceNumber: 'TR-9' }],
    });
    expect(payments.map((p) => [p.type, p.paymentMethod, p.amount, p.referenceNumber])).toEqual([
      ['INCOME', 'EFECTIVO', 4000, null],
      ['INCOME', 'TRANSFERENCIA', 6000, 'TR-9'],
    ]);
    const sale = await prisma.salesDocument.findFirstOrThrow({ where: { id: f.saleId, companyId: f.companyId } });
    expect(sale).toMatchObject({ paidAmount: 10_000, paymentStatus: 'PAID' });
    const lines = await prisma.journalLine.findMany({ where: { companyId: f.companyId, entry: { sourceType: 'PAYMENT', sourceId: { in: payments.map((p) => p.id) } } } });
    const balance = (accountId: string) => lines.filter((l) => l.accountId === accountId).reduce((sum, l) => sum + l.debit - l.credit, 0);
    expect(balance(await f.mapping('CAJA'))).toBe(4000);
    expect(balance(await f.mapping('BANCO'))).toBe(6000);
    expect(balance(await f.mapping('CLIENTES'))).toBe(-10_000);
  });

  it('si la suma supera el saldo no registra ninguna parte', async () => {
    const f = await fixture();
    await treasury.registerSalesPayment(f.companyId, f.saleId, { amount: 3000, paymentMethod: 'EFECTIVO' });
    await expect(treasury.registerSalesPaymentSplit(f.companyId, f.saleId, {
      parts: [{ amount: 5000, paymentMethod: 'TARJETA_DEBITO' }, { amount: 2001, paymentMethod: 'EFECTIVO' }],
    })).rejects.toThrow('supera el saldo pendiente');
    expect(await prisma.payment.count({ where: { companyId: f.companyId } })).toBe(1);
    expect((await prisma.salesDocument.findFirstOrThrow({ where: { id: f.saleId, companyId: f.companyId } })).paidAmount).toBe(3000);
    await expect(treasury.registerSalesPaymentSplit(f.companyId, f.saleId, { parts: [{ amount: 1000, paymentMethod: 'EFECTIVO' }] })).rejects.toThrow('al menos dos');
    // Abono parcial con dos medios: queda PARTIAL.
    await treasury.registerSalesPaymentSplit(f.companyId, f.saleId, { parts: [{ amount: 1000, paymentMethod: 'EFECTIVO' }, { amount: 2000, paymentMethod: 'TARJETA_CREDITO' }] });
    expect(await prisma.salesDocument.findFirstOrThrow({ where: { id: f.saleId, companyId: f.companyId } })).toMatchObject({ paidAmount: 6000, paymentStatus: 'PARTIAL' });
  });

  it('paga a un proveedor con cheque y transferencia, sin tocar documentos de otra empresa', async () => {
    const f = await fixture();
    const other = await fixture();
    const payments = await treasury.registerPurchasePaymentSplit(f.companyId, f.purchaseId, {
      parts: [{ amount: 2000, paymentMethod: 'CHEQUE' }, { amount: 3000, paymentMethod: 'TRANSFERENCIA' }],
    });
    expect(payments).toHaveLength(2);
    expect(payments.every((p) => p.type === 'EXPENSE')).toBe(true);
    expect(await prisma.purchaseDocument.findFirstOrThrow({ where: { id: f.purchaseId, companyId: f.companyId } })).toMatchObject({ paidAmount: 5000, paymentStatus: 'PAID' });
    await expect(treasury.registerPurchasePaymentSplit(other.companyId, f.purchaseId, {
      parts: [{ amount: 1, paymentMethod: 'EFECTIVO' }, { amount: 1, paymentMethod: 'EFECTIVO' }],
    })).rejects.toThrow('no encontrado');
    await expect(treasury.registerSalesPaymentSplit(other.companyId, f.saleId, {
      parts: [{ amount: 1, paymentMethod: 'EFECTIVO' }, { amount: 1, paymentMethod: 'EFECTIVO' }],
    })).rejects.toThrow('no encontrado');
    expect(await prisma.payment.count({ where: { companyId: other.companyId } })).toBe(0);
  });
});
