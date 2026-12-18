import { getCompanyMoneyFormatter } from '@/modules/currency/company-money';
import { getCompanyBaseCurrency } from '@/modules/currency/company-money';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { constraintInvolves } from '@/lib/prisma-errors';
import { sendEmail } from '@/lib/email/mailer';
import { buildBillingEmail } from '@/lib/email/templates';
import {
  DEFAULT_REMINDER_SETTINGS,
  applyPayment,
  chargeState,
  dueDateToIso,
  isoToDueDate,
  monthlyDueDates,
  splitInstallments,
  subscriptionDueDates,
  todayIso,
  addMonthsKeepingDay,
  type ChargeState,
  type ReminderSettings,
} from '@/lib/member-billing/calc';
import { ADVANCE_MAX_MONTHS, advanceDues, planBulkPayment, subscriptionDueKey, type AdvanceDue } from '@/lib/member-billing/bulk-payment';
import type { BulkPaymentData, ChargesInput, GroupData, PaymentData, PersonData, SettingsInput, SubscriptionInput } from '../schema';

/** Error con mensaje ya listo para mostrarle a la persona. */
export class BillingError extends Error {}

/** Cuántos días hacia adelante se materializan las mensualidades (para poder avisar antes del vencimiento). */
export const SUBSCRIPTION_HORIZON_DAYS = 35;

export interface PersonRow {
  id: string;
  name: string;
  rut: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  groupId: string | null;
  groupName: string | null;
  pending: number;
  overdue: number;
  nextDueIso: string | null;
  activeSubscriptions: number;
}

export interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  activePeople: number;
  totalPeople: number;
}

export interface BillingOverview {
  pending: number;
  overdue: number;
  overduePeople: number;
  dueNext7Days: number;
  collectedThisMonth: number;
}

export interface ChargeRow {
  id: string;
  concept: string;
  installmentLabel: string | null;
  dueIso: string;
  amount: number;
  paidAmount: number;
  pending: number;
  state: ChargeState;
  fromSubscription: boolean;
  /** Mensualidad de la que salió el cobro (la vista previa del adelanto la necesita). */
  subscriptionId: string | null;
}

export interface PersonDetail {
  person: { id: string; name: string; rut: string | null; email: string | null; phone: string | null; notes: string | null; isActive: boolean; remindersEnabled: boolean; groupId: string | null; groupName: string | null };
  subscriptions: Array<{ id: string; concept: string; amount: number; dayOfMonth: number; startsOnIso: string; endsOnIso: string | null; isActive: boolean }>;
  charges: ChargeRow[];
  payments: Array<{ id: string; chargeConcept: string; amount: number; method: string; paidOnIso: string; note: string | null; receiptNo: number | null; operationRef: string | null; bankAccountName: string | null }>;
  totals: { pending: number; overdue: number; paid: number };
}

const installmentLabel = (no: number | null, count: number | null) => (no && count ? `Cuota ${no} de ${count}` : null);

// ─── Configuración ───────────────────────────────────────────────────────────

export type BillingSettingsView = ReminderSettings & { paymentInstructions: string | null; monthlyReportEnabled: boolean };

export async function getSettings(companyId: string): Promise<BillingSettingsView> {
  const row = await prisma.billingSettings.findUnique({ where: { companyId } });
  if (!row) return { ...DEFAULT_REMINDER_SETTINGS, paymentInstructions: null, monthlyReportEnabled: true };
  return {
    remindersEnabled: row.remindersEnabled,
    daysBefore: row.daysBefore,
    remindOnDueDay: row.remindOnDueDay,
    overdueEveryDays: row.overdueEveryDays,
    overdueMaxReminders: row.overdueMaxReminders,
    paymentInstructions: row.paymentInstructions,
    monthlyReportEnabled: row.monthlyReportEnabled,
  };
}

export async function saveSettings(companyId: string, data: SettingsInput): Promise<void> {
  const values = { ...data, paymentInstructions: data.paymentInstructions ?? null };
  await prisma.billingSettings.upsert({ where: { companyId }, update: values, create: { companyId, ...values } });
}

// ─── Grupos ──────────────────────────────────────────────────────────────────

