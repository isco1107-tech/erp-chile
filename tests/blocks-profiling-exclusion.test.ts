jest.mock('server-only', () => ({}));

import { prisma } from '@/lib/prisma';
import { activeBlockIdentifiers } from '@/modules/data-protection/services/blocks.service';

describe('exclusión de perfilamiento por bloqueo (art. 8 bis)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('junta correos y RUT de los bloqueos vigentes de ESA empresa', async () => {
    const spy = jest.spyOn(prisma.dataSubjectBlock, 'findMany').mockResolvedValue([
      { email: 'ana@x.cl', rutClean: '111111111' },
      { email: 'luis@x.cl', rutClean: null },
    ] as never);
    const result = await activeBlockIdentifiers('company-1');
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: 'company-1', releasedAt: null } }));
    expect([...result.emails]).toEqual(['ana@x.cl', 'luis@x.cl']);
    expect([...result.ruts]).toEqual(['111111111']);
  });
});
