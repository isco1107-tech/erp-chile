import { prisma } from '@/lib/prisma';
import { addItem } from '@/modules/expenses/services/expenses.service';

/**
 * Auditoría 2026-11-28: agregar un gasto justo cuando la rendición se enviaba
 * lo dejaba dentro de un total que nadie revisó. Dentro de la transacción se
 * bloquea la rendición y se vuelve a exigir que siga editable.
 */

afterEach(() => jest.restoreAllMocks());

const item = {
  expenseDate: new Date('2026-11-20T12:00:00Z'),
  category: 'TRANSPORTE',
  description: 'Taxi',
  documentType: 'BOLETA',
  amount: 5000,
} as unknown as Parameters<typeof addItem>[3];

function setup(statusInsideTx: string) {
  jest.spyOn(prisma.expenseReport, 'findFirst').mockResolvedValue({ id: 'r1', status: 'DRAFT' } as never);
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    expenseReport: { findFirst: jest.fn().mockResolvedValue({ status: statusInsideTx }), updateMany: jest.fn() },
    expenseItem: { create: jest.fn(), aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 5000 } }) },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

describe('addItem', () => {
  it('si la rendición se envió mientras tanto, no agrega el gasto', async () => {
    const tx = setup('SUBMITTED');
    await expect(addItem('c1', 'u1', 'r1', item)).rejects.toThrow('ya fue enviada');
    expect(tx.expenseItem.create).not.toHaveBeenCalled();
    expect((tx.$queryRaw.mock.calls[0]![0] as string[]).join('?')).toContain('FOR UPDATE');
  });

  it('en borrador agrega el gasto y recalcula el total', async () => {
    const tx = setup('DRAFT');
    await addItem('c1', 'u1', 'r1', item);
    expect(tx.expenseItem.create).toHaveBeenCalledTimes(1);
    expect(tx.expenseReport.updateMany).toHaveBeenCalledWith({ where: { id: 'r1', companyId: 'c1' }, data: { totalAmount: 5000 } });
  });
});