export async function listGroups(companyId: string): Promise<GroupRow[]> {
  const [groups, counts] = await Promise.all([
    prisma.billingGroup.findMany({ where: { companyId }, orderBy: { name: 'asc' }, select: { id: true, name: true, description: true } }),
    prisma.billingPerson.groupBy({ by: ['groupId', 'isActive'], where: { companyId, groupId: { not: null } }, _count: { _all: true } }),
  ]);
  return groups.map((g) => {
    const mine = counts.filter((c) => c.groupId === g.id);
    return {
      ...g,
      activePeople: mine.filter((c) => c.isActive).reduce((sum, c) => sum + c._count._all, 0),
      totalPeople: mine.reduce((sum, c) => sum + c._count._all, 0),
    };
  });
}

export async function createGroup(companyId: string, data: GroupData): Promise<{ id: string }> {
  try {
    return await prisma.billingGroup.create({ data: { companyId, name: data.name, description: data.description ?? null }, select: { id: true } });
  } catch (error) {
    if (constraintInvolves(error, 'name')) throw new BillingError('Ya existe un grupo con ese nombre');
    throw error;
  }
}

export async function updateGroup(companyId: string, id: string, data: GroupData): Promise<void> {
  try {
    const result = await prisma.billingGroup.updateMany({ where: { id, companyId }, data: { name: data.name, description: data.description ?? null } });
    if (result.count === 0) throw new BillingError('El grupo no existe');
  } catch (error) {
    if (constraintInvolves(error, 'name')) throw new BillingError('Ya existe otro grupo con ese nombre');
    throw error;
  }
}

/** Borra el grupo; sus personas quedan «Sin grupo» (no se borra a nadie). */
export async function deleteGroup(companyId: string, id: string): Promise<void> {
  const result = await prisma.billingGroup.deleteMany({ where: { id, companyId } });
  if (result.count === 0) throw new BillingError('El grupo no existe');
}

/** El `groupId` llega del navegador: solo se acepta si el grupo es de esta empresa. */
async function assertGroup(companyId: string, groupId: string | null): Promise<void> {
  if (!groupId) return;
  const group = await prisma.billingGroup.findFirst({ where: { id: groupId, companyId }, select: { id: true } });
  if (!group) throw new BillingError('El grupo no existe');
}

export async function setPersonGroup(companyId: string, personId: string, groupId: string | null): Promise<void> {
  await assertGroup(companyId, groupId);
  const result = await prisma.billingPerson.updateMany({ where: { id: personId, companyId }, data: { groupId } });
  if (result.count === 0) throw new BillingError('La persona no existe');
}

// ─── Personas ────────────────────────────────────────────────────────────────

export async function createPerson(companyId: string, data: PersonData): Promise<{ id: string }> {
  await assertGroup(companyId, data.groupId);
  try {
    const row = await prisma.billingPerson.create({
      data: { companyId, name: data.name, rut: data.rut?.rut, rutClean: data.rut?.rutClean, email: data.email, phone: data.phone, notes: data.notes, remindersEnabled: data.remindersEnabled, groupId: data.groupId },
      select: { id: true },
    });
    return row;
  } catch (error) {
    if (constraintInvolves(error, 'rutClean')) throw new BillingError('Ya hay una persona anotada con ese RUT');
    throw error;
  }
}

export async function updatePerson(companyId: string, id: string, data: PersonData): Promise<void> {
  await assertGroup(companyId, data.groupId);
  try {
    const result = await prisma.billingPerson.updateMany({
      where: { id, companyId },
      data: { name: data.name, rut: data.rut?.rut ?? null, rutClean: data.rut?.rutClean ?? null, email: data.email ?? null, phone: data.phone ?? null, notes: data.notes ?? null, remindersEnabled: data.remindersEnabled, groupId: data.groupId },
    });
    if (result.count === 0) throw new BillingError('La persona no existe');
  } catch (error) {
    if (constraintInvolves(error, 'rutClean')) throw new BillingError('Ya hay otra persona anotada con ese RUT');
    throw error;
  }
}

export async function setPersonActive(companyId: string, id: string, isActive: boolean): Promise<void> {
  const result = await prisma.billingPerson.updateMany({ where: { id, companyId }, data: { isActive } });
  if (result.count === 0) throw new BillingError('La persona no existe');
}

