import 'server-only';

import type { LoyaltyMemberStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { cleanRut, formatRut, validateRut } from '@/lib/chile/rut';
import {
  loyaltyAdjustSchema,
  loyaltyEnrollSchema,
  loyaltySettingsSchema,
  pointsForPurchase,
  type LoyaltyEnrollInput,
  type LoyaltySettingsInput,
} from '@/lib/loyalty/club';

type TxClient = Prisma.TransactionClient;

/** Consumidor final (boletas sin RUT): nunca es socio. */
const GENERIC_CUSTOMER_RUT = '66.666.666-6';

/** Errores del club que se muestran tal cual a la persona. */
export class LoyaltyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoyaltyError';
  }
}

export interface LoyaltySettingsView {
  enabled: boolean;
  spendPerPoint: number | null;
  consentText: string | null;
  consentVersion: number;
}

export async function getLoyaltySettings(companyId: string, client: TxClient | typeof prisma = prisma): Promise<LoyaltySettingsView> {
  const row = await client.loyaltySettings.findUnique({ where: { companyId } });
  return {
    enabled: row?.enabled ?? false,
    spendPerPoint: row?.spendPerPoint ?? null,
    consentText: row?.consentText ?? null,
    consentVersion: row?.consentVersion ?? 0,
  };
}

/** Guarda las reglas. Cambiar el texto del consentimiento sube su versión: lo aceptado antes queda con la suya. */
export async function saveLoyaltySettings(companyId: string, input: LoyaltySettingsInput): Promise<LoyaltySettingsView> {
  const parsed = loyaltySettingsSchema.parse(input);
  const consentText = parsed.consentText?.trim() || null;
  return prisma.$transaction(async (tx) => {
    const current = await tx.loyaltySettings.findUnique({ where: { companyId } });
    const textChanged = (current?.consentText ?? null) !== consentText;
    const version = textChanged && consentText ? (current?.consentVersion ?? 0) + 1 : (current?.consentVersion ?? 0);
    const saved = await tx.loyaltySettings.upsert({
      where: { companyId },
      update: { enabled: parsed.enabled, spendPerPoint: parsed.spendPerPoint, consentText, consentVersion: version },
      create: { companyId, enabled: parsed.enabled, spendPerPoint: parsed.spendPerPoint, consentText, consentVersion: version },
    });
    return { enabled: saved.enabled, spendPerPoint: saved.spendPerPoint, consentText: saved.consentText, consentVersion: saved.consentVersion };
  });
}

/** ¿El club suma puntos hoy? Interruptor propio y el del padre (Fidelización), más reglas activas. */
async function activeRules(tx: TxClient | typeof prisma, companyId: string): Promise<{ spendPerPoint: number; consentText: string | null; consentVersion: number } | null> {
  const [features, settings] = await Promise.all([
    tx.companyFeatures.findUnique({ where: { companyId }, select: { hasCustomerCare: true, hasLoyaltyClub: true } }),
    tx.loyaltySettings.findUnique({ where: { companyId } }),
  ]);
  if (!features?.hasCustomerCare || !features.hasLoyaltyClub) return null;
  if (!settings?.enabled || !settings.spendPerPoint || settings.spendPerPoint <= 0) return null;
  return { spendPerPoint: settings.spendPerPoint, consentText: settings.consentText, consentVersion: settings.consentVersion };
}

export interface MemberRow {
  id: string;
  contactId: string;
  rut: string;
  name: string;
  email: string | null;
  status: LoyaltyMemberStatus;
  pointsBalance: number;
  marketingConsent: boolean;
  joinedAt: Date;
  joinedChannel: string;
}

const MEMBER_SELECT = {
  id: true,
  contactId: true,
  status: true,
  pointsBalance: true,
  marketingConsent: true,
  joinedAt: true,
  joinedChannel: true,
  contact: { select: { rut: true, razonSocial: true, email: true } },
} satisfies Prisma.LoyaltyMemberSelect;

type MemberWithContact = Prisma.LoyaltyMemberGetPayload<{ select: typeof MEMBER_SELECT }>;

function toRow(member: MemberWithContact): MemberRow {
  return {
    id: member.id,
    contactId: member.contactId,
    rut: member.contact.rut,
    name: member.contact.razonSocial,
    email: member.contact.email,
    status: member.status,
    pointsBalance: member.pointsBalance,
    marketingConsent: member.marketingConsent,
    joinedAt: member.joinedAt,
    joinedChannel: member.joinedChannel,
  };
}

export interface MemberListResult {
  members: MemberRow[];
  total: number;
  active: number;
  withConsent: number;
}

