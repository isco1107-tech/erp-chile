/**
 * Club de clientes contra PostgreSQL real. Solo se habilita sobre una base
 * LOCAL desechable terminada en `_test`; nunca usa la DATABASE_URL del .env
 * (producción).
 *
 * WAREHOUSE_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/erp_club_test \
 *   npx jest tests/loyalty-club-db.test.ts --runInBand
 */
import type { PrismaClient } from '@prisma/client';
import type { MarketingEmailInput } from '@/lib/email/mailer';

const TEST_URL = process.env.WAREHOUSE_TEST_DATABASE_URL;
const safeDatabase = (url: string | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) && /_test$/.test(parsed.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
};
const describeDb = safeDatabase(TEST_URL) ? describe : describe.skip;

jest.mock('jose', () => ({ jwtVerify: jest.fn(), SignJWT: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn(async () => undefined) }));
jest.mock('@/lib/workflows/engine', () => ({ emitWorkflowEvent: jest.fn(async () => undefined) }));
jest.mock('@/lib/supersuite', () => ({ latidoCajaSupersuite: jest.fn() }));
// La cuenta de Brevo propia: solo importa si existe (el envío real se reemplaza por uno falso).
const brevoCompanies = new Set<string>();
jest.mock('@/lib/integrations/company-integrations', () => ({
  ...jest.requireActual('@/lib/integrations/company-integrations'),
  getCompanyEmailConfig: jest.fn(async (companyId: string) =>
    brevoCompanies.has(companyId) ? { apiKey: 'test-key', fromEmail: 'ofertas@tienda.cl', fromName: 'Tienda', privateAccount: true } : null,
  ),
}));

const CONSENT = 'Acepto que la tienda me envíe ofertas a mi correo. Puedo darme de baja con el enlace de cada correo.';

interface Fixture {
  companyId: string;
  warehouseId: string;
  userId: string;
  registerId: string;
  productId: string;
}

jest.setTimeout(60_000);