export async function listPeople(companyId: string, now: Date = new Date()): Promise<PersonRow[]> {
  const today = todayIso(now);
  const [people, charges, subs] = await Promise.all([
    prisma.billingPerson.findMany({ where: { companyId }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { group: { select: { name: true } } } }),
    prisma.billingCharge.findMany({
      where: { companyId, cancelledAt: null, paymentStatus: { not: 'PAID' } },
      select: { personId: true, amount: true, paidAmount: true, dueDate: true },
    }),
    prisma.billingSubscription.groupBy({ by: ['personId'], where: { companyId, isActive: true }, _count: { _all: true } }),
  ]);
  const subCount = new Map(subs.map((s) => [s.personId, s._count._all]));
  const acc = new Map<string, { pending: number; overdue: number; next: string | null }>();
  for (const c of charges) {
    const entry = acc.get(c.personId) ?? { pending: 0, overdue: 0, next: null };
    const pending = c.amount - c.paidAmount;
    const due = dueDateToIso(c.dueDate);
    entry.pending += pending;
    if (due < today) entry.overdue += pending;
    if (entry.next === null || due < entry.next) entry.next = due;
    acc.set(c.personId, entry);
  }
  return people.map((p) => {
    const a = acc.get(p.id);
    return {
      id: p.id,
      name: p.name,
      rut: p.rut,
      email: p.email,
      phone: p.phone,
      isActive: p.isActive,
      groupId: p.groupId,
      groupName: p.group?.name ?? null,
      pending: a?.pending ?? 0,
      overdue: a?.overdue ?? 0,
      nextDueIso: a?.next ?? null,
      activeSubscriptions: subCount.get(p.id) ?? 0,
    };
  });
}

export async function getOverview(companyId: string, now: Date = new Date()): Promise<BillingOverview> {
  const today = todayIso(now);
  const monthStart = isoToDueDate(`${today.slice(0, 7)}-01`);
  const nextMonthStart = isoToDueDate(`${addMonthsKeepingDay(`${today.slice(0, 7)}-01`, 1, 1)}`);
  const [charges, paid] = await Promise.all([
    prisma.billingCharge.findMany({
      where: { companyId, cancelledAt: null, paymentStatus: { not: 'PAID' }, person: { isActive: true } },
      select: { personId: true, amount: true, paidAmount: true, dueDate: true },
    }),
    prisma.billingPayment.aggregate({ where: { companyId, paidOn: { gte: monthStart, lt: nextMonthStart } }, _sum: { amount: true } }),
  ]);
  const in7 = dueDateToIso(new Date(isoToDueDate(today).getTime() + 7 * 86_400_000));
  const overduePeople = new Set<string>();
  let pending = 0;
  let overdue = 0;
  let dueNext7Days = 0;
  for (const c of charges) {
    const left = c.amount - c.paidAmount;
    const due = dueDateToIso(c.dueDate);
    pending += left;
    if (due < today) {
      overdue += left;
      overduePeople.add(c.personId);
    } else if (due <= in7) dueNext7Days += left;
  }
  return { pending, overdue, overduePeople: overduePeople.size, dueNext7Days, collectedThisMonth: paid._sum.amount ?? 0 };
}