export async function listMembers(companyId: string, search?: string): Promise<MemberListResult> {
  const term = search?.trim();
  const rutTerm = term ? cleanRut(term) : '';
  const where: Prisma.LoyaltyMemberWhereInput = {
    companyId,
    ...(term
      ? {
          contact: {
            OR: [
              { razonSocial: { contains: term, mode: 'insensitive' } },
              ...(rutTerm.length >= 3 ? [{ rutClean: { startsWith: rutTerm } }] : []),
              { email: { contains: term, mode: 'insensitive' } },
            ],
          },
        }
      : {}),
  };
  const [members, total, active, withConsent] = await Promise.all([
    prisma.loyaltyMember.findMany({ where, select: MEMBER_SELECT, orderBy: { joinedAt: 'desc' }, take: 200 }),
    prisma.loyaltyMember.count({ where: { companyId } }),
    prisma.loyaltyMember.count({ where: { companyId, status: 'ACTIVE' } }),
    prisma.loyaltyMember.count({ where: { companyId, status: 'ACTIVE', marketingConsent: true } }),
  ]);
  return { members: members.map(toRow), total, active, withConsent };
}

export interface MemberEntryView {
  id: string;
  kind: string;
  points: number;
  reason: string | null;
  folio: number | null;
  createdAt: Date;
}

export interface MemberDetail extends MemberRow {
  marketingConsentAt: Date | null;
  marketingConsentVersion: number | null;
  marketingConsentText: string | null;
  marketingRevokedAt: Date | null;
  marketingRevokedVia: string | null;
  leftAt: Date | null;
  entries: MemberEntryView[];
}

export async function getMemberDetail(companyId: string, memberId: string): Promise<MemberDetail | null> {
  const member = await prisma.loyaltyMember.findFirst({
    where: { id: memberId, companyId },
    select: {
      ...MEMBER_SELECT,
      marketingConsentAt: true,
      marketingConsentVersion: true,
      marketingConsentText: true,
      marketingRevokedAt: true,
      marketingRevokedVia: true,
      leftAt: true,
    },
  });
  if (!member) return null;
  const entries = await prisma.loyaltyEntry.findMany({ where: { companyId, memberId }, orderBy: { createdAt: 'desc' }, take: 100 });
  const documentIds = [...new Set(entries.flatMap((entry) => (entry.salesDocumentId ? [entry.salesDocumentId] : [])))];
  const documents = documentIds.length
    ? await prisma.salesDocument.findMany({ where: { companyId, id: { in: documentIds } }, select: { id: true, folio: true } })
    : [];
  const folios = new Map(documents.map((document) => [document.id, document.folio]));
  return {
    ...toRow(member),
    marketingConsentAt: member.marketingConsentAt,
    marketingConsentVersion: member.marketingConsentVersion,
    marketingConsentText: member.marketingConsentText,
    marketingRevokedAt: member.marketingRevokedAt,
    marketingRevokedVia: member.marketingRevokedVia,
    leftAt: member.leftAt,
    entries: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      points: entry.points,
      reason: entry.reason,
      folio: entry.salesDocumentId ? (folios.get(entry.salesDocumentId) ?? null) : null,
      createdAt: entry.createdAt,
    })),
  };
}

/** Lo que la caja necesita del cliente: si es socio, su saldo y si recibe ofertas. */
export interface PosClubInfo {
  memberId: string | null;
  points: number;
  marketingConsent: boolean;
  /** El club está activo y este cliente aún no es socio (o se retiró): se le puede ofrecer. */
  canEnroll: boolean;
  /** Cuántos pesos de compra dan un punto, para explicarlo en caja. */
  spendPerPoint: number;
  /** Texto que el cajero lee antes de marcar «acepta ofertas»; `null` = no se puede pedir. */
  consentText: string | null;
}

export async function findPosClubInfo(companyId: string, rawRut: string): Promise<PosClubInfo | null> {
  const trimmed = rawRut.trim();
  if (!validateRut(trimmed)) return null;
  const rutClean = cleanRut(trimmed);
  if (rutClean === cleanRut(GENERIC_CUSTOMER_RUT)) return null;
  const rules = await activeRules(prisma, companyId);
  if (!rules) return null;
  const member = await prisma.loyaltyMember.findFirst({
    where: { companyId, contact: { rutClean } },
    select: { id: true, status: true, pointsBalance: true, marketingConsent: true },
  });
  const base = { spendPerPoint: rules.spendPerPoint, consentText: rules.consentVersion > 0 ? rules.consentText : null };
  if (!member || member.status !== 'ACTIVE') return { ...base, memberId: null, points: 0, marketingConsent: false, canEnroll: true };
  return { ...base, memberId: member.id, points: member.pointsBalance, marketingConsent: member.marketingConsent, canEnroll: false };
}

/**
 * Inscribe a un cliente por su RUT (en caja o en el panel). Crea la ficha del
 * cliente si no existe, como hace la caja. Aceptar ofertas por correo es
 * aparte y opcional: se guarda con la fecha, la versión y el texto aceptado.
 */
