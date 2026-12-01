/** Asiento de un pago de Socios y Cobros: criterio de caja, sin nombre de la persona, sin Contabilidad no hace nada. */

jest.mock('@/modules/accounting/services/journal.service', () => ({
  ...jest.requireActual('@/modules/accounting/services/journal.service'),
  createAndPostEntry: jest.fn(async () => ({ id: 'entry-1' })),
}));
jest.mock('@/modules/accounting/chart-of-accounts', () => ({
  ...jest.requireActual('@/modules/accounting/chart-of-accounts'),
  resolveOrCreateMappedAccount: jest.fn(async (_tx: unknown, _companyId: string, key: string) => `acc-${key}`),
}));
jest.mock('@/modules/accounting/posting-rules/shared', () => ({
  ...jest.requireActual('@/modules/accounting/posting-rules/shared'),
  isLedgerActive: jest.fn(async () => true),
}));

import { createAndPostEntry } from '@/modules/accounting/services/journal.service';
import { resolveOrCreateMappedAccount, CHART_OF_ACCOUNTS } from '@/modules/accounting/chart-of-accounts';
import { isLedgerActive } from '@/modules/accounting/posting-rules/shared';
import { postMemberPaymentEntry } from '@/modules/accounting/posting-rules/member-billing-posting';

const tx = {} as never;
const paidOn = new Date('2026-12-05T00:00:00.000Z');

afterEach(() => jest.clearAllMocks());

describe('postMemberPaymentEntry', () => {
  it('sin Contabilidad activa, no postea nada', async () => {
    jest.mocked(isLedgerActive).mockResolvedValueOnce(false);
    await postMemberPaymentEntry(tx, 'c1', { id: 'p1', amount: 10_000, method: 'TRANSFERENCIA', paidOn }, 'Cuota diciembre');
    expect(createAndPostEntry).not.toHaveBeenCalled();
  });

  it('una transferencia entra a Banco y reconoce la cuota como ingreso, en el día del pago', async () => {
    await postMemberPaymentEntry(tx, 'c1', { id: 'p1', amount: 10_000, method: 'TRANSFERENCIA', paidOn }, 'Cuota diciembre', { createdByUserId: 'u1' });
    expect(resolveOrCreateMappedAccount).toHaveBeenCalledWith(tx, 'c1', 'BANCO', '1102');
    expect(resolveOrCreateMappedAccount).toHaveBeenCalledWith(tx, 'c1', 'CUOTAS_SOCIOS', '4105');
    const call = jest.mocked(createAndPostEntry).mock.calls[0]![1];
    expect(call).toMatchObject({ sourceType: 'PAYMENT', sourceId: 'p1', date: paidOn, createdByUserId: 'u1', description: 'Cobro de socios — Cuota diciembre' });
    expect(call.lines).toEqual([
      { accountId: 'acc-BANCO', debit: 10_000, credit: 0 },
      { accountId: 'acc-CUOTAS_SOCIOS', debit: 0, credit: 10_000 },
    ]);
  });

  it('el efectivo entra a Caja', async () => {
    await postMemberPaymentEntry(tx, 'c1', { id: 'p2', amount: 5_000, method: 'EFECTIVO', paidOn }, 'Derecho de ingreso');
    expect(resolveOrCreateMappedAccount).toHaveBeenCalledWith(tx, 'c1', 'CAJA', '1101');
    expect(jest.mocked(createAndPostEntry).mock.calls[0]![1].lines[0]).toEqual({ accountId: 'acc-CAJA', debit: 5_000, credit: 0 });
  });

  it('un monto cero no genera asiento', async () => {
    await postMemberPaymentEntry(tx, 'c1', { id: 'p3', amount: 0, method: 'EFECTIVO', paidOn }, 'x');
    expect(createAndPostEntry).not.toHaveBeenCalled();
  });

  it('el plan de cuentas trae la cuenta 4105 de ingresos con su mapeo', () => {
    expect(CHART_OF_ACCOUNTS.find((a) => a.code === '4105')).toMatchObject({ type: 'REVENUE', nature: 'CREDIT', isPostable: true, mappingKey: 'CUOTAS_SOCIOS' });
  });
});
