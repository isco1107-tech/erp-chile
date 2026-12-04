import { prisma } from '../../src/lib/prisma';
import { bankAccountSchema, outflowSchema } from '../../src/modules/treasury/schema';
import { createBankAccount } from '../../src/modules/treasury/services/banks.service';
import { createOutflow } from '../../src/modules/treasury/services/outflows.service';
import { refreshExchangeRates } from '../../src/modules/currency/services/rates.service';
import type { DemoContext } from './context';

/** Egresos con su trazabilidad y los tipos de cambio REALES del proveedor público (si hay red). */
export async function stageTreasury(ctx: DemoContext): Promise<void> {
  const { companyId } = ctx;

  if ((await prisma.treasuryOutflow.count({ where: { companyId } })) === 0) {
    const checking = await prisma.bankAccount.findFirstOrThrow({ where: { companyId }, select: { id: true } });
    const savings = await createBankAccount(
      companyId,
      bankAccountSchema.parse({ name: 'Cuenta de ahorro Banco Estado', bankCode: '012', accountType: 'CUENTA_VISTA', accountNumber: '00-555-12345-6', openingBalance: 1_200_000, openingDate: ctx.isoDay(-60) })
    );
    const payments = await prisma.billingPayment.findMany({ where: { companyId }, orderBy: { paidOn: 'desc' }, take: 6, select: { id: true, amount: true } });
    const sources = payments.slice(0, 3).map((p) => ({ billingPaymentId: p.id, amount: p.amount }));
    const traced = sources.reduce((sum, s) => sum + s.amount, 0);

    await createOutflow(companyId, ctx.userId, outflowSchema.parse({ kind: 'EXPENSE', date: ctx.isoDay(-2), amount: traced, concept: 'Pago arriendo de canchas, diciembre', method: 'TRANSFERENCIA', fromBankAccountId: checking.id, counterpartyName: 'Inmobiliaria Los Robles Ltda.', counterpartyRut: '76.345.120-2', operationRef: 'TRF-77120', traceNote: 'Financiado con las mensualidades cobradas esta semana', sources }));
    await createOutflow(companyId, ctx.userId, outflowSchema.parse({ kind: 'TRANSFER', date: ctx.isoDay(-5), amount: 500_000, concept: 'Traspaso al ahorro para el aguinaldo', method: 'TRANSFERENCIA', fromBankAccountId: checking.id, toBankAccountId: savings.id, operationRef: 'TRF-76988' }));
    await createOutflow(companyId, ctx.userId, outflowSchema.parse({ kind: 'EXPENSE', date: ctx.isoDay(-9), amount: 184_500, concept: 'Compra de balones y conos', method: 'EFECTIVO', fromBankAccountId: checking.id, counterpartyName: 'Deportes Central SpA' }));
    console.log('3 egresos');
  } else {
    console.log('egresos ya cargados');
  }

  const result = await refreshExchangeRates();
  console.log('tipos de cambio:', JSON.stringify(result).slice(0, 120));
}
