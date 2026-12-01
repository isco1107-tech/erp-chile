import type { PaymentMethodType } from '@prisma/client';
import { createAndPostEntry, type TxClient } from '../services/journal.service';
import { resolveOrCreateMappedAccount } from '../chart-of-accounts';
import { isLedgerActive } from './shared';
import { cashOrBankKey } from './treasury-posting';

/**
 * Asiento al registrar un pago en Socios y Cobros: `D CAJA/BANCO / H CUOTAS_SOCIOS`.
 *
 * Criterio de caja (percibido): el ingreso se reconoce cuando se paga, no al
 * generarse el cobro. Por eso no hay cuenta por cobrar de socios ni asiento por
 * crear o anular un cobro (un cobro sin pagos no mueve la contabilidad). Un pago
 * registrado no se borra ni se edita en Socios y Cobros, así que tampoco hay
 * reverso. El asiento lleva el concepto del cobro, nunca el nombre de la
 * persona: el libro mayor lo ven quienes llevan la contabilidad, no solo quien
 * administra a los socios.
 *
 * Efectivo va a CAJA; transferencia, tarjeta o cheque van a BANCO (misma regla
 * que el resto de Tesorería). Sin Contabilidad activa la operación sigue y no
 * se genera asiento. Fecha = el día en que la persona pagó.
 */
export async function postMemberPaymentEntry(
  tx: TxClient,
  companyId: string,
  payment: { id: string; amount: number; method: PaymentMethodType; paidOn: Date },
  concept: string,
  opts: { createdByUserId?: string } = {}
): Promise<void> {
  if (!(await isLedgerActive(tx, companyId))) return;
  if (payment.amount <= 0) return;

  const cashKey = cashOrBankKey(payment.method);
  const [cashAccountId, incomeAccountId] = await Promise.all([
    resolveOrCreateMappedAccount(tx, companyId, cashKey, cashKey === 'CAJA' ? '1101' : '1102'),
    resolveOrCreateMappedAccount(tx, companyId, 'CUOTAS_SOCIOS', '4105'),
  ]);

  await createAndPostEntry(tx, {
    companyId,
    date: payment.paidOn,
    description: `Cobro de socios — ${concept}`,
    sourceType: 'PAYMENT',
    sourceId: payment.id,
    createdByUserId: opts.createdByUserId,
    lines: [
      { accountId: cashAccountId, debit: payment.amount, credit: 0 },
      { accountId: incomeAccountId, debit: 0, credit: payment.amount },
    ],
  });
}