export async function enrollMember(
  companyId: string,
  userId: string,
  input: LoyaltyEnrollInput,
  channel: 'CAJA' | 'PANEL',
  now = new Date(),
): Promise<MemberRow> {
  const parsed = loyaltyEnrollSchema.parse(input);
  if (!validateRut(parsed.rut)) throw new LoyaltyError('El RUT no es válido');
  const rutClean = cleanRut(parsed.rut);
  if (rutClean === cleanRut(GENERIC_CUSTOMER_RUT)) throw new LoyaltyError('El RUT de consumidor final no se puede inscribir');
  const email = parsed.email || null;
  const name = parsed.name?.trim() || null;

  return prisma.$transaction(async (tx) => {
    const rules = await activeRules(tx, companyId);
    if (!rules) throw new LoyaltyError('El club de clientes no está activo: configúralo en Fidelización → Club de clientes');
    if (parsed.marketingConsent && (!rules.consentText || rules.consentVersion < 1)) {
      throw new LoyaltyError('Falta el texto del consentimiento para ofertas en la configuración del club');
    }

    const contact = await tx.contact.upsert({
      where: { companyId_rutClean: { companyId, rutClean } },
      update: {},
      create: { companyId, rut: formatRut(rutClean), rutClean, razonSocial: name ?? `Cliente ${formatRut(rutClean)}`, isCustomer: true, isSupplier: false },
      select: { id: true, razonSocial: true, email: true },
    });
    // Datos que el mismo cliente entrega al inscribirse: nombre si la ficha era solo el RUT, y su correo.
    const contactUpdate: Prisma.ContactUpdateManyMutationInput = {};
    if (name && contact.razonSocial === `Cliente ${formatRut(rutClean)}`) contactUpdate.razonSocial = name;
    if (email && contact.email !== email) contactUpdate.email = email;
    if (Object.keys(contactUpdate).length > 0) await tx.contact.updateMany({ where: { id: contact.id, companyId }, data: contactUpdate });

    const consent: Prisma.LoyaltyMemberUncheckedUpdateInput = parsed.marketingConsent
      ? { marketingConsent: true, marketingConsentAt: now, marketingConsentVersion: rules.consentVersion, marketingConsentText: rules.consentText, marketingRevokedAt: null, marketingRevokedVia: null }
      : {};

    const existing = await tx.loyaltyMember.findFirst({ where: { companyId, contactId: contact.id }, select: { id: true, status: true } });
    if (existing?.status === 'ACTIVE') throw new LoyaltyError('Este cliente ya es socio del club');
    const member = existing
      ? await tx.loyaltyMember.update({
          where: { id: existing.id, companyId },
          data: { status: 'ACTIVE', leftAt: null, joinedAt: now, joinedChannel: channel, joinedByUserId: userId, ...consent },
          select: MEMBER_SELECT,
        })
      : await tx.loyaltyMember.create({
          data: {
            companyId,
            contactId: contact.id,
            joinedChannel: channel,
            joinedByUserId: userId,
            joinedAt: now,
            ...(parsed.marketingConsent
              ? { marketingConsent: true, marketingConsentAt: now, marketingConsentVersion: rules.consentVersion, marketingConsentText: rules.consentText }
              : {}),
          },
          select: MEMBER_SELECT,
        });
    return toRow(member);
  });
}

/** Da o retira el consentimiento para ofertas (a pedido del cliente). */
export async function setMarketingConsent(
  companyId: string,
  memberId: string,
  consent: boolean,
  via: 'CAJA' | 'PANEL',
  email?: string | null,
  now = new Date(),
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const member = await tx.loyaltyMember.findFirst({ where: { id: memberId, companyId }, select: { id: true, status: true, contactId: true, marketingConsent: true } });
    if (!member) throw new LoyaltyError('No se encontró al socio');
    if (!consent) {
      await tx.loyaltyMember.updateMany({
        where: { id: memberId, companyId },
        data: { marketingConsent: false, marketingRevokedAt: now, marketingRevokedVia: via },
      });
      return;
    }
    if (member.status !== 'ACTIVE') throw new LoyaltyError('El cliente no es socio activo del club');
    const settings = await tx.loyaltySettings.findUnique({ where: { companyId } });
    if (!settings?.consentText || settings.consentVersion < 1) throw new LoyaltyError('Falta el texto del consentimiento para ofertas en la configuración del club');
    const contact = await tx.contact.findFirst({ where: { id: member.contactId, companyId }, select: { email: true } });
    const nextEmail = email?.trim().toLowerCase() || contact?.email || null;
    if (!nextEmail) throw new LoyaltyError('Para recibir ofertas el cliente debe dar un correo');
    if (nextEmail !== contact?.email) await tx.contact.updateMany({ where: { id: member.contactId, companyId }, data: { email: nextEmail } });
    await tx.loyaltyMember.updateMany({
      where: { id: memberId, companyId },
      data: {
        marketingConsent: true,
        marketingConsentAt: now,
        marketingConsentVersion: settings.consentVersion,
        marketingConsentText: settings.consentText,
        marketingRevokedAt: null,
        marketingRevokedVia: null,
      },
    });
  });
}

