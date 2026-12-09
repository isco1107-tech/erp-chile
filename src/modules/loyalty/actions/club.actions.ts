'use server';

import { revalidatePath } from 'next/cache';
import { assertModuleEnabled, authErrorMessage, can, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { prisma } from '@/lib/prisma';
import { campaignDraftSchema, loyaltyAdjustSchema, loyaltyEnrollSchema, loyaltySettingsSchema } from '@/lib/loyalty/club';
import * as club from '../services/club.service';
import * as campaigns from '../services/campaign.service';
import type { MemberDetail, MemberListResult, MemberRow, LoyaltySettingsView } from '../services/club.service';
import type { BatchResult, CampaignDetail, CampaignListItem, CampaignResults } from '../services/campaign.service';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

const PATH = '/dashboard/customer-care/club';

function fail(error: unknown, companyId: string | undefined, reason: string, fallback = 'No se pudo completar la operación. Intenta de nuevo'): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  if (error instanceof club.LoyaltyError) return { success: false, error: error.message };
  captureException(error, { module: 'club_clientes', companyId, extra: { reason } });
  return { success: false, error: fallback };
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100;
}

/** Permiso del padre (Fidelización) y luego el interruptor propio del club. */
async function guard(permission: 'customercare:read' | 'customercare:write') {
  const session = await requireAuthWithPermission(permission);
  assertModuleEnabled(session, 'hasLoyaltyClub');
  return session;
}

export interface ClubOverview {
  settings: LoyaltySettingsView;
  members: MemberListResult;
  campaigns: CampaignListItem[];
  ownBrevo: boolean;
  canWrite: boolean;
  categories: { id: string; name: string }[];
}

export async function getClubOverviewAction(search?: unknown): Promise<ActionResult<ClubOverview>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:read');
    companyId = session.companyId;
    const term = typeof search === 'string' ? search.slice(0, 80) : undefined;
    const [settings, members, list, ownBrevo, categories] = await Promise.all([
      club.getLoyaltySettings(session.companyId),
      club.listMembers(session.companyId, term),
      campaigns.listCampaigns(session.companyId),
      campaigns.hasOwnBrevo(session.companyId),
      prisma.category.findMany({ where: { companyId: session.companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 300 }),
    ]);
    return { success: true, data: { settings, members, campaigns: list, ownBrevo, canWrite: can(session, 'customercare:write'), categories } };
  } catch (error) {
    return fail(error, companyId, 'overview', 'No se pudo cargar el club de clientes');
  }
}

export async function saveClubSettingsAction(input: unknown): Promise<ActionResult<LoyaltySettingsView>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    const parsed = loyaltySettingsSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const saved = await club.saveLoyaltySettings(session.companyId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'LoyaltySettings',
      entityId: session.companyId,
      metadata: { activo: saved.enabled, montoPorPunto: saved.spendPerPoint, versionConsentimiento: saved.consentVersion },
    });
    revalidatePath(PATH);
    return { success: true, data: saved, message: 'Reglas del club guardadas' };
  } catch (error) {
    return fail(error, companyId, 'settings');
  }
}

export async function enrollMemberAction(input: unknown): Promise<ActionResult<MemberRow>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    const parsed = loyaltyEnrollSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const member = await club.enrollMember(session.companyId, session.id, parsed.data, 'PANEL');
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'LoyaltyMember',
      entityId: member.id,
      metadata: { canal: 'PANEL', aceptaOfertas: parsed.data.marketingConsent },
    });
    revalidatePath(PATH);
    return { success: true, data: member, message: 'Cliente inscrito en el club' };
  } catch (error) {
    return fail(error, companyId, 'enroll');
  }
}

export async function getMemberAction(memberId: unknown): Promise<ActionResult<MemberDetail>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:read');
    companyId = session.companyId;
    if (!validId(memberId)) return { success: false, error: 'Socio inválido' };
    const member = await club.getMemberDetail(session.companyId, memberId);
    if (!member) return { success: false, error: 'No se encontró al socio' };
    return { success: true, data: member };
  } catch (error) {
    return fail(error, companyId, 'member');
  }
}

