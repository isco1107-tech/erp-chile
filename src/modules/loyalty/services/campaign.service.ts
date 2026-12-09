import 'server-only';

import type { DteType, LoyaltyCampaignStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getAppUrl, sendCompanyMarketingEmail, type EmailResult, type MarketingEmailInput } from '@/lib/email/mailer';
import { getCompanyEmailConfig } from '@/lib/integrations/company-integrations';
import { hashPortalToken, isPortalTokenShape, newPortalToken } from '@/lib/security/portal-token';
import { buildCampaignEmail, type CampaignEmailProduct } from '@/lib/loyalty/campaign-email';
import {
  campaignDraftSchema,
  campaignSegmentSchema,
  describeSegment,
  endOfSantiagoDay,
  greetingName,
  measurementWindow,
  type CampaignDraftInput,
  type CampaignSegment,
} from '@/lib/loyalty/club';
import { LoyaltyError } from './club.service';

/** Compras que cuentan en la medición (sin cotizaciones, guías ni notas de crédito). */
const PURCHASE_TYPES: DteType[] = ['FACTURA_33', 'FACTURA_EXENTA_34', 'BOLETA_39', 'BOLETA_EXENTA_41'];
/** Correos por llamada: cada lote es una Server Action corta; la pantalla pide el siguiente. */
export const CAMPAIGN_BATCH_SIZE = 25;
/** Una reserva de envío más vieja que esto se considera abandonada (la pestaña se cerró). */
const CLAIM_STALE_MS = 10 * 60_000;

export type SendMarketingEmail = (companyId: string, input: MarketingEmailInput) => Promise<EmailResult>;

export interface CampaignListItem {
  id: string;
  name: string;
  subject: string;
  status: LoyaltyCampaignStatus;
  recipientCount: number;
  sentCount: number;
  createdAt: Date;
  startedAt: Date | null;
}

export async function listCampaigns(companyId: string): Promise<CampaignListItem[]> {
  return prisma.loyaltyCampaign.findMany({
    where: { companyId },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: { id: true, name: true, subject: true, status: true, recipientCount: true, sentCount: true, createdAt: true, startedAt: true },
  });
}

/** El envío exige la cuenta de Brevo propia de la empresa (con remitente verificado). */
export async function hasOwnBrevo(companyId: string): Promise<boolean> {
  return (await getCompanyEmailConfig(companyId, true)) !== null;
}

async function assertProductsOfCompany(companyId: string, productIds: string[]): Promise<void> {
  if (productIds.length === 0) return;
  const found = await prisma.product.count({ where: { companyId, id: { in: productIds } } });
  if (found !== new Set(productIds).size) throw new LoyaltyError('Uno de los productos destacados no existe en tu catálogo');
}

async function assertCategoryOfCompany(companyId: string, segment: CampaignSegment): Promise<void> {
  if (!segment.categoryId) return;
  const found = await prisma.category.count({ where: { companyId, id: segment.categoryId } });
  if (!found) throw new LoyaltyError('La categoría elegida no existe');
}

function draftData(parsed: ReturnType<typeof campaignDraftSchema.parse>) {
  return {
    name: parsed.name,
    subject: parsed.subject,
    intro: parsed.intro,
    productIds: [...new Set(parsed.productIds)],
    validUntil: parsed.validUntil ? endOfSantiagoDay(parsed.validUntil) : null,
    segment: parsed.segment as Prisma.InputJsonValue,
  };
}

export async function createCampaign(companyId: string, userId: string, input: CampaignDraftInput): Promise<{ id: string }> {
  const parsed = campaignDraftSchema.parse(input);
  await assertProductsOfCompany(companyId, parsed.productIds);
  await assertCategoryOfCompany(companyId, parsed.segment);
  return prisma.loyaltyCampaign.create({ data: { companyId, createdByUserId: userId, ...draftData(parsed) }, select: { id: true } });
}