describeDb('Club de clientes contra PostgreSQL', () => {
  let prisma: PrismaClient;
  let cash: typeof import('@/modules/pos/services/cash.service');
  let pos: typeof import('@/modules/pos/services/pos.service');
  let sales: typeof import('@/modules/sales/services/sales.service');
  let stock: typeof import('@/modules/inventory/services/stock.service');
  let club: typeof import('@/modules/loyalty/services/club.service');
  let campaigns: typeof import('@/modules/loyalty/services/campaign.service');
  const companyIds: string[] = [];
  const run = Math.random().toString(36).slice(2, 10);
  let fixtureIndex = 0;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.cl';
    (process.env as Record<string, string>).NODE_ENV = 'production';
    ({ prisma } = await import('@/lib/prisma'));
    cash = await import('@/modules/pos/services/cash.service');
    pos = await import('@/modules/pos/services/pos.service');
    sales = await import('@/modules/sales/services/sales.service');
    stock = await import('@/modules/inventory/services/stock.service');
    club = await import('@/modules/loyalty/services/club.service');
    campaigns = await import('@/modules/loyalty/services/campaign.service');
  });

  async function fixture(options: { clubOn?: boolean; settings?: boolean } = {}): Promise<Fixture> {
    const key = `${run}-${++fixtureIndex}`;
    const clubOn = options.clubOn ?? true;
    const company = await prisma.company.create({
      data: {
        rut: `club-${key}`,
        businessName: `Club prueba ${key}`,
        features: { create: { hasPos: true, hasInventory: true, hasCustomerCare: true, hasLoyaltyClub: clubOn } },
        settings: { create: { allowNegativeStock: false } },
      },
    });
    companyIds.push(company.id);
    if (options.settings ?? true) {
      await club.saveLoyaltySettings(company.id, { enabled: true, spendPerPoint: 1000, consentText: CONSENT });
    }
    const warehouse = await prisma.warehouse.create({ data: { companyId: company.id, name: 'Sala de ventas', code: 'SALA', isDefault: true } });
    const user = await prisma.user.create({
      data: { companyId: company.id, email: `club-${key}@test.cl`, name: 'Cajera', role: 'SALES', passwordHash: 'test-not-a-real-password' },
    });
    const register = await cash.createCashRegister(company.id, { name: 'Caja 1', warehouseId: warehouse.id });
    const product = await prisma.product.create({
      data: { companyId: company.id, sku: 'PAN-1', name: 'Pan amasado', netPrice: 1000, grossPrice: 1190, isTrackable: true },
    });
    await stock.registerStockIn(company.id, { productId: product.id, warehouseId: warehouse.id, type: 'ADJUSTMENT_IN', quantity: 100, unitCost: 400, userId: user.id });
    return { companyId: company.id, warehouseId: warehouse.id, userId: user.id, registerId: register.id, productId: product.id };
  }

  async function openShift(f: Fixture) {
    return cash.openShift(f.companyId, f.userId, { cashRegisterId: f.registerId, initialAmount: 10_000 });
  }

  async function sell(f: Fixture, shiftId: string, rut: string, quantity: number, idempotencyKey?: string) {
    return pos.createPosSale(f.companyId, f.userId, shiftId, {
      items: [{ productId: f.productId, quantity }],
      paymentMethod: 'EFECTIVO',
      cashReceived: 100_000,
      customerRut: rut,
      idempotencyKey,
    });
  }

  async function member(f: Fixture, memberId: string) {
    return prisma.loyaltyMember.findFirstOrThrow({ where: { companyId: f.companyId, id: memberId } });
  }

  afterAll(async () => {
    if (!prisma) return;
    try {
      await prisma.$transaction(async (tx) => {
        for (const companyId of companyIds) {
          await tx.loyaltyCampaignRecipient.deleteMany({ where: { companyId } });
          await tx.loyaltyCampaign.deleteMany({ where: { companyId } });
          await tx.loyaltyEntry.deleteMany({ where: { companyId } });
          await tx.loyaltyMember.deleteMany({ where: { companyId } });
          await tx.loyaltySettings.deleteMany({ where: { companyId } });
          await tx.payment.deleteMany({ where: { companyId } });
          await tx.salesDocumentItem.deleteMany({ where: { companyId } });
          await tx.salesDocument.deleteMany({ where: { companyId } });
          await tx.cashMovement.deleteMany({ where: { companyId } });
          await tx.cashShift.deleteMany({ where: { companyId } });
          await tx.cashRegister.deleteMany({ where: { companyId } });
          await tx.folioSequence.deleteMany({ where: { companyId } });
          await tx.inventoryLot.deleteMany({ where: { companyId } });
          await tx.inventoryMovement.deleteMany({ where: { companyId } });
          await tx.stock.deleteMany({ where: { companyId } });
          await tx.product.deleteMany({ where: { companyId } });
          await tx.contact.deleteMany({ where: { companyId } });
          await tx.warehouse.deleteMany({ where: { companyId } });
          await tx.user.deleteMany({ where: { companyId } });
          await tx.company.deleteMany({ where: { id: companyId } });
        }
      }, { timeout: 60_000 });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('inscribe en caja con el consentimiento como foto, y no dos veces', async () => {
    const f = await fixture();
    const enrolled = await club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-5', name: 'Ana Soto', email: 'Ana@Example.cl', marketingConsent: true }, 'CAJA');
    const row = await member(f, enrolled.id);
    expect(row).toMatchObject({ status: 'ACTIVE', joinedChannel: 'CAJA', joinedByUserId: f.userId, pointsBalance: 0, marketingConsent: true, marketingConsentVersion: 1, marketingConsentText: CONSENT });
    const contact = await prisma.contact.findFirstOrThrow({ where: { companyId: f.companyId, id: row.contactId } });
    expect(contact).toMatchObject({ rutClean: '123456785', razonSocial: 'Ana Soto', email: 'ana@example.cl' });

    await expect(club.enrollMember(f.companyId, f.userId, { rut: '12345678-5', marketingConsent: false }, 'PANEL')).rejects.toThrow('ya es socio');
    await expect(club.enrollMember(f.companyId, f.userId, { rut: '66.666.666-6', marketingConsent: false }, 'CAJA')).rejects.toThrow('consumidor final');
    await expect(club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-9', marketingConsent: false }, 'CAJA')).rejects.toThrow('RUT no es válido');
  });

  it('cambiar el texto del consentimiento sube la versión; los ya aceptados conservan el suyo', async () => {
    const f = await fixture();
    const first = await club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-5', email: 'a@example.cl', marketingConsent: true }, 'CAJA');
    const saved = await club.saveLoyaltySettings(f.companyId, { enabled: true, spendPerPoint: 1000, consentText: `${CONSENT} Versión nueva.` });
    expect(saved.consentVersion).toBe(2);
    const second = await club.enrollMember(f.companyId, f.userId, { rut: '11.111.111-1', email: 'b@example.cl', marketingConsent: true }, 'CAJA');
    expect((await member(f, first.id)).marketingConsentVersion).toBe(1);
    expect((await member(f, second.id))).toMatchObject({ marketingConsentVersion: 2, marketingConsentText: `${CONSENT} Versión nueva.` });
  });

  it('una venta en caja suma puntos en la misma transacción, sin duplicar al reintentar, y anularla los resta', async () => {
    const f = await fixture();
    const enrolled = await club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-5', marketingConsent: false }, 'CAJA');
    const shift = await openShift(f);
    // 9 × 1.190 = 10.710 → 10 puntos con 1 punto cada 1.000.
    const sale = await sell(f, shift.id, '12.345.678-5', 9, `club-${run}-sale`);
    expect(sale.totalAmount).toBe(10_710);
    expect(sale.loyalty).toEqual({ points: 10, balance: 10 });
    const entry = await prisma.loyaltyEntry.findFirstOrThrow({ where: { companyId: f.companyId, salesDocumentId: sale.id } });
    expect(entry).toMatchObject({ kind: 'EARN', points: 10, basisAmount: 10_710, spendPerPoint: 1000, userId: f.userId, memberId: enrolled.id });

    // El reintento de la MISMA venta devuelve la misma boleta y no vuelve a sumar.
    const replay = await sell(f, shift.id, '12.345.678-5', 9, `club-${run}-sale`);
    expect(replay.id).toBe(sale.id);
    expect(await prisma.loyaltyEntry.count({ where: { companyId: f.companyId, memberId: enrolled.id } })).toBe(1);
    expect((await member(f, enrolled.id)).pointsBalance).toBe(10);

    await sales.cancelSalesDocument(f.companyId, sale.id, 'Error de digitación');
    const reverse = await prisma.loyaltyEntry.findFirstOrThrow({ where: { companyId: f.companyId, salesDocumentId: sale.id, kind: 'REVERSE' } });
    expect(reverse.points).toBe(-10);
    expect((await member(f, enrolled.id)).pointsBalance).toBe(0);
  });

  it('sin club, con el club apagado o para quien no es socio, la venta no suma', async () => {
    const off = await fixture({ clubOn: false });
    await prisma.loyaltySettings.updateMany({ where: { companyId: off.companyId }, data: { enabled: true } });
    const offContact = await prisma.contact.create({ data: { companyId: off.companyId, rut: '12.345.678-5', rutClean: '123456785', razonSocial: 'Ana', isCustomer: true } });
    const offMember = await prisma.loyaltyMember.create({ data: { companyId: off.companyId, contactId: offContact.id, joinedChannel: 'PANEL' } });
    const offShift = await openShift(off);
    expect((await sell(off, offShift.id, '12.345.678-5', 5)).loyalty).toBeNull();
    expect((await member(off, offMember.id)).pointsBalance).toBe(0);
    expect(await club.findPosClubInfo(off.companyId, '12.345.678-5')).toBeNull();

    const disabled = await fixture();
    await club.saveLoyaltySettings(disabled.companyId, { enabled: false, spendPerPoint: 1000, consentText: CONSENT });
    const disabledShift = await openShift(disabled);
    expect((await sell(disabled, disabledShift.id, '12.345.678-5', 5)).loyalty).toBeNull();

    const on = await fixture();
    const shift = await openShift(on);
    expect((await sell(on, shift.id, '12.345.678-5', 5)).loyalty).toBeNull();
    expect(await prisma.loyaltyEntry.count({ where: { companyId: on.companyId } })).toBe(0);
    expect(await club.findPosClubInfo(on.companyId, '12.345.678-5')).toMatchObject({ memberId: null, canEnroll: true, spendPerPoint: 1000, consentText: CONSENT });
    expect(await club.findPosClubInfo(on.companyId, '66.666.666-6')).toBeNull();
  });

  it('un ajuste manual nunca deja el saldo bajo cero y queda con su motivo', async () => {
    const f = await fixture();
    const enrolled = await club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-5', marketingConsent: false }, 'PANEL');
    expect(await club.adjustPoints(f.companyId, f.userId, { memberId: enrolled.id, points: 50, reason: 'Bienvenida' })).toBe(50);
    await expect(club.adjustPoints(f.companyId, f.userId, { memberId: enrolled.id, points: -51, reason: 'Corrección' })).rejects.toThrow();
    expect(await club.adjustPoints(f.companyId, f.userId, { memberId: enrolled.id, points: -50, reason: 'Corrección' })).toBe(0);
    const entries = await prisma.loyaltyEntry.findMany({ where: { companyId: f.companyId, memberId: enrolled.id }, orderBy: { createdAt: 'asc' } });
    expect(entries.map((e) => [e.kind, e.points, e.reason])).toEqual([['ADJUST', 50, 'Bienvenida'], ['ADJUST', -50, 'Corrección']]);
  });

  it('otra empresa no ve ni toca a los socios ni las campañas ajenas', async () => {
    const a = await fixture();
    const b = await fixture();
    const enrolled = await club.enrollMember(a.companyId, a.userId, { rut: '12.345.678-5', email: 'a@example.cl', marketingConsent: true }, 'CAJA');
    const campaign = await campaigns.createCampaign(a.companyId, a.userId, { name: 'Ofertas', subject: 'Ofertas de la semana', intro: 'Esta semana: pan a precio de feria.' });
    expect(await club.getMemberDetail(b.companyId, enrolled.id)).toBeNull();
    await expect(club.adjustPoints(b.companyId, b.userId, { memberId: enrolled.id, points: 10, reason: 'Intento ajeno' })).rejects.toThrow();
    expect(await club.leaveClub(b.companyId, enrolled.id)).toBe(false);
    await expect(club.setMarketingConsent(b.companyId, enrolled.id, false, 'PANEL')).rejects.toThrow();
    expect(await campaigns.getCampaign(b.companyId, campaign.id)).toBeNull();
    expect(await campaigns.deleteCampaign(b.companyId, campaign.id)).toBe(false);
    await expect(campaigns.startCampaign(b.companyId, campaign.id)).rejects.toThrow('No se encontró');
    // La caja de B no ve al socio de A aunque tenga el mismo RUT.
    expect(await club.findPosClubInfo(b.companyId, '12.345.678-5')).toMatchObject({ memberId: null, canEnroll: true });
    expect((await member(a, enrolled.id))).toMatchObject({ status: 'ACTIVE', marketingConsent: true, pointsBalance: 0 });
  });

  it('una campaña llega solo a quienes aceptaron, revisa el permiso antes de cada correo y se da de baja por el enlace', async () => {
    const f = await fixture();
    brevoCompanies.add(f.companyId);
    const ana = await club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-5', name: 'Ana Soto', email: 'ana@example.cl', marketingConsent: true }, 'CAJA');
    const beto = await club.enrollMember(f.companyId, f.userId, { rut: '11.111.111-1', name: 'Beto', email: 'beto@example.cl', marketingConsent: true }, 'CAJA');
    await club.enrollMember(f.companyId, f.userId, { rut: '22.222.222-2', name: 'Carla', email: 'carla@example.cl', marketingConsent: false }, 'CAJA');
    const left = await club.enrollMember(f.companyId, f.userId, { rut: '33.333.333-3', name: 'Dani', email: 'dani@example.cl', marketingConsent: true }, 'CAJA');
    await club.leaveClub(f.companyId, left.id);

    const draft = await campaigns.createCampaign(f.companyId, f.userId, {
      name: 'Pan',
      subject: 'Pan amasado en oferta',
      intro: 'Esta semana el pan amasado está a precio especial.',
      productIds: [f.productId],
    });
    expect(await campaigns.estimateAudience(f.companyId, {})).toBe(2);
    expect(await campaigns.startCampaign(f.companyId, draft.id)).toEqual({ recipients: 2 });
    await expect(campaigns.startCampaign(f.companyId, draft.id)).rejects.toThrow('ya se envió');
    await expect(campaigns.updateCampaign(f.companyId, draft.id, { name: 'Otro', subject: 'Otro asunto', intro: 'Otro mensaje de prueba.' })).rejects.toThrow();

    // Beto se da de baja ANTES de que salga su correo: queda omitido.
    await club.setMarketingConsent(f.companyId, beto.id, false, 'PANEL');

    const sent: MarketingEmailInput[] = [];
    const fakeSend = jest.fn(async (_companyId: string, input: MarketingEmailInput) => {
      sent.push(input);
      return { status: 'sent' as const, provider: 'brevo' as const };
    });
    const batch = await campaigns.sendCampaignBatch(f.companyId, draft.id, fakeSend);
    expect(batch).toEqual({ sent: 1, failed: 0, skipped: 1, remaining: 0, status: 'SENT' });
    expect(fakeSend).toHaveBeenCalledTimes(1);
    expect(fakeSend.mock.calls[0]?.[0]).toBe(f.companyId);
    expect(sent[0]?.to).toBe('ana@example.cl');
    expect(sent[0]?.html).toContain('Pan amasado');
    const header = sent[0]?.headers?.['List-Unsubscribe'] ?? '';
    expect(sent[0]?.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    const token = /\/baja\/([^>]+)>$/.exec(header)?.[1] ?? '';
    expect(token.length).toBeGreaterThan(20);
    // En la base queda solo el SHA-256 del enlace, nunca el enlace.
    const recipient = await prisma.loyaltyCampaignRecipient.findFirstOrThrow({ where: { companyId: f.companyId, campaignId: draft.id, memberId: ana.id } });
    expect(recipient.status).toBe('SENT');
    expect(recipient.tokenHash).not.toContain(token);
    expect(sent[0]?.html).toContain(`/baja/${token}`);

    // Lote siguiente: ya no queda nada y no se reenvía.
    expect(await campaigns.sendCampaignBatch(f.companyId, draft.id, fakeSend)).toEqual({ sent: 0, failed: 0, skipped: 0, remaining: 0, status: 'SENT' });
    expect(fakeSend).toHaveBeenCalledTimes(1);

    // Ana compra después del envío: cuenta como compra de una destinataria.
    const shift = await openShift(f);
    await sell(f, shift.id, '12.345.678-5', 2);
    const results = await campaigns.getCampaignResults(f.companyId, draft.id);
    expect(results).toMatchObject({ recipients: 2, sent: 1, skipped: 1, failed: 0, pending: 0, unsubscribed: 0, buyers: 1, purchases: 1, purchaseAmount: 2380 });
    expect(results?.featured).toEqual([{ productId: f.productId, name: 'Pan amasado', quantity: 2, amount: 2380 }]);

    // Baja por el enlace: la empresa sale del token; repetirla no cambia nada.
    expect(await campaigns.getUnsubscribeView(token)).toEqual({ companyName: expect.stringContaining('Club prueba'), alreadyUnsubscribed: false });
    expect(await campaigns.unsubscribeByToken(token)).toMatchObject({ alreadyUnsubscribed: true });
    expect(await campaigns.unsubscribeByToken(token)).toMatchObject({ alreadyUnsubscribed: true });
    expect(await member(f, ana.id)).toMatchObject({ marketingConsent: false, marketingRevokedVia: 'CORREO', status: 'ACTIVE' });
    expect((await campaigns.getCampaignResults(f.companyId, draft.id))?.unsubscribed).toBe(1);
    expect(await campaigns.getUnsubscribeView('token-inventado-que-no-existe-en-la-base-xx')).toBeNull();
    expect(await campaigns.unsubscribeByToken('corto')).toBeNull();
  });

  it('sin la cuenta de Brevo propia no se envía ni la prueba', async () => {
    const f = await fixture();
    await club.enrollMember(f.companyId, f.userId, { rut: '12.345.678-5', email: 'ana@example.cl', marketingConsent: true }, 'CAJA');
    const draft = await campaigns.createCampaign(f.companyId, f.userId, { name: 'Pan', subject: 'Pan amasado en oferta', intro: 'Esta semana el pan amasado está a precio especial.' });
    const fakeSend = jest.fn(async () => ({ status: 'sent' as const, provider: 'brevo' as const }));
    await expect(campaigns.sendCampaignTest(f.companyId, draft.id, 'yo@example.cl', fakeSend)).rejects.toThrow('Brevo');
    await expect(campaigns.startCampaign(f.companyId, draft.id)).rejects.toThrow('Brevo');
    expect(fakeSend).not.toHaveBeenCalled();
    expect((await campaigns.getCampaign(f.companyId, draft.id))?.status).toBe('DRAFT');
  });
});