/** Retira al socio del club: deja de sumar puntos y de recibir ofertas. El historial queda. */
export async function leaveClub(companyId: string, memberId: string, now = new Date()): Promise<boolean> {
  const result = await prisma.loyaltyMember.updateMany({
    where: { id: memberId, companyId, status: 'ACTIVE' },
    data: { status: 'LEFT', leftAt: now, marketingConsent: false, marketingRevokedAt: now, marketingRevokedVia: 'PANEL' },
  });
  return result.count > 0;
}

/** Ajuste manual con motivo. El saldo no puede quedar negativo. */
export async function adjustPoints(companyId: string, userId: string, input: { memberId: string; points: number; reason: string }): Promise<number> {
  const parsed = loyaltyAdjustSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "LoyaltyMember" WHERE id = ${parsed.memberId} AND "companyId" = ${companyId} FOR UPDATE`;
    const member = await tx.loyaltyMember.findFirst({ where: { id: parsed.memberId, companyId }, select: { id: true, pointsBalance: true } });
    if (!member) throw new LoyaltyError('No se encontró al socio');
    const balance = member.pointsBalance + parsed.points;
    if (balance < 0) throw new LoyaltyError(`El socio tiene ${member.pointsBalance.toLocaleString('es-CL')} puntos: no se le pueden restar ${Math.abs(parsed.points).toLocaleString('es-CL')}`);
    await tx.loyaltyEntry.create({ data: { companyId, memberId: member.id, kind: 'ADJUST', points: parsed.points, reason: parsed.reason, userId } });
    await tx.loyaltyMember.updateMany({ where: { id: member.id, companyId }, data: { pointsBalance: balance } });
    return balance;
  });
}

export interface SalePoints {
  points: number;
  balance: number;
}

/**
 * Puntos de una compra en caja, dentro de la MISMA transacción de la venta:
 * si la venta no se guarda, los puntos tampoco. Solo socios activos y con el
 * club encendido; la tasa queda guardada en el movimiento (foto).
 */
export async function awardSalePointsTx(
  tx: TxClient,
  companyId: string,
  sale: { contactId: string; documentId: string; totalAmount: number; userId: string },
): Promise<SalePoints | null> {
  const member = await tx.loyaltyMember.findFirst({ where: { companyId, contactId: sale.contactId, status: 'ACTIVE' }, select: { id: true } });
  if (!member) return null;
  const rules = await activeRules(tx, companyId);
  if (!rules) return null;
  const points = pointsForPurchase(sale.totalAmount, rules.spendPerPoint);
  if (points <= 0) return null;
  await tx.loyaltyEntry.create({
    data: {
      companyId,
      memberId: member.id,
      kind: 'EARN',
      points,
      salesDocumentId: sale.documentId,
      basisAmount: sale.totalAmount,
      spendPerPoint: rules.spendPerPoint,
      userId: sale.userId,
    },
  });
  const updated = await tx.loyaltyMember.update({ where: { id: member.id, companyId }, data: { pointsBalance: { increment: points } }, select: { pointsBalance: true } });
  return { points, balance: updated.pointsBalance };
}

/**
 * Al anular una venta se restan los puntos que dio (una sola vez por
 * documento), aunque el club esté apagado: los puntos de una compra anulada
 * no deben quedar. Corre dentro de la transacción de la anulación.
 */
export async function reverseSalePointsTx(tx: TxClient, companyId: string, documentId: string, userId?: string | null): Promise<number> {
  const earned = await tx.loyaltyEntry.findMany({ where: { companyId, salesDocumentId: documentId, kind: 'EARN' }, select: { memberId: true, points: true } });
  let reversed = 0;
  for (const entry of earned) {
    const already = await tx.loyaltyEntry.findFirst({ where: { companyId, memberId: entry.memberId, salesDocumentId: documentId, kind: 'REVERSE' }, select: { id: true } });
    if (already) continue;
    await tx.loyaltyEntry.create({
      data: { companyId, memberId: entry.memberId, kind: 'REVERSE', points: -entry.points, salesDocumentId: documentId, reason: 'Venta anulada', userId: userId ?? null },
    });
    await tx.loyaltyMember.updateMany({ where: { id: entry.memberId, companyId }, data: { pointsBalance: { decrement: entry.points } } });
    reversed += entry.points;
  }
  return reversed;
}