export async function getPersonDetail(companyId: string, id: string, now: Date = new Date()): Promise<PersonDetail | null> {
  const today = todayIso(now);
  const person = await prisma.billingPerson.findFirst({
    where: { id, companyId },
    include: {
      group: { select: { name: true } },
      subscriptions: { orderBy: { createdAt: 'desc' } },
      // Mismo orden que `registerBulkPayment`: así la vista previa reparte igual que el servidor.
      charges: { orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] },
      payments: { orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }], include: { charge: { select: { concept: true } }, bankAccount: { select: { name: true } } }, take: 100 },
    },
  });
  if (!person) return null;
  let pending = 0;
  let overdue = 0;
  let paid = 0;
  const charges: ChargeRow[] = person.charges.map((c) => {
    const dueIso = dueDateToIso(c.dueDate);
    const cancelled = c.cancelledAt !== null;
    const left = cancelled ? 0 : c.amount - c.paidAmount;
    paid += c.paidAmount;
    pending += left;
    if (!cancelled && left > 0 && dueIso < today) overdue += left;
    return {
      id: c.id,
      concept: c.concept,
      installmentLabel: installmentLabel(c.installmentNo, c.installmentCount),
      dueIso,
      amount: c.amount,
      paidAmount: c.paidAmount,
      pending: left,
      state: chargeState({ dueIso, today, paymentStatus: c.paymentStatus, cancelled }),
      fromSubscription: c.subscriptionId !== null,
      subscriptionId: c.subscriptionId,
    };
  });
  return {
    person: { id: person.id, name: person.name, rut: person.rut, email: person.email, phone: person.phone, notes: person.notes, isActive: person.isActive, remindersEnabled: person.remindersEnabled, groupId: person.groupId, groupName: person.group?.name ?? null },
    subscriptions: person.subscriptions.map((s) => ({ id: s.id, concept: s.concept, amount: s.amount, dayOfMonth: s.dayOfMonth, startsOnIso: dueDateToIso(s.startsOn), endsOnIso: s.endsOn ? dueDateToIso(s.endsOn) : null, isActive: s.isActive })),
    charges,
    payments: person.payments.map((p) => ({ id: p.id, chargeConcept: p.charge.concept, amount: p.amount, method: p.method, paidOnIso: dueDateToIso(p.paidOn), note: p.note, receiptNo: p.receiptNo, operationRef: p.operationRef, bankAccountName: p.bankAccount?.name ?? null })),
    totals: { pending, overdue, paid },
  };
}

// ─── Cobros, cuotas y mensualidades ──────────────────────────────────────────

async function assertPerson(companyId: string, personId: string): Promise<void> {
  const person = await prisma.billingPerson.findFirst({ where: { id: personId, companyId }, select: { id: true } });
  if (!person) throw new BillingError('La persona no existe');
}

export async function createCharges(companyId: string, personId: string, input: ChargesInput): Promise<number> {
  await assertPerson(companyId, personId);
  if (input.kind === 'ONE') {
    await prisma.billingCharge.create({ data: { companyId, personId, concept: input.concept, amount: input.amount, dueDate: isoToDueDate(input.dueDate) } });
    return 1;
  }
  const amounts = splitInstallments(input.totalAmount, input.count);
  const dues = monthlyDueDates(input.firstDueDate, input.count);
  await prisma.billingCharge.createMany({
    data: amounts.map((amount, i) => ({ companyId, personId, concept: input.concept, installmentNo: i + 1, installmentCount: input.count, amount, dueDate: isoToDueDate(dues[i]!) })),
  });
  return input.count;
}

export async function createSubscription(companyId: string, personId: string, input: SubscriptionInput, now: Date = new Date()): Promise<{ id: string; generated: number }> {
  await assertPerson(companyId, personId);
  const sub = await prisma.billingSubscription.create({
    data: {
      companyId,
      personId,
      concept: input.concept,
      amount: input.amount,
      dayOfMonth: Number(input.firstDueDate.slice(8, 10)),
      startsOn: isoToDueDate(input.firstDueDate),
      endsOn: input.endsOn ? isoToDueDate(input.endsOn) : null,
    },
    select: { id: true },
  });
  const generated = await generateSubscriptionCharges(companyId, now, sub.id);
  return { id: sub.id, generated };
}

/** Pausar/reanudar o poner término a una mensualidad. Lo ya generado no se toca. */
export async function updateSubscription(companyId: string, id: string, patch: { isActive?: boolean; endsOn?: string | null }): Promise<void> {
  const result = await prisma.billingSubscription.updateMany({
    where: { id, companyId },
    data: { ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}), ...(patch.endsOn !== undefined ? { endsOn: patch.endsOn ? isoToDueDate(patch.endsOn) : null } : {}) },
  });
  if (result.count === 0) throw new BillingError('La mensualidad no existe');
}

/**
 * Crea las mensualidades que ya deben existir (hasta hoy + 35 días) de las
 * suscripciones activas de personas activas. Idempotente: `@@unique([subscriptionId, dueDate])`.
 */
