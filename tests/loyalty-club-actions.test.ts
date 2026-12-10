/**
 * Club de clientes: quién puede leer o escribir, el interruptor propio del
 * club y que todo opere sobre la empresa de la sesión. La ruta pública de
 * baja: nunca por GET, un clic del proveedor de correo y el botón de la página.
 */
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import * as club from '@/modules/loyalty/services/club.service';
import * as campaigns from '@/modules/loyalty/services/campaign.service';
import {
  adjustPointsAction,
  enrollMemberAction,
  getClubOverviewAction,
  getMemberAction,
  saveClubSettingsAction,
  searchCampaignProductsAction,
  sendCampaignBatchAction,
  sendCampaignTestAction,
  startCampaignAction,
} from '@/modules/loyalty/actions/club.actions';

const permissions = new Set<string>();
const features = { hasLoyaltyClub: true };
const session = { id: 'user-1', email: 'duena@example.cl', companyId: 'company-1' };

jest.mock('server-only', () => ({}));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/prisma', () => ({
  prisma: {
    category: { findMany: jest.fn().mockResolvedValue([]) },
    product: { findMany: jest.fn().mockResolvedValue([{ id: 'p1', name: 'Pan', sku: 'PAN', grossPrice: 1190 }]) },
  },
}));
jest.mock('@/lib/auth/guards', () => ({
  requireAuthWithPermission: jest.fn(async (permission: string) => {
    if (!permissions.has(permission)) throw new Error('Sin permiso');
    return session;
  }),
  assertModuleEnabled: jest.fn(() => {
    if (!features.hasLoyaltyClub) throw new Error('Módulo no contratado');
  }),
  authErrorMessage: (error: unknown) => (error instanceof Error && ['Sin permiso', 'Módulo no contratado'].includes(error.message) ? error.message : null),
  can: (_session: unknown, permission: string) => permissions.has(permission),
}));
jest.mock('@/modules/loyalty/services/club.service', () => {
  class LoyaltyError extends Error {}
  return {
    LoyaltyError,
    getLoyaltySettings: jest.fn(),
    listMembers: jest.fn(),
    saveLoyaltySettings: jest.fn(),
    enrollMember: jest.fn(),
    getMemberDetail: jest.fn(),
    adjustPoints: jest.fn(),
    setMarketingConsent: jest.fn(),
    leaveClub: jest.fn(),
  };
});
jest.mock('@/modules/loyalty/services/campaign.service', () => ({
  listCampaigns: jest.fn(),
  hasOwnBrevo: jest.fn(),
  getCampaign: jest.fn(),
  getCampaignResults: jest.fn(),
  createCampaign: jest.fn(),
  updateCampaign: jest.fn(),
  deleteCampaign: jest.fn(),
  estimateAudience: jest.fn(),
  previewCampaign: jest.fn(),
  sendCampaignTest: jest.fn(),
  startCampaign: jest.fn(),
  sendCampaignBatch: jest.fn(),
}));

const CONSENT = 'Acepto que la tienda me envíe ofertas a mi correo y sé cómo darme de baja.';

beforeEach(() => {
  jest.clearAllMocks();
  permissions.clear();
  features.hasLoyaltyClub = true;
  jest.mocked(club.getLoyaltySettings).mockResolvedValue({ enabled: true, spendPerPoint: 1000, consentText: CONSENT, consentVersion: 1 });
  jest.mocked(club.listMembers).mockResolvedValue({ members: [], total: 0, active: 0, withConsent: 0 });
  jest.mocked(campaigns.listCampaigns).mockResolvedValue([]);
  jest.mocked(campaigns.hasOwnBrevo).mockResolvedValue(false);
});

