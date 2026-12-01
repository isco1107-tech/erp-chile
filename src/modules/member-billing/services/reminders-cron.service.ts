import { getCompanyBaseCurrency } from '@/modules/currency/company-money';
import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email/mailer';
import { buildBillingEmail } from '@/lib/email/templates';
import { captureException } from '@/lib/observability';
import { isUniqueConstraintError } from '@/lib/prisma-errors';
import { dueDateToIso, reminderStageFor, todayIso, type ReminderStage } from '@/lib/member-billing/calc';
import { generateSubscriptionCharges, getSettings } from './member-billing.service';

const OPERATIONAL_STATUSES = ['ACTIVE', 'TRIAL'] as const;

const kindOf = (stage: ReminderStage) => (stage === 'BEFORE' ? 'BEFORE' : stage === 'DUE' ? 'DUE' : 'OVERDUE');

/**
 * Por cada empresa con Socios y Cobros: genera las mensualidades que toquen y
 * manda UN correo por persona con los cobros cuya etapa de aviso aún no salió.
 *
 * Idempotente: antes de enviar se "reserva" cada (cobro, etapa) en
 * `BillingReminder` (índice único). Si dos corridas se pisan, solo una reserva y
 * envía; si el envío falla, la reserva se libera y se reintenta en la próxima.
 */
export async function runBillingRemindersCron(now: Date = new Date()): Promise<{ processedCompanies: number; remindersSent: number; chargesGenerated: number }> {
  const companies = await prisma.company.findMany({
    where: { status: { in: [...OPERATIONAL_STATUSES] }, features: { hasMemberBilling: true } },
    select: { id: true, businessName: true, rut: true, phone: true },
  });
  const today = todayIso(now);
  let processedCompanies = 0;
  let remindersSent = 0;
  let chargesGenerated = 0;

  for (const company of companies) {
    try {
      chargesGenerated += await generateSubscriptionCharges(company.id, now);
      const settings = await getSettings(company.id);
      if (!settings.remindersEnabled) {
        processedCompanies++;
        continue;
      }

      // Ventana de búsqueda: todo lo impago que venza dentro de `daysBefore` días o ya haya vencido.
      const horizon = new Date(Date.parse(`${today}T00:00:00.000Z`) + Math.max(settings.daysBefore, 0) * 86_400_000);
      const charges = await prisma.billingCharge.findMany({
        where: {
          companyId: company.id,
          cancelledAt: null,
          paymentStatus: { not: 'PAID' },
          dueDate: { lte: horizon },
          person: { isActive: true, remindersEnabled: true, email: { not: null } },
        },
        include: { person: { select: { id: true, name: true, email: true } }, reminders: { select: { stage: true } } },
        orderBy: { dueDate: 'asc' },
      });

      const byPerson = new Map<string, { name: string; email: string; items: Array<{ charge: (typeof charges)[number]; stage: ReminderStage }> }>();
      for (const charge of charges) {
        const stage = reminderStageFor(dueDateToIso(charge.dueDate), today, settings);
        if (!stage || charge.reminders.some((r) => r.stage === stage)) continue;
        const entry = byPerson.get(charge.person.id) ?? { name: charge.person.name, email: charge.person.email!, items: [] };
        entry.items.push({ charge, stage });
        byPerson.set(charge.person.id, entry);
      }

      for (const person of byPerson.values()) {
        // Reserva (cobro, etapa); quien perdió la carrera no envía.
        const claimed: Array<{ chargeId: string; stage: ReminderStage; charge: (typeof charges)[number] }> = [];
        for (const { charge, stage } of person.items) {
          try {
            await prisma.billingReminder.create({ data: { companyId: company.id, chargeId: charge.id, stage } });
            claimed.push({ chargeId: charge.id, stage, charge });
          } catch (error) {
            if (!isUniqueConstraintError(error)) throw error;
          }
        }
        if (claimed.length === 0) continue;

        // Un solo tono por correo: el más urgente (atraso > hoy > antes).
        const kinds = claimed.map((c) => kindOf(c.stage));
        const kind = kinds.includes('OVERDUE') ? 'OVERDUE' : kinds.includes('DUE') ? 'DUE' : 'BEFORE';
        const mail = buildBillingEmail({
          baseCurrency: await getCompanyBaseCurrency(company.id),
          kind,
          companyName: company.businessName,
          companyRut: company.rut ?? '',
          companyPhone: company.phone,
          personName: person.name,
          charges: claimed.map(({ charge }) => ({
            concept: charge.concept,
            installmentLabel: charge.installmentNo && charge.installmentCount ? `Cuota ${charge.installmentNo} de ${charge.installmentCount}` : null,
            dueDate: charge.dueDate,
            pending: charge.amount - charge.paidAmount,
            overdue: dueDateToIso(charge.dueDate) < today,
          })),
          totalPending: claimed.reduce((sum, { charge }) => sum + charge.amount - charge.paidAmount, 0),
          paymentInstructions: settings.paymentInstructions,
        });
        const delivery = await sendEmail({ to: person.email, subject: mail.subject, html: mail.html, text: mail.text, companyId: company.id });
        if (delivery.status === 'failed') {
          await prisma.billingReminder.deleteMany({ where: { companyId: company.id, OR: claimed.map((c) => ({ chargeId: c.chargeId, stage: c.stage })) } });
        } else {
          remindersSent++;
        }
      }
      processedCompanies++;
    } catch (error) {
      captureException(error, { module: 'socios-cobros', companyId: company.id, extra: { reason: 'recordatorios' } });
    }
  }
  return { processedCompanies, remindersSent, chargesGenerated };
}
