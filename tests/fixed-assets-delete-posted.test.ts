import { prisma } from '@/lib/prisma';
import { deleteAsset } from '@/modules/fixed-assets/services/fixed-assets.service';

/**
 * Auditoría 2026-11-28: borrar un activo cuya depreciación ya estaba en un
 * asiento dejaba una depreciación acumulada sin bien detrás.
 */

afterEach(() => jest.restoreAllMocks());

const asset = {
  id: 'a1',
  companyId: 'c1',
  acquisitionDate: new Date('2026-01-10T12:00:00Z'),
  depreciationStartDate: new Date('2026-01-10T12:00:00Z'),
  acquisitionCost: 1_200_000,
  residualValue: 0,
  usefulLifeMonths: 12,
  method: 'LINEAL',
  status: 'ACTIVE',
  disposalDate: null,
  disposalAmount: null,
};

describe('deleteAsset', () => {
  it('no elimina un activo con depreciación ya contabilizada', async () => {
    jest.spyOn(prisma.fixedAsset, 'findFirst').mockResolvedValue(asset as never);
    jest.spyOn(prisma.journalEntry, 'findMany').mockResolvedValue([{ sourceId: 'fixed-assets:2026-03', entryNumber: 41 }] as never);
    const remove = jest.spyOn(prisma.fixedAsset, 'deleteMany').mockResolvedValue({ count: 1 } as never);

    await expect(deleteAsset('c1', 'a1')).rejects.toThrow('asiento N° 41');
    expect(remove).not.toHaveBeenCalled();
  });

  it('elimina un activo cuyos meses contabilizados no lo incluyen', async () => {
    jest.spyOn(prisma.fixedAsset, 'findFirst').mockResolvedValue(asset as never);
    // Depreciación de 2025, antes de que el bien existiera.
    jest.spyOn(prisma.journalEntry, 'findMany').mockResolvedValue([{ sourceId: 'fixed-assets:2025-06', entryNumber: 3 }] as never);
    const remove = jest.spyOn(prisma.fixedAsset, 'deleteMany').mockResolvedValue({ count: 1 } as never);

    await deleteAsset('c1', 'a1');
    expect(remove).toHaveBeenCalledWith({ where: { id: 'a1', companyId: 'c1' } });
  });
});