/** Solo un borrador se edita: lo enviado queda como se envió. */
export async function updateCampaign(companyId: string, campaignId: string, input: CampaignDraftInput): Promise<void> {
  const parsed = campaignDraftSchema.parse(input);
  await assertProductsOfCompany(companyId, parsed.productIds);
  await assertCategoryOfCompany(companyId, parsed.segment);
  const result = await prisma.loyaltyCampaign.updateMany({ where: { id: campaignId, companyId, status: 'DRAFT' }, data: draftData(parsed) });
  if (result.count === 0) throw new LoyaltyError('Solo se puede editar una campaña en borrador');
}

export async function deleteCampaign(companyId: string, campaignId: string): Promise<boolean> {
  const result = await prisma.loyaltyCampaign.deleteMany({ where: { id: campaignId, companyId, status: 'DRAFT' } });
  return result.count > 0;
}

function readSegment(value: Prisma.JsonValue): CampaignSegment {
  const parsed = campaignSegmentSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

/**
 * Socios a los que puede ir una campaña: activos, con consentimiento vigente
 * para ofertas y con correo, más los filtros del segmento.
 */
export async function resolveSegmentMemberIds(companyId: string, segment: CampaignSegment, now = new Date()): Promise<string[]> {
  const candidates = await prisma.loyaltyMember.findMany({
    where: {
      companyId,
      status: 'ACTIVE',
      marketingConsent: true,
      ...(segment.minPoints ? { pointsBalance: { gte: segment.minPoints } } : {}),
      contact: { email: { not: null } },
    },
    select: { id: true, contactId: true, contact: { select: { email: true } } },
  });
  let eligible = candidates.filter((candidate) => Boolean(candidate.contact.email?.trim()));
  if (eligible.length === 0) return [];
  const contactIds = eligible.map((candidate) => candidate.contactId);

  if (segment.inactiveDays) {
    const since = new Date(now.getTime() - segment.inactiveDays * 86_400_000);
    const recent = await prisma.salesDocument.groupBy({
      by: ['contactId'],
      where: { companyId, status: 'ISSUED', dteType: { in: PURCHASE_TYPES }, issueDate: { gte: since }, contactId: { in: contactIds } },
    });
    const active = new Set(recent.map((row) => row.contactId));
    eligible = eligible.filter((candidate) => !active.has(candidate.contactId));
  }

  if (segment.categoryId) {
    const since = new Date(now.getTime() - (segment.categoryWithinDays ?? 90) * 86_400_000);
    const buyers = await prisma.salesDocument.findMany({
      where: {
        companyId,
        status: 'ISSUED',
        dteType: { in: PURCHASE_TYPES },
        issueDate: { gte: since },
        contactId: { in: eligible.map((candidate) => candidate.contactId) },
        items: { some: { product: { categoryId: segment.categoryId } } },
      },
      select: { contactId: true },
      distinct: ['contactId'],
    });
    const bought = new Set(buyers.map((row) => row.contactId));
    eligible = eligible.filter((candidate) => bought.has(candidate.contactId));
  }

  return eligible.map((candidate) => candidate.id);
}

export async function estimateAudience(companyId: string, segmentInput: unknown, now = new Date()): Promise<number> {
  const segment = campaignSegmentSchema.parse(segmentInput ?? {});
  return (await resolveSegmentMemberIds(companyId, segment, now)).length;
}

async function emailContext(companyId: string, productIds: string[]) {
  const [company, products] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { businessName: true, rut: true, settings: { select: { countryCode: true, baseCurrency: true } } } }),
    productIds.length
      ? prisma.product.findMany({ where: { companyId, id: { in: productIds }, isActive: true }, select: { id: true, name: true, grossPrice: true, imageUrl: true } })
      : Promise.resolve([]),
  ]);
  if (!company) throw new LoyaltyError('Empresa no encontrada');
  const byId = new Map(products.map((product) => [product.id, product]));
  // En el orden en que se eligieron; un producto desactivado después ya no se ofrece.
  const featured: CampaignEmailProduct[] = productIds.flatMap((id) => {
    const product = byId.get(id);
    return product ? [{ name: product.name, grossPrice: product.grossPrice, imageUrl: product.imageUrl }] : [];
  });
  const isChile = (company.settings?.countryCode ?? 'CL') === 'CL';
  return {
    companyName: company.businessName,
    companyTaxId: isChile ? company.rut : null,
    baseCurrency: company.settings?.baseCurrency ?? 'CLP',
    products: featured,
  };
}