export async function adjustPointsAction(input: unknown): Promise<ActionResult<{ balance: number }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    const parsed = loyaltyAdjustSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const balance = await club.adjustPoints(session.companyId, session.id, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'LoyaltyMember',
      entityId: parsed.data.memberId,
      metadata: { ajustePuntos: parsed.data.points, motivo: parsed.data.reason },
    });
    revalidatePath(PATH);
    return { success: true, data: { balance }, message: 'Puntos ajustados' };
  } catch (error) {
    return fail(error, companyId, 'adjust');
  }
}

export async function setMemberConsentAction(memberId: unknown, consent: unknown, email?: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    if (!validId(memberId) || typeof consent !== 'boolean') return { success: false, error: 'Datos inválidos' };
    const nextEmail = typeof email === 'string' && email.trim() ? email.trim().slice(0, 254) : null;
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) return { success: false, error: 'Correo inválido' };
    await club.setMarketingConsent(session.companyId, memberId, consent, 'PANEL', nextEmail);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'LoyaltyMember',
      entityId: memberId,
      metadata: { aceptaOfertas: consent, canal: 'PANEL' },
    });
    revalidatePath(PATH);
    return { success: true, data: null, message: consent ? 'Consentimiento registrado' : 'Ya no recibirá ofertas' };
  } catch (error) {
    return fail(error, companyId, 'consent');
  }
}

export async function leaveClubAction(memberId: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    if (!validId(memberId)) return { success: false, error: 'Socio inválido' };
    if (!(await club.leaveClub(session.companyId, memberId))) return { success: false, error: 'El cliente ya no era socio' };
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'LoyaltyMember',
      entityId: memberId,
      metadata: { retirado: true },
    });
    revalidatePath(PATH);
    return { success: true, data: null, message: 'Cliente retirado del club' };
  } catch (error) {
    return fail(error, companyId, 'leave');
  }
}

/* ------------------------------- Campañas ------------------------------- */

export async function getCampaignAction(campaignId: unknown): Promise<ActionResult<{ campaign: CampaignDetail; results: CampaignResults | null }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:read');
    companyId = session.companyId;
    if (!validId(campaignId)) return { success: false, error: 'Campaña inválida' };
    const campaign = await campaigns.getCampaign(session.companyId, campaignId);
    if (!campaign) return { success: false, error: 'No se encontró la campaña' };
    const results = campaign.status === 'DRAFT' ? null : await campaigns.getCampaignResults(session.companyId, campaignId);
    return { success: true, data: { campaign, results } };
  } catch (error) {
    return fail(error, companyId, 'campaign');
  }
}

export async function saveCampaignAction(campaignId: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    const parsed = campaignDraftSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    let id: string;
    if (validId(campaignId)) {
      await campaigns.updateCampaign(session.companyId, campaignId, parsed.data);
      id = campaignId;
    } else {
      id = (await campaigns.createCampaign(session.companyId, session.id, parsed.data)).id;
      await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'LoyaltyCampaign', entityId: id });
    }
    revalidatePath(PATH);
    return { success: true, data: { id }, message: 'Campaña guardada' };
  } catch (error) {
    return fail(error, companyId, 'save-campaign');
  }
}

export async function deleteCampaignAction(campaignId: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    if (!validId(campaignId)) return { success: false, error: 'Campaña inválida' };
    if (!(await campaigns.deleteCampaign(session.companyId, campaignId))) return { success: false, error: 'Solo se puede borrar una campaña en borrador' };
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'DELETE', entity: 'LoyaltyCampaign', entityId: campaignId });
    revalidatePath(PATH);
    return { success: true, data: null, message: 'Borrador eliminado' };
  } catch (error) {
    return fail(error, companyId, 'delete-campaign');
  }
}

