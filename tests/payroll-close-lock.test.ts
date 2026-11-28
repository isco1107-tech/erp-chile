import { prisma } from '@/lib/prisma';

/**
 * Auditoría 2026-11-28: el cierre de remuneraciones leía las liquidaciones
 * fuera de su transacción; un recálculo que terminaba en medio dejaba el
 * período cerrado con un asiento por montos distintos a los liquidados.
 */

jest.mock('@/modules/accounting/posting-rules/hr-posting', () => ({ postPayrollClosingEntry: jest.fn() }));

import { postPayrollClosingEntry } from '@/modules/accounting/posting-rules/hr-posting';
import { closePeriod } from '@/modules/hr/services/payroll.service';

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(postPayrollClosingEntry).mockClear();
});

const slip = { employeeId: 'e1', netPay: 800_000, employerCost: 1_000_000, deductionDetail: { advances: [], loans: [] } };

function setup(lockedSlips: (typeof slip)[], lockedStatus = 'DRAFT') {
  jest.spyOn(prisma.payrollPeriod, 'findFirst').mockResolvedValue({ id: 'p1', companyId: 'c1', status: 'DRAFT', year: 2026, month: 11 } as never);
  jest.spyOn(prisma.payslip, 'findMany').mockResolvedValue([slip] as never);
  jest.spyOn(prisma.employeeAdvance, 'findMany').mockResolvedValue([]);
  jest.spyOn(prisma.employeeLoan, 'findMany').mockResolvedValue([]);
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ status: lockedStatus }]),
    payslip: { findMany: jest.fn().mockResolvedValue(lockedSlips) },
    payrollPeriod: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    employeeAdvance: { updateMany: jest.fn() },
    employeeLoan: { findFirst: jest.fn(), updateMany: jest.fn() },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

describe('closePeriod', () => {
  it('cierra con los montos releídos bajo el lock del período', async () => {
    const tx = setup([slip]);
    const totals = await closePeriod('c1', 'p1', 'u1');
    expect(totals).toEqual(expect.objectContaining({ employeeCount: 1, totalNetPay: 800_000, totalEmployerCost: 1_000_000 }));
    expect(tx.payrollPeriod.updateMany).toHaveBeenCalled();
  });

  it('si un recálculo cambió las liquidaciones, no cierra', async () => {
    const tx = setup([{ ...slip, netPay: 750_000 }]);
    await expect(closePeriod('c1', 'p1', 'u1')).rejects.toThrow('cambiaron mientras se cerraba');
    expect(tx.payrollPeriod.updateMany).not.toHaveBeenCalled();
    expect(postPayrollClosingEntry).not.toHaveBeenCalled();
  });

  it('si otro cierre ganó, no lo cierra dos veces', async () => {
    const tx = setup([slip], 'CLOSED');
    await expect(closePeriod('c1', 'p1', 'u1')).rejects.toThrow('ya fue cerrado');
    expect(tx.payrollPeriod.updateMany).not.toHaveBeenCalled();
  });
});