export async function generateSubscriptionCharges(companyId: string, now: Date = new Date(), onlySubscriptionId?: string): Promise<number> {
  const today = todayIso(now);
  const until = dueDateToIso(new Date(isoToDueDate(today).getTime() + SUBSCRIPTION_HORIZON_DAYS * 86_400_000));
  const subs = await prisma.billingSubscription.findMany({
    where: { companyId, isActive: true, person: { isActive: true }, ...(onlySubscriptionId ? { id: onlySubscriptionId } : {}) },
  });
  let created = 0;
  for (const sub of subs) {
    const dues = subscriptionDueDates({ startsOn: dueDateToIso(sub.startsOn), endsOn: sub.endsOn ? dueDateToIso(sub.endsOn) : null, dayOfMonth: sub.dayOfMonth }, until);
    if (dues.length === 0) continue;
    const result = await prisma.billingCharge.createMany({
      data: dues.map((due) => ({ companyId, personId: sub.personId, subscriptionId: sub.id, concept: sub.concept, amount: sub.amount, dueDate: isoToDueDate(due) })),
      skipDuplicates: true,
    });
    created += result.count;
  }
  return created;
}

/** Anula un cobro sin pagos. Con pagos registrados no se anula: se conserva el historial. */
export async function cancelCharge(companyId: string, id: string): Promise<void> {
  const result = await prisma.billingCharge.updateMany({ where: { id, companyId, paidAmount: 0, cancelledAt: null }, data: { cancelledAt: new Date() } });
  if (result.count === 0) throw new BillingError('No se puede anular: el cobro no existe, ya está anulado o ya tiene pagos');
}

