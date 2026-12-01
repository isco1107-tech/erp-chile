import type { Payment, PaymentMethodType } from '@prisma/client';
import { createAndPostEntry, resolveMappedAccountId, type TxClient } from '../services/journal.service';
import { isLedgerActive } from './shared';

/**
 * Reglas de asiento de cobros/pagos manuales registrados en Tesorería
 * (`registerSalesPayment`/`registerPurchasePayment`). Deliberadamente NO se
 * enganchan al `Payment` que `sales.service.ts::createSalesDocument` crea
 * automáticamente para una venta al contado, ni al `Payment` compensatorio
 * que genera `cancelSalesDocument`: en ambos casos el asiento de venta ya
 * cargó/reversó `CAJA` directamente (ver `sales-posting.ts`), así que postear
 * también acá duplicaría el movimiento de caja. Esta regla existe solo para
 * el cobro/pago posterior de un documento que quedó pendiente (crédito).
 */

/**
 * Efectivo va a `CAJA`; cualquier otro medio (transferencia, tarjeta, cheque)
 * va a `BANCO`. Exportada porque `sales-posting.ts` la reutiliza para una
 * venta al contado: el medio de pago inmediato de la venta determina la
 * misma cuenta de caja/banco que ya usa el cobro posterior manual, en vez de
 * cargar siempre CAJA sin mirar el medio (N-12).
 */
export function cashOrBankKey(method: PaymentMethodType): 'CAJA' | 'BANCO' {
  return method === 'EFECTIVO' ? 'CAJA' : 'BANCO';
}

export async function postSalesPaymentEntry(
  tx: TxClient,
  companyId: string,
  payment: Payment,
  opts: { createdByUserId?: string } = {}
): Promise<void> {
  // Contabilidad apagada o sin plan de cuentas: la operación sigue, sin asiento.
  if (!(await isLedgerActive(tx, companyId))) return;
  const [debitAccountId, clientesAccountId] = await Promise.all([
    resolveMappedAccountId(tx, companyId, cashOrBankKey(payment.paymentMethod)),
    resolveMappedAccountId(tx, companyId, 'CLIENTES'),
  ]);

  await createAndPostEntry(tx, {
    companyId,
    date: payment.paymentDate,
    description: `Cobro documento de venta${payment.referenceNumber ? ` — ${payment.referenceNumber}` : ''}`,
    sourceType: 'PAYMENT',
    sourceId: payment.id,
    createdByUserId: opts.createdByUserId,
    lines: [
      { accountId: debitAccountId, debit: payment.amount, credit: 0 },
      { accountId: clientesAccountId, debit: 0, credit: payment.amount },
    ],
  });
}

export async function postPurchasePaymentEntry(
  tx: TxClient,
  companyId: string,
  payment: Payment,
  opts: { createdByUserId?: string } = {}
): Promise<void> {
  // Contabilidad apagada o sin plan de cuentas: la operación sigue, sin asiento.
  if (!(await isLedgerActive(tx, companyId))) return;
  const [proveedoresAccountId, creditAccountId] = await Promise.all([
    resolveMappedAccountId(tx, companyId, 'PROVEEDORES'),
    resolveMappedAccountId(tx, companyId, cashOrBankKey(payment.paymentMethod)),
  ]);

  await createAndPostEntry(tx, {
    companyId,
    date: payment.paymentDate,
    description: `Pago documento de compra${payment.referenceNumber ? ` — ${payment.referenceNumber}` : ''}`,
    sourceType: 'PAYMENT',
    sourceId: payment.id,
    createdByUserId: opts.createdByUserId,
    lines: [
      { accountId: proveedoresAccountId, debit: payment.amount, credit: 0 },
      { accountId: creditAccountId, debit: 0, credit: payment.amount },
    ],
  });
}

/**
 * Asiento de un egreso manual de Tesorería (`TreasuryOutflow`), con
 * `sourceType: MANUAL` y `sourceId` = id del egreso (así la anulación lo
 * encuentra y lo reversa).
 *
 * - Pago a un tercero: Debe la cuenta de gasto elegida, Haber Caja o Banco según el medio.
 * - Depósito de efectivo en una cuenta propia: Debe Banco, Haber Caja.
 * - Traspaso banco a banco: sin asiento (las dos cuentas son la misma cuenta contable «Banco»).
 *
 * Devuelve el id del asiento, o `null` si no corresponde (contabilidad apagada o traspaso sin efecto).
 */
export async function postOutflowEntry(
  tx: TxClient,
  companyId: string,
  outflow: { id: string; kind: 'EXPENSE' | 'TRANSFER'; date: string; amount: number; concept: string; method: PaymentMethodType; expenseAccountId: string | null },
  opts: { createdByUserId?: string } = {}
): Promise<string | null> {
  if (!(await isLedgerActive(tx, companyId))) return null;
  // Mediodía UTC: el día calendario cae en el mismo día en Santiago (medianoche UTC caería el día anterior).
  const date = new Date(`${outflow.date}T12:00:00Z`);

  if (outflow.kind === 'TRANSFER') {
    if (outflow.method !== 'EFECTIVO') return null;
    const [bank, cash] = await Promise.all([resolveMappedAccountId(tx, companyId, 'BANCO'), resolveMappedAccountId(tx, companyId, 'CAJA')]);
    const entry = await createAndPostEntry(tx, {
      companyId,
      date,
      description: `Depósito de efectivo — ${outflow.concept}`,
      sourceType: 'MANUAL',
      sourceId: outflow.id,
      createdByUserId: opts.createdByUserId,
      lines: [
        { accountId: bank, debit: outflow.amount, credit: 0 },
        { accountId: cash, debit: 0, credit: outflow.amount },
      ],
    });
    return entry.id;
  }

  if (!outflow.expenseAccountId) return null;
  const source = await resolveMappedAccountId(tx, companyId, cashOrBankKey(outflow.method));
  const entry = await createAndPostEntry(tx, {
    companyId,
    date,
    description: `Egreso de Tesorería — ${outflow.concept}`,
    sourceType: 'MANUAL',
    sourceId: outflow.id,
    createdByUserId: opts.createdByUserId,
    lines: [
      { accountId: outflow.expenseAccountId, debit: outflow.amount, credit: 0 },
      { accountId: source, debit: 0, credit: outflow.amount },
    ],
  });
  return entry.id;
}
