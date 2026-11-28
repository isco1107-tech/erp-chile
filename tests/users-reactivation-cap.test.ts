import { prisma } from '@/lib/prisma';
import { toggleUserStatus } from '@/lib/services/users.service';

/**
 * Auditoría 2026-11-28: reactivar a un usuario suspendido no miraba el máximo
 * de usuarios del plan (invitar y crear sí): se podía suspender a alguien,
 * ocupar su cupo con otro y reactivarlo, superando lo contratado.
 */

afterEach(() => jest.restoreAllMocks());

function setup(target: { isActive: boolean; role: string }, activeUsers: number, maxUsers: number) {
  jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({ id: 'u2', companyId: 'c1', ...target } as never);
  jest.spyOn(prisma.user, 'findFirstOrThrow').mockResolvedValue({ id: 'u2', isActive: !target.isActive } as never);
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    company: { findUnique: jest.fn().mockResolvedValue({ maxUsers }) },
    user: { count: jest.fn().mockResolvedValue(activeUsers), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (callback: (t: typeof tx) => unknown) => callback(tx)) as never);
  return tx;
}

describe('toggleUserStatus', () => {
  it('no reactiva si el plan ya está lleno', async () => {
    const tx = setup({ isActive: false, role: 'SALES' }, 5, 5);
    await expect(toggleUserStatus('c1', 'u1', 'u2', 'OWNER')).rejects.toThrow('5 usuarios activos');
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('reactiva si queda cupo', async () => {
    const tx = setup({ isActive: false, role: 'SALES' }, 4, 5);
    await toggleUserStatus('c1', 'u1', 'u2', 'OWNER');
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { id: 'u2', companyId: 'c1', isActive: false }, data: { isActive: true } });
  });

  it('suspender no revisa el cupo', async () => {
    const tx = setup({ isActive: true, role: 'SALES' }, 9, 5);
    await toggleUserStatus('c1', 'u1', 'u2', 'OWNER');
    expect(tx.user.count).not.toHaveBeenCalled();
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { id: 'u2', companyId: 'c1', isActive: true }, data: { isActive: false } });
  });
});
