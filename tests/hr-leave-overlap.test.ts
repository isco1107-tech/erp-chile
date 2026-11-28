import { prisma } from '@/lib/prisma';

/**
 * Auditoría 2026-11-28: el portal del trabajador aceptaba solicitudes que se
 * cruzaban con otra pendiente o aprobada (el panel ya lo impedía), y aprobar
 * dos solicitudes cruzadas descontaba los mismos días dos veces.
 */

jest.mock('@/lib/workflows/engine', () => ({ emitWorkflowEvent: jest.fn() }));

import { requestLeaveFromPortal } from '@/modules/hr/services/employee-portal.service';
import { reviewLeaveRequest } from '@/modules/hr/services/leave.service';

afterEach(() => jest.restoreAllMocks());

const TOKEN = 'a'.repeat(48);
const employee = { id: 'e1', companyId: 'c1', status: 'ACTIVE', fullName: 'Ana Pérez', terminationDate: null, company: { id: 'c1' } };

describe('portal del trabajador', () => {
  it('rechaza una solicitud que se cruza con otra ya pedida', async () => {
    jest.spyOn(prisma.employee, 'findFirst').mockResolvedValue(employee as never);
    jest.spyOn(prisma.leaveRequest, 'count').mockResolvedValue(0);
    jest.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue({ id: 'otra' } as never);
    const create = jest.spyOn(prisma.leaveRequest, 'create').mockResolvedValue({} as never);

    await expect(requestLeaveFromPortal(TOKEN, { type: 'VACATION', startDate: '2026-12-01', endDate: '2026-12-05' })).rejects.toThrow('se cruza');
    expect(create).not.toHaveBeenCalled();
  });

  it('sin cruce, la solicitud queda creada', async () => {
    jest.spyOn(prisma.employee, 'findFirst').mockResolvedValue(employee as never);
    jest.spyOn(prisma.leaveRequest, 'count').mockResolvedValue(0);
    jest.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue(null);
    const create = jest.spyOn(prisma.leaveRequest, 'create').mockResolvedValue({ id: 'nueva' } as never);

    const result = await requestLeaveFromPortal(TOKEN, { type: 'VACATION', startDate: '2026-12-01', endDate: '2026-12-05' });
    expect(create).toHaveBeenCalledTimes(1);
    expect(result?.companyId).toBe('c1');
  });
});

describe('aprobar una solicitud', () => {
  it('no aprueba una solicitud que se cruza con otra ya aprobada', async () => {
    jest
      .spyOn(prisma.leaveRequest, 'findFirst')
      .mockResolvedValueOnce({ employeeId: 'e1', startDate: new Date('2026-12-01T12:00:00Z'), endDate: new Date('2026-12-05T12:00:00Z') } as never)
      .mockResolvedValueOnce({ id: 'aprobada' } as never);
    const update = jest.spyOn(prisma.leaveRequest, 'updateMany').mockResolvedValue({ count: 1 } as never);

    await expect(reviewLeaveRequest('c1', 'l1', 'u1', { decision: 'APPROVED', notes: undefined })).rejects.toThrow('ya aprobada');
    expect(update).not.toHaveBeenCalled();
  });

  it('rechazar no exige revisar cruces', async () => {
    const find = jest.spyOn(prisma.leaveRequest, 'findFirst');
    jest.spyOn(prisma.leaveRequest, 'updateMany').mockResolvedValue({ count: 1 } as never);
    jest.spyOn(prisma.leaveRequest, 'findFirstOrThrow').mockResolvedValue({ id: 'l1', status: 'REJECTED', businessDays: 5, employee: { fullName: 'Ana', email: null } } as never);

    await reviewLeaveRequest('c1', 'l1', 'u1', { decision: 'REJECTED', notes: undefined });
    expect(find).not.toHaveBeenCalled();
  });
});
