jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));

import { prisma } from '@/lib/prisma';
import { PROCESSING_AGREEMENT_VERSION } from '@/lib/privacy/constants';
import { acceptProcessingAgreement, getAgreementStatus, loadCompanyPolicyByCompany, savePrivacyProfile } from '@/modules/data-protection/services/profile.service';

type Row = Record<string, unknown>;
const COMPANY = 'company-a';
afterEach(() => jest.restoreAllMocks());

describe('perfil de privacidad y contrato de encargo', () => {
  it('guardar el perfil es por empresa y sube la versión en cada cambio', async () => {
    const upsert = jest.spyOn(prisma.companyPrivacyProfile, 'upsert').mockResolvedValue({ id: 'p1', version: 2 } as never);
    await savePrivacyProfile(COMPANY, 'u1', { usesAi: false, usesProfiling: false, rightsEmail: ' derechos@chakra.cl ', dpoName: '' });
    const call = upsert.mock.calls[0]![0] as { where: Row; create: Row; update: Row };
    expect(call.where).toEqual({ companyId: COMPANY });
    expect(call.create).toMatchObject({ companyId: COMPANY, rightsEmail: 'derechos@chakra.cl', dpoName: null });
    expect(call.update).toMatchObject({ version: { increment: 1 } });
  });

  it('la empresa acepta el contrato una sola vez por versión, con quien aceptó', async () => {
    jest.spyOn(prisma.companyProcessingAgreement, 'findFirst').mockResolvedValueOnce(null);
    const create = jest.spyOn(prisma.companyProcessingAgreement, 'create').mockResolvedValue({ id: 'a1' } as never);
    await acceptProcessingAgreement(COMPANY, { id: 'u1', email: 'Admin@Chakra.cl' });
    expect((create.mock.calls[0]![0] as { data: Row }).data).toMatchObject({ companyId: COMPANY, version: PROCESSING_AGREEMENT_VERSION, acceptedByEmail: 'admin@chakra.cl' });
    jest.spyOn(prisma.companyProcessingAgreement, 'findFirst').mockResolvedValueOnce({ id: 'a1' } as never);
    await expect(acceptProcessingAgreement(COMPANY, { id: 'u1', email: 'a@b.cl' })).rejects.toThrow(/ya aceptó/);
  });

  it('el estado del contrato consulta solo la empresa pedida', async () => {
    const find = jest.spyOn(prisma.companyProcessingAgreement, 'findFirst').mockResolvedValue(null);
    expect((await getAgreementStatus(COMPANY)).acceptedAt).toBeNull();
    expect((find.mock.calls[0]![0] as { where: Row }).where).toMatchObject({ companyId: COMPANY });
  });

  it('la política solo incluye las actividades de los módulos contratados por ESA empresa', async () => {
    jest.spyOn(prisma.company, 'findUnique').mockResolvedValue({ businessName: 'Chakra', rut: null, address: null, email: null } as never);
    jest.spyOn(prisma.companyPrivacyProfile, 'findUnique').mockResolvedValue(null);
    const features = jest.spyOn(prisma.companyFeatures, 'findUnique').mockResolvedValue({ hasAcademy: true } as never);
    const policy = await loadCompanyPolicyByCompany(COMPANY, 'https://app.test/derechos/x');
    expect((features.mock.calls[0]![0] as { where: Row }).where).toEqual({ companyId: COMPANY });
    const data = policy!.sections.find((s) => s.id === 'datos')!.items!.join('\n');
    expect(data).toMatch(/[Aa]cademia|alumn/);
    expect(data).not.toMatch(/Boletas de honorarios/);
  });
});