function validUntilLabel(validUntil: Date | null): string | null {
  if (!validUntil) return null;
  const label = validUntil.toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'long', year: 'numeric' });
  return `Oferta válida hasta el ${label}`;
}

export function unsubscribeUrl(token: string): string {
  return `${getAppUrl()}/baja/${token}`;
}

/** Vista previa del correo tal como lo recibiría un socio (con un enlace de baja de muestra). */
export async function previewCampaign(companyId: string, campaignId: string): Promise<{ subject: string; html: string }> {
  const campaign = await prisma.loyaltyCampaign.findFirst({ where: { id: campaignId, companyId } });
  if (!campaign) throw new LoyaltyError('No se encontró la campaña');
  const context = await emailContext(companyId, campaign.productIds);
  const email = buildCampaignEmail({
    ...context,
    subject: campaign.subject,
    intro: campaign.intro,
    validUntilLabel: validUntilLabel(campaign.validUntil),
    firstName: 'María',
    unsubscribeUrl: unsubscribeUrl('vista-previa'),
  });
  return { subject: email.subject, html: email.html };
}

/** Correo de prueba a la persona que arma la campaña (su enlace de baja no da de baja a nadie). */
export async function sendCampaignTest(companyId: string, campaignId: string, to: string, send: SendMarketingEmail = sendCompanyMarketingEmail): Promise<EmailResult> {
  const campaign = await prisma.loyaltyCampaign.findFirst({ where: { id: campaignId, companyId } });
  if (!campaign) throw new LoyaltyError('No se encontró la campaña');
  if (!(await hasOwnBrevo(companyId))) throw new LoyaltyError('Conecta la cuenta de Brevo de la empresa en Configuración → Perfil de Empresa → Integraciones antes de enviar');
  const context = await emailContext(companyId, campaign.productIds);
  const email = buildCampaignEmail({
    ...context,
    subject: `[Prueba] ${campaign.subject}`,
    intro: campaign.intro,
    validUntilLabel: validUntilLabel(campaign.validUntil),
    unsubscribeUrl: unsubscribeUrl('prueba'),
  });
  return send(companyId, { to, subject: email.subject, html: email.html, text: email.text });
}

/**
 * Pasa la campaña de borrador a envío: congela la lista de destinatarios con
 * el segmento de HOY. El envío lo hacen los lotes (`sendCampaignBatch`).
 */
export async function startCampaign(companyId: string, campaignId: string, now = new Date()): Promise<{ recipients: number }> {
  const campaign = await prisma.loyaltyCampaign.findFirst({ where: { id: campaignId, companyId } });
  if (!campaign) throw new LoyaltyError('No se encontró la campaña');
  if (campaign.status !== 'DRAFT') throw new LoyaltyError('La campaña ya se envió');
  if (campaign.validUntil && campaign.validUntil.getTime() < now.getTime()) throw new LoyaltyError('La fecha de término de la oferta ya pasó: cámbiala antes de enviar');
  if (!(await hasOwnBrevo(companyId))) throw new LoyaltyError('Conecta la cuenta de Brevo de la empresa en Configuración → Perfil de Empresa → Integraciones antes de enviar');
  const memberIds = await resolveSegmentMemberIds(companyId, readSegment(campaign.segment), now);
  if (memberIds.length === 0) throw new LoyaltyError('Ningún socio cumple el segmento: revisa los filtros');

  return prisma.$transaction(async (tx) => {
    const moved = await tx.loyaltyCampaign.updateMany({
      where: { id: campaignId, companyId, status: 'DRAFT' },
      data: { status: 'SENDING', startedAt: now, recipientCount: memberIds.length },
    });
    if (moved.count === 0) throw new LoyaltyError('La campaña ya se envió');
    await tx.loyaltyCampaignRecipient.createMany({ data: memberIds.map((memberId) => ({ companyId, campaignId, memberId })), skipDuplicates: true });
    return { recipients: memberIds.length };
  });
}