export async function registerPayment(
  companyId: string,
  userId: string,
  chargeId: string,
  data: Omit<PaymentData, 'bankAccountId' | 'operationRef'> & Partial<Pick<PaymentData, 'bankAccountId' | 'operationRef'>>
): Promise<{ paymentStatus: 'PARTIAL' | 'PAID'; paymentId: string; receiptNo: number }> {
  // La cuenta bancaria llega del navegador: solo vale si es de esta empresa.
  if (data.bankAccountId) {
    const account = await prisma.bankAccount.findFirst({ where: { id: data.bankAccountId, companyId }, select: { id: true } });
    if (!account) throw new BillingError('La cuenta bancaria no existe');
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "BillingCharge" WHERE id = ${chargeId} AND "companyId" = ${companyId} FOR UPDATE`;
    const charge = await tx.billingCharge.findFirst({ where: { id: chargeId, companyId } });
    if (!charge) throw new BillingError('El cobro no existe');
    if (charge.cancelledAt) throw new BillingError('El cobro está anulado');
    if (charge.paymentStatus === 'PAID') throw new BillingError('El cobro ya está pagado');
    let next: ReturnType<typeof applyPayment>;
    try {
      next = applyPayment(charge, data.amount);
    } catch {
      throw new BillingError(`El pago supera lo que falta por cobrar (${(await getCompanyMoneyFormatter(companyId))(charge.amount - charge.paidAmount)})`);
    }
    const receiptNo = await takeReceiptNo(tx, companyId);
    const payment = await tx.billingPayment.create({
      data: {
        companyId,
        personId: charge.personId,
        chargeId,
        amount: data.amount,
        method: data.method,
        paidOn: isoToDueDate(data.paidOn),
        note: data.note,
        createdById: userId,
        receiptNo,
        bankAccountId: data.bankAccountId ?? null,
        operationRef: data.operationRef ?? null,
      },
      select: { id: true },
    });
    await tx.billingCharge.updateMany({
      where: { id: chargeId, companyId },
      data: { paidAmount: next.paidAmount, paymentStatus: next.paymentStatus, paidAt: next.paymentStatus === 'PAID' ? new Date() : null },
    });
    return { paymentStatus: next.paymentStatus, paymentId: payment.id, receiptNo };
  }, LOCKING_TX_OPTIONS);
}

export interface BulkPaymentResult {
  payments: Array<{ paymentId: string; chargeId: string; receiptNo: number; amount: number; paymentStatus: 'PARTIAL' | 'PAID' }>;
  /** Cobros que quedaron saldados. */
  settled: number;
  /** Mensualidades futuras que se generaron para pagarlas por adelantado. */
  advanced: number;
}

/**
 * UN pago de la persona repartido en varios cobros: se pone al día del más
 * antiguo al más nuevo y, con `allowAdvance`, lo que sobra paga mensualidades
 * futuras (se generan solo las que el pago alcanza). Todo o nada, en una
 * transacción: cada cobro tocado deja su `BillingPayment` con su comprobante,
 * igual que un pago de a uno (reportes y egresos no distinguen la diferencia).
 */
export async function registerBulkPayment(
  companyId: string,
  userId: string,
  personId: string,
  data: BulkPaymentData,
  now: Date = new Date()
): Promise<BulkPaymentResult> {
  if (data.bankAccountId) {
    const account = await prisma.bankAccount.findFirst({ where: { id: data.bankAccountId, companyId }, select: { id: true } });
    if (!account) throw new BillingError('La cuenta bancaria no existe');
  }
  const today = todayIso(now);
  try {
    return await prisma.$transaction(async (tx) => {
      // Candado por persona: dos pagos repartidos a la vez no generan dos veces la misma mensualidad.
      const locked = await tx.$queryRaw<Array<{ id: string; isActive: boolean }>>`SELECT id, "isActive" FROM "BillingPerson" WHERE id = ${personId} AND "companyId" = ${companyId} FOR UPDATE`;
      const person = locked[0];
      if (!person) throw new BillingError('La persona no existe');
      // Y sobre sus cobros abiertos: un pago de a uno (`registerPayment`) bloquea esos mismos cobros.
      await tx.$queryRaw`SELECT id FROM "BillingCharge" WHERE "personId" = ${personId} AND "companyId" = ${companyId} AND "cancelledAt" IS NULL AND "paymentStatus" <> 'PAID' ORDER BY id FOR UPDATE`;

      const charges = await tx.billingCharge.findMany({
        where: { companyId, personId, cancelledAt: null, paymentStatus: { not: 'PAID' } },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, amount: true, paidAmount: true, dueDate: true },
      });
      const byId = new Map(charges.map((c) => [c.id, c]));

      // Adelantar solo se ofrece a una persona activa y sobre mensualidades activas.
      let advance: AdvanceDue[] = [];
      if (data.allowAdvance && person.isActive) {
        const subs = await tx.billingSubscription.findMany({ where: { companyId, personId, isActive: true }, orderBy: { createdAt: 'asc' } });
        if (subs.length > 0) {
          const generated = await tx.billingCharge.findMany({
            where: { companyId, personId, subscriptionId: { in: subs.map((s) => s.id) }, dueDate: { gt: isoToDueDate(today) } },
            select: { subscriptionId: true, dueDate: true },
          });
          advance = advanceDues(
            subs.map((s) => ({ id: s.id, concept: s.concept, amount: s.amount, dayOfMonth: s.dayOfMonth, startsOn: dueDateToIso(s.startsOn), endsOn: s.endsOn ? dueDateToIso(s.endsOn) : null })),
            new Set(generated.map((g) => subscriptionDueKey(g.subscriptionId!, dueDateToIso(g.dueDate)))),
            today
          );
        }
      }

      const plan = planBulkPayment({ open: charges.map((c) => ({ id: c.id, dueIso: dueDateToIso(c.dueDate), pending: c.amount - c.paidAmount })), advance, amount: data.amount });
      if (plan.applications.length === 0) throw new BillingError('No tiene cobros pendientes ni mensualidades que se puedan adelantar');
      if (plan.leftover > 0) {
        const money = await getCompanyMoneyFormatter(companyId);
        if (!data.allowAdvance) throw new BillingError(`El pago supera lo que debe (${money(plan.owed)})`);
        if (advance.length === 0) throw new BillingError(`El pago supera lo que debe (${money(plan.owed)}) y no tiene mensualidades activas que se puedan adelantar`);
        const max = plan.owed + advance.reduce((sum, d) => sum + d.amount, 0);
        throw new BillingError(`El pago supera lo que debe más ${ADVANCE_MAX_MONTHS} meses de mensualidades por adelantado (${money(max)})`);
      }

      const paidOn = isoToDueDate(data.paidOn);
      const payments: BulkPaymentResult['payments'] = [];
      for (const app of plan.applications) {
        let chargeId: string;
        let before: { amount: number; paidAmount: number };
        if (app.target.kind === 'ADVANCE') {
          const created = await tx.billingCharge.create({
            data: { companyId, personId, subscriptionId: app.target.subscriptionId, concept: app.target.concept, amount: app.target.pending, dueDate: isoToDueDate(app.target.dueIso) },
            select: { id: true },
          });
          chargeId = created.id;
          before = { amount: app.target.pending, paidAmount: 0 };
        } else {
          const charge = byId.get(app.target.chargeId)!;
          chargeId = charge.id;
          before = charge;
        }
        const next = applyPayment(before, app.amount); // lanza si algo no cuadra: nunca deja un cobro pagado de más
        const receiptNo = await takeReceiptNo(tx, companyId);
        const payment = await tx.billingPayment.create({
          data: {
            companyId,
            personId,
            chargeId,
            amount: app.amount,
            method: data.method,
            paidOn,
            note: data.note,
            createdById: userId,
            receiptNo,
            bankAccountId: data.bankAccountId ?? null,
            operationRef: data.operationRef ?? null,
          },
          select: { id: true },
        });
        await tx.billingCharge.updateMany({
          where: { id: chargeId, companyId },
          data: { paidAmount: next.paidAmount, paymentStatus: next.paymentStatus, paidAt: next.paymentStatus === 'PAID' ? new Date() : null },
        });
        payments.push({ paymentId: payment.id, chargeId, receiptNo, amount: app.amount, paymentStatus: next.paymentStatus });
      }
      return { payments, settled: payments.filter((p) => p.paymentStatus === 'PAID').length, advanced: plan.advanced };
    }, LOCKING_TX_OPTIONS);
  } catch (error) {
    // El cron generó esa mensualidad justo mientras se registraba el pago.
    if (constraintInvolves(error, 'subscriptionId', 'dueDate')) throw new BillingError('Se acaba de generar una mensualidad de esta persona. Revisa y vuelve a registrar el pago');
    throw error;
  }
}

/**
 * Siguiente N° de comprobante de la empresa. El `upsert` con `increment` es
 * atómico (toma el candado de la fila de ajustes), así que dos pagos a la vez
 * nunca reciben el mismo número; si el pago falla, la transacción deshace el
 * número y no queda un hueco.
 */
export async function takeReceiptNo(tx: Prisma.TransactionClient, companyId: string): Promise<number> {
  const row = await tx.billingSettings.upsert({
    where: { companyId },
    update: { nextReceiptNo: { increment: 1 } },
    create: { companyId, nextReceiptNo: 2 },
    select: { nextReceiptNo: true },
  });
  return row.nextReceiptNo - 1;
}

// ─── Comprobante de pago ─────────────────────────────────────────────────────

export interface BillingReceiptData {
  paymentId: string;
  receiptNo: number;
  companyName: string;
  companyRut: string;
  personName: string;
  personRut: string | null;
  personEmail: string | null;
  concept: string;
  installmentLabel: string | null;
  amount: number;
  method: string;
  paidOnIso: string;
  note: string | null;
  operationRef: string | null;
  bankAccountLabel: string | null;
  /** Lo que quedó pendiente de ese cobro después de este pago, a la fecha del pago. */
  chargeAmount: number;
  chargePendingAfter: number;
  baseCurrency: string;
}

/**
 * Datos del comprobante de un pago. Un pago anterior a los comprobantes
 * (`receiptNo` nulo) se numera aquí la primera vez que se pide, una sola vez.
 */
export async function getReceiptData(companyId: string, paymentId: string): Promise<BillingReceiptData | null> {
  const payment = await prisma.billingPayment.findFirst({
    where: { id: paymentId, companyId },
    include: {
      person: { select: { name: true, rut: true, email: true } },
      charge: { select: { concept: true, installmentNo: true, installmentCount: true, amount: true } },
      bankAccount: { select: { name: true, accountNumber: true } },
    },
  });
  if (!payment) return null;
  let receiptNo = payment.receiptNo;
  if (receiptNo === null) {
    receiptNo = await prisma.$transaction(async (tx) => {
      const fresh = await tx.billingPayment.findFirst({ where: { id: paymentId, companyId }, select: { receiptNo: true } });
      if (fresh?.receiptNo != null) return fresh.receiptNo;
      const number = await takeReceiptNo(tx, companyId);
      await tx.billingPayment.updateMany({ where: { id: paymentId, companyId, receiptNo: null }, data: { receiptNo: number } });
      return number;
    }, LOCKING_TX_OPTIONS);
  }
  const [company, paidUpTo, baseCurrency] = await Promise.all([
    companyHeader(companyId),
    // Lo pagado hasta este pago inclusive (por fecha y luego por creación), para que el saldo del comprobante no cambie después.
    prisma.billingPayment.aggregate({
      where: {
        companyId,
        chargeId: payment.chargeId,
        OR: [{ paidOn: { lt: payment.paidOn } }, { paidOn: payment.paidOn, createdAt: { lte: payment.createdAt } }],
      },
      _sum: { amount: true },
    }),
    getCompanyBaseCurrency(companyId),
  ]);
  if (!company) return null;
  return {
    paymentId: payment.id,
    receiptNo,
    companyName: company.businessName,
    companyRut: company.rut ?? '',
    personName: payment.person.name,
    personRut: payment.person.rut,
    personEmail: payment.person.email,
    concept: payment.charge.concept,
    installmentLabel: installmentLabel(payment.charge.installmentNo, payment.charge.installmentCount),
    amount: payment.amount,
    method: payment.method,
    paidOnIso: dueDateToIso(payment.paidOn),
    note: payment.note,
    operationRef: payment.operationRef,
    bankAccountLabel: payment.bankAccount ? `${payment.bankAccount.name} · ${payment.bankAccount.accountNumber}` : null,
    chargeAmount: payment.charge.amount,
    chargePendingAfter: Math.max(0, payment.charge.amount - (paidUpTo._sum.amount ?? 0)),
    baseCurrency,
  };
}

// ─── Correos ─────────────────────────────────────────────────────────────────

async function companyHeader(companyId: string) {
  return prisma.company.findUnique({ where: { id: companyId }, select: { businessName: true, rut: true, phone: true } });
}

type PendingCharge = Prisma.BillingChargeGetPayload<object>;

function toEmailCharges(charges: PendingCharge[], today: string) {
  return charges.map((c) => ({
    concept: c.concept,
    installmentLabel: installmentLabel(c.installmentNo, c.installmentCount),
    dueDate: c.dueDate,
    pending: c.amount - c.paidAmount,
    overdue: dueDateToIso(c.dueDate) < today,
  }));
}

/** Envía a la persona su estado de cuenta: todo lo impago y no anulado. */
export async function sendStatement(companyId: string, personId: string, now: Date = new Date()): Promise<void> {
  const [person, company, settings] = await Promise.all([
    prisma.billingPerson.findFirst({ where: { id: personId, companyId } }),
    companyHeader(companyId),
    getSettings(companyId),
  ]);
  if (!person || !company) throw new BillingError('La persona no existe');
  if (!person.email) throw new BillingError('La persona no tiene correo anotado');
  const charges = await prisma.billingCharge.findMany({
    where: { companyId, personId, cancelledAt: null, paymentStatus: { not: 'PAID' } },
    orderBy: { dueDate: 'asc' },
  });
  if (charges.length === 0) throw new BillingError('No tiene nada pendiente de pago');
  const mail = buildBillingEmail({
    baseCurrency: await getCompanyBaseCurrency(companyId),
    kind: 'STATEMENT',
    companyName: company.businessName,
    companyRut: company.rut ?? '',
    companyPhone: company.phone,
    personName: person.name,
    charges: toEmailCharges(charges, todayIso(now)),
    totalPending: charges.reduce((sum, c) => sum + c.amount - c.paidAmount, 0),
    paymentInstructions: settings.paymentInstructions,
  });
  const delivery = await sendEmail({ to: person.email, subject: mail.subject, html: mail.html, text: mail.text, companyId });
  if (delivery.status === 'failed') throw new BillingError('No se pudo enviar el correo. Intenta de nuevo');
}