export async function estimateAudienceAction(segment: unknown): Promise<ActionResult<number>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:read');
    companyId = session.companyId;
    return { success: true, data: await campaigns.estimateAudience(session.companyId, segment) };
  } catch (error) {
    return fail(error, companyId, 'audience', 'No se pudo contar a los destinatarios');
  }
}

export async function previewCampaignAction(campaignId: unknown): Promise<ActionResult<{ subject: string; html: string }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:read');
    companyId = session.companyId;
    if (!validId(campaignId)) return { success: false, error: 'Campaña inválida' };
    return { success: true, data: await campaigns.previewCampaign(session.companyId, campaignId) };
  } catch (error) {
    return fail(error, companyId, 'preview');
  }
}

/** Prueba a la persona que la arma (a su propio correo de la cuenta). */
export async function sendCampaignTestAction(campaignId: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    if (!validId(campaignId)) return { success: false, error: 'Campaña inválida' };
    const result = await campaigns.sendCampaignTest(session.companyId, campaignId, session.email);
    if (result.status !== 'sent') return { success: false, error: 'Brevo no aceptó el correo de prueba. Revisa la cuenta y el remitente en Configuración → Perfil de Empresa → Integraciones' };
    return { success: true, data: null, message: `Prueba enviada a ${session.email}` };
  } catch (error) {
    return fail(error, companyId, 'test');
  }
}

export async function startCampaignAction(campaignId: unknown): Promise<ActionResult<{ recipients: number }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    if (!validId(campaignId)) return { success: false, error: 'Campaña inválida' };
    const started = await campaigns.startCampaign(session.companyId, campaignId);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'LoyaltyCampaign',
      entityId: campaignId,
      metadata: { enviada: true, destinatarios: started.recipients },
    });
    revalidatePath(PATH);
    return { success: true, data: started, message: `Enviando a ${started.recipients} socios` };
  } catch (error) {
    return fail(error, companyId, 'start');
  }
}

/** Un lote de correos. La pantalla lo pide en bucle mientras queden pendientes. */
export async function sendCampaignBatchAction(campaignId: unknown): Promise<ActionResult<BatchResult>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:write');
    companyId = session.companyId;
    if (!validId(campaignId)) return { success: false, error: 'Campaña inválida' };
    const result = await campaigns.sendCampaignBatch(session.companyId, campaignId);
    if (result.status === 'SENT') revalidatePath(PATH);
    return { success: true, data: result };
  } catch (error) {
    return fail(error, companyId, 'batch', 'Se interrumpió el envío. Presiona «Continuar envío» para seguir con los correos pendientes');
  }
}

/** Productos del catálogo para destacar en una campaña (precio de lista con IVA). */
export async function searchCampaignProductsAction(
  query: unknown,
  ids?: unknown,
): Promise<ActionResult<{ id: string; name: string; sku: string; grossPrice: number }[]>> {
  let companyId: string | undefined;
  try {
    const session = await guard('customercare:read');
    companyId = session.companyId;
    const term = typeof query === 'string' ? query.trim().slice(0, 80) : '';
    const wanted = Array.isArray(ids) ? ids.filter(validId).slice(0, 20) : [];
    if (!term && wanted.length === 0) return { success: true, data: [] };
    const products = await prisma.product.findMany({
      where: {
        companyId: session.companyId,
        isActive: true,
        ...(wanted.length > 0
          ? { id: { in: wanted } }
          : { OR: [{ name: { contains: term, mode: 'insensitive' } }, { sku: { contains: term, mode: 'insensitive' } }] }),
      },
      select: { id: true, name: true, sku: true, grossPrice: true },
      orderBy: { name: 'asc' },
      take: 20,
    });
    return { success: true, data: products.map((product) => ({ ...product, grossPrice: Number(product.grossPrice) })) };
  } catch (error) {
    return fail(error, companyId, 'products', 'No se pudo buscar en el catálogo');
  }
}