export interface BatchResult {
  sent: number;
  failed: number;
  skipped: number;
  remaining: number;
  status: LoyaltyCampaignStatus;
}

/**
 * Envía el lote siguiente. Cada destinatario se reserva con `FOR UPDATE SKIP
 * LOCKED` (dos pestañas no mandan el mismo correo) y, justo antes de enviar,
 * se revisa de nuevo su consentimiento: quien se dio de baja entretanto no
 * recibe nada. Cada correo lleva su propio enlace de baja (solo su SHA-256
 * queda en la base) y la cabecera para la baja en un clic.
 */
export async function sendCampaignBatch(
  companyId: string,
  campaignId: string,
  send: SendMarketingEmail = sendCompanyMarketingEmail,
  now = new Date(),
): Promise<BatchResult> {
  const campaign = await prisma.loyaltyCampaign.findFirst({ where: { id: campaignId, companyId } });
  if (!campaign) throw new LoyaltyError('No se encontró la campaña');
  if (campaign.status !== 'SENDING') {
    return { sent: 0, failed: 0, skipped: 0, remaining: 0, status: campaign.status };
  }
  const staleBefore = new Date(now.getTime() - CLAIM_STALE_MS);
  const claimed = await prisma.$queryRaw<{ id: string; memberId: string }[]>`
    UPDATE "LoyaltyCampaignRecipient" SET "claimedAt" = ${now}
    WHERE id IN (
      SELECT id FROM "LoyaltyCampaignRecipient"
      WHERE "companyId" = ${companyId} AND "campaignId" = ${campaignId} AND status = 'PENDING'
        AND ("claimedAt" IS NULL OR "claimedAt" < ${staleBefore})
      ORDER BY id
      LIMIT ${CAMPAIGN_BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "memberId"`;

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  if (claimed.length > 0) {
    const context = await emailContext(companyId, campaign.productIds);
    const members = await prisma.loyaltyMember.findMany({
      where: { companyId, id: { in: claimed.map((row) => row.memberId) } },
      select: { id: true, status: true, marketingConsent: true, contact: { select: { email: true, razonSocial: true } } },
    });
    const byId = new Map(members.map((member) => [member.id, member]));
    for (const recipient of claimed) {
      const member = byId.get(recipient.memberId);
      const email = member?.contact.email?.trim();
      if (!member || member.status !== 'ACTIVE' || !member.marketingConsent || !email) {
        await prisma.loyaltyCampaignRecipient.updateMany({ where: { id: recipient.id, companyId }, data: { status: 'SKIPPED', claimedAt: null } });
        skipped++;
        continue;
      }
      const token = newPortalToken();
      await prisma.loyaltyCampaignRecipient.updateMany({ where: { id: recipient.id, companyId }, data: { tokenHash: hashPortalToken(token) } });
      const link = unsubscribeUrl(token);
      const message = buildCampaignEmail({
        ...context,
        subject: campaign.subject,
        intro: campaign.intro,
        validUntilLabel: validUntilLabel(campaign.validUntil),
        firstName: greetingName(member.contact.razonSocial),
        unsubscribeUrl: link,
      });
      const result = await send(companyId, {
        to: email,
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      if (result.status === 'sent') {
        await prisma.loyaltyCampaignRecipient.updateMany({ where: { id: recipient.id, companyId }, data: { status: 'SENT', sentAt: new Date(), claimedAt: null } });
        sent++;
      } else {
        // El detalle (respuesta de Brevo) va a observabilidad desde el mailer; aquí solo el motivo corto.
        await prisma.loyaltyCampaignRecipient.updateMany({
          where: { id: recipient.id, companyId },
          data: { status: 'FAILED', error: (result.error ?? 'No se pudo enviar').slice(0, 300), claimedAt: null },
        });
        failed++;
      }
    }
  }

  const [counts, remaining] = await Promise.all([
    prisma.loyaltyCampaignRecipient.groupBy({ by: ['status'], where: { companyId, campaignId }, _count: { _all: true } }),
    prisma.loyaltyCampaignRecipient.count({ where: { companyId, campaignId, status: 'PENDING' } }),
  ]);
  const countOf = (status: string) => counts.find((row) => row.status === status)?._count._all ?? 0;
  const done = remaining === 0;
  await prisma.loyaltyCampaign.updateMany({
    where: { id: campaignId, companyId, status: 'SENDING' },
    data: { sentCount: countOf('SENT'), failedCount: countOf('FAILED'), ...(done ? { status: 'SENT', finishedAt: new Date() } : {}) },
  });
  return { sent, failed, skipped, remaining, status: done ? 'SENT' : 'SENDING' };
}

export interface CampaignResults {
  recipients: number;
  sent: number;
  failed: number;
  skipped: number;
  pending: number;
  unsubscribed: number;
  window: { from: Date; to: Date } | null;
  /** Compras de quienes recibieron el correo, dentro de la ventana. */
  buyers: number;
  purchases: number;
  purchaseAmount: number;
  /** Productos destacados comprados por quienes recibieron el correo, dentro de la ventana. */
  featured: { productId: string; name: string; quantity: number; amount: number }[];
}

/**
 * Resultados: entregas, bajas y lo que compraron quienes la recibieron
 * mientras duró la oferta. Es una correlación simple (no prueba que el correo
 * causara la compra) y lo que no se puede medir no se muestra: aperturas y
 * clics quedan en el panel de Brevo.
 */
export async function getCampaignResults(companyId: string, campaignId: string, now = new Date()): Promise<CampaignResults | null> {
  const campaign = await prisma.loyaltyCampaign.findFirst({ where: { id: campaignId, companyId } });
  if (!campaign) return null;
  const [counts, unsubscribed, recipients] = await Promise.all([
    prisma.loyaltyCampaignRecipient.groupBy({ by: ['status'], where: { companyId, campaignId }, _count: { _all: true } }),
    prisma.loyaltyCampaignRecipient.count({ where: { companyId, campaignId, unsubscribedAt: { not: null } } }),
    prisma.loyaltyCampaignRecipient.findMany({ where: { companyId, campaignId, status: 'SENT' }, select: { member: { select: { contactId: true } } } }),
  ]);
  const countOf = (status: string) => counts.find((row) => row.status === status)?._count._all ?? 0;
  const base = {
    recipients: campaign.recipientCount,
    sent: countOf('SENT'),
    failed: countOf('FAILED'),
    skipped: countOf('SKIPPED'),
    pending: countOf('PENDING'),
    unsubscribed,
  };
  if (!campaign.startedAt || recipients.length === 0) {
    return { ...base, window: null, buyers: 0, purchases: 0, purchaseAmount: 0, featured: [] };
  }
  const window = measurementWindow(campaign.startedAt, campaign.validUntil);
  const to = window.to.getTime() < now.getTime() ? window.to : now;
  const contactIds = [...new Set(recipients.map((row) => row.member.contactId))];
  const documentWhere: Prisma.SalesDocumentWhereInput = {
    companyId,
    status: 'ISSUED',
    dteType: { in: PURCHASE_TYPES },
    contactId: { in: contactIds },
    issueDate: { gte: window.from, lte: to },
  };
  const [purchases, featuredRows] = await Promise.all([
    prisma.salesDocument.groupBy({ by: ['contactId'], where: documentWhere, _sum: { totalAmount: true }, _count: { _all: true } }),
    campaign.productIds.length
      ? prisma.salesDocumentItem.groupBy({
          by: ['productId'],
          where: { companyId, productId: { in: campaign.productIds }, document: documentWhere },
          _sum: { quantity: true, total: true },
        })
      : Promise.resolve([]),
  ]);
  const products = campaign.productIds.length
    ? await prisma.product.findMany({ where: { companyId, id: { in: campaign.productIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(products.map((product) => [product.id, product.name]));
  return {
    ...base,
    window: { from: window.from, to: window.to },
    buyers: purchases.length,
    purchases: purchases.reduce((sum, row) => sum + row._count._all, 0),
    purchaseAmount: purchases.reduce((sum, row) => sum + (row._sum.totalAmount ?? 0), 0),
    featured: campaign.productIds.map((productId) => {
      const row = featuredRows.find((candidate) => candidate.productId === productId);
      return { productId, name: names.get(productId) ?? 'Producto', quantity: row?._sum.quantity ?? 0, amount: row?._sum.total ?? 0 };
    }),
  };
}

export interface CampaignDetail {
  id: string;
  name: string;
  subject: string;
  intro: string;
  productIds: string[];
  validUntil: Date | null;
  segment: CampaignSegment;
  segmentLabel: string;
  status: LoyaltyCampaignStatus;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

export async function getCampaign(companyId: string, campaignId: string): Promise<CampaignDetail | null> {
  const campaign = await prisma.loyaltyCampaign.findFirst({ where: { id: campaignId, companyId } });
  if (!campaign) return null;
  const segment = readSegment(campaign.segment);
  const category = segment.categoryId ? await prisma.category.findFirst({ where: { id: segment.categoryId, companyId }, select: { name: true } }) : null;
  return {
    id: campaign.id,
    name: campaign.name,
    subject: campaign.subject,
    intro: campaign.intro,
    productIds: campaign.productIds,
    validUntil: campaign.validUntil,
    segment,
    segmentLabel: describeSegment(segment, category?.name),
    status: campaign.status,
    recipientCount: campaign.recipientCount,
    sentCount: campaign.sentCount,
    failedCount: campaign.failedCount,
    createdAt: campaign.createdAt,
    startedAt: campaign.startedAt,
    finishedAt: campaign.finishedAt,
  };
}

/* ----------------------------- Baja pública ----------------------------- */

export interface UnsubscribeView {
  companyName: string;
  alreadyUnsubscribed: boolean;
}

async function recipientByToken(token: string) {
  if (!isPortalTokenShape(token)) return null;
  return prisma.loyaltyCampaignRecipient.findUnique({
    where: { tokenHash: hashPortalToken(token) },
    select: { id: true, companyId: true, memberId: true, company: { select: { businessName: true } }, member: { select: { marketingConsent: true } } },
  });
}

/** Lo que ve quien abre el enlace de baja. La empresa sale del token, nunca del navegador. */
export async function getUnsubscribeView(token: string): Promise<UnsubscribeView | null> {
  const recipient = await recipientByToken(token);
  if (!recipient) return null;
  return { companyName: recipient.company.businessName, alreadyUnsubscribed: !recipient.member.marketingConsent };
}

/**
 * Baja por el enlace del correo (o la baja en un clic del cliente de correo):
 * retira el consentimiento al instante y para todas las campañas siguientes.
 * Repetirla no cambia nada.
 */
export async function unsubscribeByToken(token: string, now = new Date()): Promise<UnsubscribeView | null> {
  const recipient = await recipientByToken(token);
  if (!recipient) return null;
  await prisma.$transaction([
    prisma.loyaltyMember.updateMany({
      where: { id: recipient.memberId, companyId: recipient.companyId, marketingConsent: true },
      data: { marketingConsent: false, marketingRevokedAt: now, marketingRevokedVia: 'CORREO' },
    }),
    prisma.loyaltyCampaignRecipient.updateMany({
      where: { id: recipient.id, companyId: recipient.companyId, unsubscribedAt: null },
      data: { unsubscribedAt: now },
    }),
  ]);
  return { companyName: recipient.company.businessName, alreadyUnsubscribed: true };
}