describe('Club de clientes: acceso', () => {
  it('leer exige customercare:read y el club contratado', async () => {
    expect(await getClubOverviewAction()).toEqual({ success: false, error: 'Sin permiso' });
    permissions.add('customercare:read');
    features.hasLoyaltyClub = false;
    expect(await getClubOverviewAction()).toEqual({ success: false, error: 'Módulo no contratado' });
    features.hasLoyaltyClub = true;
    const result = await getClubOverviewAction('ana');
    expect(result.success && result.data.canWrite).toBe(false);
    expect(club.listMembers).toHaveBeenCalledWith('company-1', 'ana');
  });

  it('con solo lectura no escribe nada', async () => {
    permissions.add('customercare:read');
    expect((await saveClubSettingsAction({ enabled: false, spendPerPoint: null, consentText: null })).success).toBe(false);
    expect((await enrollMemberAction({ rut: '12.345.678-5', marketingConsent: false })).success).toBe(false);
    expect((await adjustPointsAction({ memberId: 'm1', points: 10, reason: 'Bienvenida' })).success).toBe(false);
    expect((await startCampaignAction('c1')).success).toBe(false);
    expect((await sendCampaignBatchAction('c1')).success).toBe(false);
    expect((await sendCampaignTestAction('c1')).success).toBe(false);
    expect(club.saveLoyaltySettings).not.toHaveBeenCalled();
    expect(club.enrollMember).not.toHaveBeenCalled();
    expect(club.adjustPoints).not.toHaveBeenCalled();
    expect(campaigns.startCampaign).not.toHaveBeenCalled();
    expect(campaigns.sendCampaignBatch).not.toHaveBeenCalled();
    expect(campaigns.sendCampaignTest).not.toHaveBeenCalled();
  });

  it('el club apagado frena también la escritura', async () => {
    permissions.add('customercare:write');
    features.hasLoyaltyClub = false;
    expect(await enrollMemberAction({ rut: '12.345.678-5', marketingConsent: false })).toEqual({ success: false, error: 'Módulo no contratado' });
    expect(club.enrollMember).not.toHaveBeenCalled();
  });
});

describe('Club de clientes: operaciones', () => {
  beforeEach(() => {
    permissions.add('customercare:read');
    permissions.add('customercare:write');
  });

  it('inscribe desde el panel en la empresa de la sesión y lo audita', async () => {
    jest.mocked(club.enrollMember).mockResolvedValue({ id: 'm1' } as Awaited<ReturnType<typeof club.enrollMember>>);
    const result = await enrollMemberAction({ rut: '12.345.678-5', email: 'ana@example.cl', marketingConsent: true });
    expect(result.success).toBe(true);
    expect(club.enrollMember).toHaveBeenCalledWith('company-1', 'user-1', expect.objectContaining({ marketingConsent: true }), 'PANEL');
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'company-1', entity: 'LoyaltyMember', entityId: 'm1', action: 'CREATE' }));
  });

  it('valida antes de llamar al servicio', async () => {
    expect(await adjustPointsAction({ memberId: 'm1', points: 0, reason: 'Corrección' })).toMatchObject({ success: false });
    expect(await saveClubSettingsAction({ enabled: true, spendPerPoint: null, consentText: CONSENT })).toMatchObject({ success: false });
    expect(await getMemberAction(42)).toEqual({ success: false, error: 'Socio inválido' });
    expect(club.adjustPoints).not.toHaveBeenCalled();
    expect(club.saveLoyaltySettings).not.toHaveBeenCalled();
  });

  it('muestra el mensaje de una regla del club y esconde un error técnico', async () => {
    jest.mocked(club.adjustPoints).mockRejectedValueOnce(new club.LoyaltyError('El saldo no puede quedar bajo cero'));
    expect(await adjustPointsAction({ memberId: 'm1', points: -10, reason: 'Corrección' })).toEqual({ success: false, error: 'El saldo no puede quedar bajo cero' });
    expect(captureException).not.toHaveBeenCalled();

    jest.mocked(club.adjustPoints).mockRejectedValueOnce(new Error('connection reset'));
    expect(await adjustPointsAction({ memberId: 'm1', points: -10, reason: 'Corrección' })).toEqual({ success: false, error: 'No se pudo completar la operación. Intenta de nuevo' });
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ module: 'club_clientes', companyId: 'company-1' }));
  });

  it('la prueba de campaña va al correo de quien la arma', async () => {
    jest.mocked(campaigns.sendCampaignTest).mockResolvedValue({ status: 'sent', provider: 'brevo' });
    expect(await sendCampaignTestAction('c1')).toMatchObject({ success: true, message: 'Prueba enviada a duena@example.cl' });
    expect(campaigns.sendCampaignTest).toHaveBeenCalledWith('company-1', 'c1', 'duena@example.cl');
  });

  it('enviar la campaña la audita con la cantidad de destinatarios', async () => {
    jest.mocked(campaigns.startCampaign).mockResolvedValue({ recipients: 12 });
    expect(await startCampaignAction('c1')).toMatchObject({ success: true, data: { recipients: 12 } });
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ entity: 'LoyaltyCampaign', entityId: 'c1', metadata: { enviada: true, destinatarios: 12 } }));
  });

  it('el buscador de productos filtra por la empresa de la sesión', async () => {
    const { prisma } = jest.requireMock('@/lib/prisma') as { prisma: { product: { findMany: jest.Mock } } };
    expect(await searchCampaignProductsAction('')).toEqual({ success: true, data: [] });
    expect(prisma.product.findMany).not.toHaveBeenCalled();
    await searchCampaignProductsAction('pan');
    expect(prisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ companyId: 'company-1', isActive: true }) }));
  });
});
