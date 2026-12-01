import { prisma } from '@/lib/prisma';

jest.mock('@/modules/accounting/services/chart-setup.service', () => ({ ensureChartOfAccounts: jest.fn() }));
jest.mock('@/modules/workspace/services/workspace.service', () => ({ setDisabledNavItems: jest.fn() }));

import { createTenant } from '@/modules/platform/services/platform.service';
import { companyCreateSchema } from '@/modules/platform/schema';
import type { CompanyCreateInput } from '@/modules/platform/schema';
import { DEFAULT_FEATURES } from '@/lib/auth/modules';

/** Alta de empresas fuera de Chile: el identificador, la moneda y el impuesto salen del país, nunca de un valor escrito en código. */

const chile = {
  rut: '76.086.428-5',
  businessName: 'Segunda SpA',
  email: '',
  planName: 'Base',
  maxUsers: 3,
  maxWarehouses: 1,
  status: 'ACTIVE' as const,
  features: { ...DEFAULT_FEATURES, hasMultiCompany: false, hasAccounting: false },
  adminName: 'Dueña',
  adminEmail: 'duena@empresa.cl',
  adminPassword: 'Clave1234',
};

const argentina = { ...chile, rut: '30-71234567-1', countryCode: 'AR', baseCurrency: 'ARS', taxName: 'IVA', taxRateBps: 2100 };

function mockTransaction() {
  const tx = {
    company: { create: jest.fn(async ({ data }: { data: { businessName: string } }) => ({ id: 'c2', businessName: data.businessName })) },
    warehouse: { create: jest.fn() },
    companyMembership: { create: jest.fn() },
    user: { create: jest.fn() },
  };
  jest.spyOn(prisma, '$transaction').mockImplementation((async (fn: (client: typeof tx) => unknown) => fn(tx)) as never);
  return tx;
}

afterEach(() => jest.restoreAllMocks());

describe('companyCreateSchema por país', () => {
  const problemas = (input: object) => companyCreateSchema.safeParse(input).error?.issues.map((i) => i.path.join('.')) ?? [];

  it('Chile sigue igual: RUT con dígito verificador y sin datos fiscales extra', () => {
    expect(companyCreateSchema.safeParse(chile).success).toBe(true);
    expect(companyCreateSchema.safeParse({ ...chile, rut: '76.086.428-0' }).error?.issues[0]?.message).toBe('El RUT de la empresa no es válido');
    expect(problemas({ ...chile, taxRateBps: 2100 })).toContain('taxRateBps');
  });

  it('Argentina valida el CUIT con su dígito verificador', () => {
    expect(companyCreateSchema.safeParse(argentina).success).toBe(true);
    expect(problemas({ ...argentina, rut: '30-71234567-9' })).toEqual(['rut']);
    expect(problemas({ ...argentina, rut: '76.086.428-5' })).toEqual(['rut']);
  });

  it('fuera de Chile exige moneda, nombre y tasa del impuesto: no hay tasa por defecto', () => {
    const { baseCurrency, taxName, taxRateBps, ...sinFiscal } = argentina;
    void baseCurrency; void taxName; void taxRateBps;
    expect(problemas(sinFiscal).sort()).toEqual(['baseCurrency', 'taxName', 'taxRateBps']);
  });

  it('rechaza país o moneda que no existen', () => {
    expect(problemas({ ...argentina, countryCode: 'XX' })).toContain('countryCode');
    expect(problemas({ ...argentina, baseCurrency: 'PESOS' })).toContain('baseCurrency');
  });
});

describe('createTenant fuera de Chile', () => {
  it('guarda el CUIT con su tipo y deja país, moneda e impuesto en los ajustes de la empresa', async () => {
    jest.spyOn(prisma.company, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue(null);
    const tx = mockTransaction();

    await createTenant(argentina as CompanyCreateInput);

    const data = tx.company.create.mock.calls[0]![0].data as unknown as { rut: string; taxIdType?: string; settings: { create: object } };
    expect(data.rut).toBe('30-71234567-1');
    expect(data.taxIdType).toBe('CUIT');
    expect(data.settings.create).toEqual({ countryCode: 'AR', baseCurrency: 'ARS', taxName: 'IVA', taxRateBps: 2100 });
  });

  it('una empresa chilena sigue naciendo con los ajustes por defecto', async () => {
    jest.spyOn(prisma.company, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue(null);
    const tx = mockTransaction();

    await createTenant(chile as CompanyCreateInput);

    const data = tx.company.create.mock.calls[0]![0].data as unknown as { rut: string; taxIdType?: string; settings: { create: object } };
    expect(data.rut).toBe('76.086.428-5');
    expect(data.taxIdType).toBeUndefined();
    expect(data.settings.create).toEqual({});
  });

  it('no crea la empresa con un CUIT inválido ni sin impuesto', async () => {
    jest.spyOn(prisma.company, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue(null);
    await expect(createTenant({ ...argentina, rut: '30-71234567-9' } as CompanyCreateInput)).rejects.toThrow('CUIT');
    await expect(createTenant({ ...argentina, taxRateBps: undefined } as CompanyCreateInput)).rejects.toThrow('moneda base, nombre y tasa');
  });
});
