import 'server-only';

import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { formatCurrency } from '@/lib/chile/tax';
import { sendEmail, getAppUrl } from '@/lib/email/mailer';
import { buildMemberBillingReportEmail } from '@/lib/email/templates';
import { createAuditLog } from '@/lib/auth/audit';
import { resolvePermissions } from '@/lib/auth/effective-permissions';
import { toFeatureFlags } from '@/lib/auth/modules';
import { captureException } from '@/lib/observability';
import { isUniqueConstraintError } from '@/lib/prisma-errors';
import { dueDateToIso, isoToDueDate, todayIso } from '@/lib/member-billing/calc';
import { NO_GROUP, NO_GROUP_LABEL, buildBillingReport, previousPeriod, reportWindow, type BillingReport, type ReportGroupFilter } from '@/lib/member-billing/report';
import { BRAND, CLP_FORMAT, XLSX_CONTENT_TYPE, safeCell, styleHeader } from '@/modules/exports/services/excel';
import { PAYMENT_METHOD_LABELS } from '../schema';

const OPERATIONAL_STATUSES = ['ACTIVE', 'TRIAL'] as const;

export const methodLabel = (method: string) => PAYMENT_METHOD_LABELS[method as keyof typeof PAYMENT_METHOD_LABELS] ?? method;

/**
 * Arma el informe de `period` ("YYYY-MM") para UNA empresa. Trae solo lo que el
 * cálculo necesita (`reportWindow`): los pagos de la serie de 12 meses y los
 * cobros de esa ventana más los anteriores que hoy siguen impagos o tienen un
 * pago dentro de ella. Toda consulta va filtrada por `companyId`.
 *
 * `groupParam` (de `parseGroupParam`): el id de un grupo o `NONE` (sin grupo).
 * Un id que no es de esta empresa se ignora y el reporte sale de todas las personas.
 */
export async function loadBillingReport(companyId: string, period: string, now: Date = new Date(), groupParam: string | null = null): Promise<BillingReport> {
  const today = todayIso(now);
  const { windowStartIso } = reportWindow(period, today);
  const windowStart = isoToDueDate(windowStartIso);

  let group: ReportGroupFilter | null = null;
  if (groupParam === NO_GROUP) group = { id: NO_GROUP, name: NO_GROUP_LABEL };
  else if (groupParam) group = await prisma.billingGroup.findFirst({ where: { id: groupParam, companyId }, select: { id: true, name: true } });
  const personWhere = group ? { groupId: group.id === NO_GROUP ? null : group.id } : {};

  const [people, charges, payments, subscriptions] = await Promise.all([
    prisma.billingPerson.findMany({
      where: { companyId, ...personWhere },
      select: { id: true, name: true, rut: true, email: true, phone: true, isActive: true, createdAt: true, groupId: true, group: { select: { name: true } } },
    }),
    prisma.billingCharge.findMany({
      where: {
        companyId,
        ...(group ? { person: personWhere } : {}),
        OR: [{ dueDate: { gte: windowStart } }, { paymentStatus: { not: 'PAID' } }, { payments: { some: { paidOn: { gte: windowStart } } } }],
      },
      select: {
        id: true,
        personId: true,
        subscriptionId: true,
        concept: true,
        installmentNo: true,
        installmentCount: true,
        amount: true,
        paidAmount: true,
        dueDate: true,
        cancelledAt: true,
      },
    }),
    prisma.billingPayment.findMany({
      where: { companyId, paidOn: { gte: windowStart }, ...(group ? { person: personWhere } : {}) },
      select: { chargeId: true, personId: true, amount: true, method: true, paidOn: true },
    }),
    prisma.billingSubscription.findMany({
      where: { companyId, ...(group ? { person: personWhere } : {}) },
      select: { id: true, personId: true, amount: true, startsOn: true, endsOn: true, dayOfMonth: true, isActive: true, person: { select: { isActive: true } } },
    }),
  ]);

  return buildBillingReport({
    period,
    todayIso: today,
    group,
    people: people.map((p) => ({ id: p.id, name: p.name, rut: p.rut, email: p.email, phone: p.phone, isActive: p.isActive, createdIso: todayIso(p.createdAt), groupId: p.groupId, groupName: p.group?.name ?? null })),
    charges: charges.map((c) => ({
      id: c.id,
      personId: c.personId,
      subscriptionId: c.subscriptionId,
      concept: c.concept,
      installmentNo: c.installmentNo,
      installmentCount: c.installmentCount,
      amount: c.amount,
      paidAmount: c.paidAmount,
      dueIso: dueDateToIso(c.dueDate),
      cancelledIso: c.cancelledAt ? todayIso(c.cancelledAt) : null,
    })),
    payments: payments.map((p) => ({ chargeId: p.chargeId, personId: p.personId, amount: p.amount, method: p.method, paidOnIso: dueDateToIso(p.paidOn) })),
    subscriptions: subscriptions.map((s) => ({
      id: s.id,
      personId: s.personId,
      amount: s.amount,
      startsOnIso: dueDateToIso(s.startsOn),
      endsOnIso: s.endsOn ? dueDateToIso(s.endsOn) : null,
      dayOfMonth: s.dayOfMonth,
      isActive: s.isActive,
      personActive: s.person.isActive,
    })),
  });
}

// ─── Excel ───────────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<BillingReport['periodCharges'][number]['status'], string> = {
  PAID: 'Pagado',
  PARTIAL: 'Abonado',
  UNPAID: 'Impago',
  CANCELLED: 'Anulado',
};

/** Fecha real de Excel para un día calendario (sin hora, sin corrimiento de huso). */
const excelDay = (iso: string) => isoToDueDate(iso);
const DAY_FORMAT = 'dd-mm-yyyy';

export function billingReportFilename(period: string, group: ReportGroupFilter | null = null): string {
  const slug = group
    ? `-${group.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40)}`
    : '';
  return `socios-y-cobros-${period}${slug}.xlsx`;
}

/**
 * Libro del informe: Resumen, Morosos, Deuda vencida, Cobros del mes, Pagos del
 * mes y Personas. Todo valor de texto escrito por la empresa pasa por `safeCell`
 * (nunca fórmulas) y los montos son números con formato CLP.
 */
export async function buildBillingReportWorkbook(report: BillingReport, companyName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Aether';
  wb.created = new Date();

  // Resumen
  const summary = wb.addWorksheet('Resumen');
  summary.columns = [{ width: 46 }, { width: 18 }, { width: 18 }, { width: 18 }];
  const title = summary.addRow([`Socios y Cobros — ${report.periodLabel}`]);
  title.font = { bold: true, size: 14, color: { argb: BRAND } };
  summary.addRow([safeCell(companyName)]);
  if (report.group) summary.addRow([safeCell(`Solo el grupo: ${report.group.name}`)]);
  summary.addRow([report.inProgress ? `Mes en curso: cifras al ${formatDay(report.cutoffIso)}` : `Cifras al cierre del mes (${formatDay(report.cutoffIso)})`]);
  summary.addRow([]);

  const section = (label: string, headers: string[] = []) => {
    const row = summary.addRow([label, ...headers]);
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
    });
  };
  const money = (label: string, value: number) => {
    const row = summary.addRow([label, value]);
    row.getCell(2).numFmt = CLP_FORMAT;
  };
  const s = report.summary;
  section('Resumen del mes', ['Monto']);
  money('Emitido (vencimientos del mes)', s.billed);
  money('Cobrado en el mes (pagos con fecha del mes)', s.collected);
  money('Ya vencido en el mes (al corte)', s.dueSoFar);
  money('De lo vencido, pagado al corte', s.collectedOfDue);
  summary.addRow(['Tasa de cobranza (pagado de lo ya vencido)', s.collectionRate === null ? 'Aún no vence nada' : `${s.collectionRate.toLocaleString('es-CL')} %`]);
  money('Pagos de deuda de meses anteriores', s.recoveredFromPrevious);
  money('Pagos adelantados (vencen después)', s.collectedInAdvance);
  money(`Anulado en el mes (${s.cancelledCharges} cobros)`, s.cancelled);
  money('Vencido e impago al corte', s.overdue);
  summary.addRow(['Personas morosas', s.debtors]);
  money('Por cobrar hasta fin de mes', s.pending);
  summary.addRow(['Personas activas (hoy)', s.activePeople]);
  summary.addRow(['Personas de baja (hoy)', s.inactivePeople]);
  summary.addRow(['Personas anotadas en el mes', s.newPeople]);
  summary.addRow(['Mensualidades activas (hoy)', s.activeSubscriptions]);
  money('Ingreso mensual recurrente (hoy)', s.monthlyRecurring);
  summary.addRow([]);

  section('Antigüedad de la deuda vencida', ['Monto', 'Cobros', 'Personas']);
  for (const b of report.aging) {
    const row = summary.addRow([b.label, b.amount, b.charges, b.people]);
    row.getCell(2).numFmt = CLP_FORMAT;
  }
  summary.addRow([]);

  section('Cobrado por medio de pago', ['Monto', 'Pagos']);
  if (report.byMethod.length === 0) summary.addRow(['Sin pagos en el mes']);
  for (const m of report.byMethod) {
    const row = summary.addRow([methodLabel(m.method), m.amount, m.payments]);
    row.getCell(2).numFmt = CLP_FORMAT;
  }
  summary.addRow([]);

  if (report.byGroup.length > 0) {
    section('Por grupo', ['Emitido', 'Cobrado en el mes', 'Vencido al corte']);
    for (const g of report.byGroup) {
      const row = summary.addRow([safeCell(`${g.name} (${g.activePeople} activas, ${g.debtors} morosas, cobranza ${g.collectionRate === null ? '—' : `${g.collectionRate.toLocaleString('es-CL')} %`})`), g.billed, g.collected, g.overdue]);
      for (const i of [2, 3, 4]) row.getCell(i).numFmt = CLP_FORMAT;
    }
    summary.addRow([]);
  }

  section('Por concepto (vencimientos del mes)', ['Emitido', 'Pagado al corte', 'Pendiente']);
  if (report.concepts.length === 0) summary.addRow(['Sin vencimientos en el mes']);
  for (const c of report.concepts) {
    const row = summary.addRow([safeCell(c.concept), c.billed, c.collected, c.pending]);
    for (const i of [2, 3, 4]) row.getCell(i).numFmt = CLP_FORMAT;
  }
  summary.addRow([]);

  section('Últimos 12 meses', ['Emitido', 'Cobrado en el mes', 'De lo emitido, pagado']);
  for (const m of report.series) {
    const row = summary.addRow([m.label, m.billed, m.collected, m.collectedOfBilled]);
    for (const i of [2, 3, 4]) row.getCell(i).numFmt = CLP_FORMAT;
  }
  summary.addRow([]);

  section('Proyección (lo que viene)', ['Esperado', 'Ya pagado', 'De mensualidades']);
  for (const p of report.projection) {
    const row = summary.addRow([p.label, p.expected, p.prepaid, p.fromSubscriptions]);
    for (const i of [2, 3, 4]) row.getCell(i).numFmt = CLP_FORMAT;
  }

  // Morosos
  const debtors = wb.addWorksheet('Morosos');
  debtors.columns = [
    { header: 'Persona', key: 'name', width: 32 },
    { header: 'Grupo', key: 'group', width: 18 },
    { header: 'RUT', key: 'rut', width: 14 },
    { header: 'Correo', key: 'email', width: 30 },
    { header: 'Teléfono', key: 'phone', width: 16 },
    { header: 'Vencido', key: 'overdue', width: 14, style: { numFmt: CLP_FORMAT } },
    { header: 'Cobros vencidos', key: 'charges', width: 10 },
    { header: 'Vencimiento más antiguo', key: 'oldest', width: 14, style: { numFmt: DAY_FORMAT } },
    { header: 'Días de atraso', key: 'days', width: 10 },
    { header: 'Estado', key: 'state', width: 10 },
  ];
  for (const d of report.debtors) {
    debtors.addRow({ name: safeCell(d.name), group: safeCell(d.groupName), rut: safeCell(d.rut), email: safeCell(d.email), phone: safeCell(d.phone), overdue: d.overdue, charges: d.overdueCharges, oldest: excelDay(d.oldestDueIso), days: d.daysLate, state: d.isActive ? 'Activa' : 'De baja' });
  }
  styleHeader(debtors);

  const chargeColumns: Array<Partial<ExcelJS.Column>> = [
    { header: 'Persona', key: 'person', width: 32 },
    { header: 'Concepto', key: 'concept', width: 28 },
    { header: 'Cuota', key: 'installment', width: 14 },
    { header: 'Vencimiento', key: 'due', width: 13, style: { numFmt: DAY_FORMAT } },
    { header: 'Monto', key: 'amount', width: 13, style: { numFmt: CLP_FORMAT } },
    { header: 'Pagado al corte', key: 'paid', width: 13, style: { numFmt: CLP_FORMAT } },
    { header: 'Pendiente al corte', key: 'pending', width: 13, style: { numFmt: CLP_FORMAT } },
    { header: 'Estado', key: 'status', width: 11 },
    { header: 'Días de atraso', key: 'days', width: 10 },
  ];
  const addChargeRows = (sheet: ExcelJS.Worksheet, rows: BillingReport['periodCharges']) => {
    for (const c of rows) {
      sheet.addRow({ person: safeCell(c.personName), concept: safeCell(c.concept), installment: c.installmentLabel ?? '', due: excelDay(c.dueIso), amount: c.amount, paid: c.paidAtCutoff, pending: c.pendingAtCutoff, status: STATUS_LABELS[c.status], days: c.daysLate || '' });
    }
    styleHeader(sheet);
  };

  const overdue = wb.addWorksheet('Deuda vencida');
  overdue.columns = chargeColumns;
  addChargeRows(overdue, report.overdueCharges);

  const charges = wb.addWorksheet('Cobros del mes');
  charges.columns = chargeColumns;
  addChargeRows(charges, report.periodCharges);

  // Pagos del mes
  const payments = wb.addWorksheet('Pagos del mes');
  payments.columns = [
    { header: 'Fecha de pago', key: 'paidOn', width: 13, style: { numFmt: DAY_FORMAT } },
    { header: 'Persona', key: 'person', width: 32 },
    { header: 'Concepto', key: 'concept', width: 28 },
    { header: 'Cuota', key: 'installment', width: 14 },
    { header: 'Medio', key: 'method', width: 18 },
    { header: 'Monto', key: 'amount', width: 13, style: { numFmt: CLP_FORMAT } },
  ];
  for (const p of report.periodPayments) {
    payments.addRow({ paidOn: excelDay(p.paidOnIso), person: safeCell(p.personName), concept: safeCell(p.concept), installment: p.installmentLabel ?? '', method: methodLabel(p.method), amount: p.amount });
  }
  styleHeader(payments);

  // Personas
  const people = wb.addWorksheet('Personas');
  people.columns = [
    { header: 'Persona', key: 'name', width: 32 },
    { header: 'Grupo', key: 'group', width: 18 },
    { header: 'RUT', key: 'rut', width: 14 },
    { header: 'Correo', key: 'email', width: 30 },
    { header: 'Teléfono', key: 'phone', width: 16 },
    { header: 'Estado (hoy)', key: 'state', width: 11 },
    { header: 'Anotada el', key: 'created', width: 13, style: { numFmt: DAY_FORMAT } },
    { header: 'Mensualidad (hoy)', key: 'monthly', width: 14, style: { numFmt: CLP_FORMAT } },
    { header: 'Emitido en el mes', key: 'billed', width: 14, style: { numFmt: CLP_FORMAT } },
    { header: 'Pagó en el mes', key: 'paid', width: 14, style: { numFmt: CLP_FORMAT } },
    { header: 'Vencido al corte', key: 'overdue', width: 14, style: { numFmt: CLP_FORMAT } },
    { header: 'Por cobrar hasta fin de mes', key: 'pending', width: 16, style: { numFmt: CLP_FORMAT } },
  ];
  for (const p of report.people) {
    people.addRow({ name: safeCell(p.name), group: safeCell(p.groupName), rut: safeCell(p.rut), email: safeCell(p.email), phone: safeCell(p.phone), state: p.isActive ? 'Activa' : 'De baja', created: excelDay(p.createdIso), monthly: p.monthlyAmount, billed: p.billedInPeriod, paid: p.paidInPeriod, overdue: p.overdue, pending: p.pending });
  }
  styleHeader(people);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

const formatDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

// ─── Informe mensual automático ──────────────────────────────────────────────

/** Correos de quienes pueden ver el módulo en esta empresa (por su cuenta propia o por acceso multiempresa). */
async function reportRecipients(companyId: string, features: ReturnType<typeof toFeatureFlags>): Promise<string[]> {
  const [users, memberships] = await Promise.all([
    prisma.user.findMany({ where: { companyId, isActive: true }, select: { email: true, role: true, customRole: { select: { permissions: true } } } }),
    prisma.companyMembership.findMany({
      where: { companyId, user: { isActive: true } },
      select: { role: true, customRole: { select: { permissions: true } }, user: { select: { email: true } } },
    }),
  ]);
  const canRead = (role: (typeof users)[number]['role'], customRolePermissions: string[] | null) =>
    resolvePermissions({ role, customRolePermissions, features }).includes('memberbilling:read');
  const emails = new Set<string>();
  for (const u of users) if (canRead(u.role, u.customRole?.permissions ?? null)) emails.add(u.email.toLowerCase());
  for (const m of memberships) if (canRead(m.role, m.customRole?.permissions ?? null)) emails.add(m.user.email.toLowerCase());
  return [...emails];
}

/**
 * Reserva el informe de `period` para la empresa: solo una corrida lo envía.
 * Devuelve el período que había antes (para liberar la reserva si el envío
 * falla) o `false` si ya estaba enviado o lo tomó otra corrida.
 */
async function claimMonthlyReport(companyId: string, period: string): Promise<{ previous: string | null } | false> {
  const settings = await prisma.billingSettings.findUnique({ where: { companyId }, select: { monthlyReportEnabled: true, lastMonthlyReport: true } });
  if (!settings) {
    try {
      await prisma.billingSettings.create({ data: { companyId, lastMonthlyReport: period } });
      return { previous: null };
    } catch (error) {
      if (isUniqueConstraintError(error)) return false;
      throw error;
    }
  }
  if (!settings.monthlyReportEnabled || settings.lastMonthlyReport === period) return false;
  const claimed = await prisma.billingSettings.updateMany({
    where: { companyId, monthlyReportEnabled: true, lastMonthlyReport: settings.lastMonthlyReport },
    data: { lastMonthlyReport: period },
  });
  return claimed.count === 1 ? { previous: settings.lastMonthlyReport } : false;
}

/**
 * Corre a diario durante los primeros días del mes (`vercel.json`): por cada
 * empresa con Socios y Cobros y el informe encendido, envía el informe del mes
 * anterior con el Excel adjunto. Si una corrida falla, la del día siguiente lo
 * reintenta; la reserva en `BillingSettings.lastMonthlyReport` evita enviarlo dos veces.
 */
export async function runMonthlyBillingReportCron(now: Date = new Date()): Promise<{ processedCompanies: number; reportsSent: number; emailsSent: number }> {
  const period = previousPeriod(todayIso(now));
  const companies = await prisma.company.findMany({
    where: {
      status: { in: [...OPERATIONAL_STATUSES] },
      features: { hasMemberBilling: true },
      // Sin personas anotadas no hay nada que informar.
      billingPeople: { some: {} },
      OR: [{ billingSettings: null }, { billingSettings: { monthlyReportEnabled: true, OR: [{ lastMonthlyReport: null }, { lastMonthlyReport: { not: period } }] } }],
    },
    select: { id: true, businessName: true, features: true },
  });

  let processedCompanies = 0;
  let reportsSent = 0;
  let emailsSent = 0;
  for (const company of companies) {
    try {
      const recipients = await reportRecipients(company.id, toFeatureFlags(company.features));
      if (recipients.length === 0) {
        processedCompanies++;
        continue;
      }
      const claim = await claimMonthlyReport(company.id, period);
      if (!claim) {
        processedCompanies++;
        continue;
      }

      let delivered = 0;
      try {
        const report = await loadBillingReport(company.id, period, now);
        const buffer = await buildBillingReportWorkbook(report, company.businessName);
        const mail = buildMemberBillingReportEmail({
          companyName: company.businessName,
          periodLabel: report.periodLabel,
          billed: formatCurrency(report.summary.billed),
          collected: formatCurrency(report.summary.collected),
          collectionRate: report.summary.collectionRate === null ? null : `${report.summary.collectionRate.toLocaleString('es-CL')} %`,
          overdue: formatCurrency(report.summary.overdue),
          debtors: report.summary.debtors,
          expectedNextMonth: report.projection[0] ? formatCurrency(report.projection[0].expected) : null,
          dashboardUrl: `${getAppUrl()}/dashboard/member-billing/reports?mes=${period}`,
        });
        for (const to of recipients) {
          const delivery = await sendEmail({
            to,
            companyId: company.id,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            attachments: [{ filename: billingReportFilename(period), content: buffer, contentType: XLSX_CONTENT_TYPE }],
          });
          if (delivery.status !== 'failed') delivered++;
        }
      } finally {
        // Nadie lo recibió: se libera la reserva para que la próxima corrida reintente.
        if (delivered === 0) {
          await prisma.billingSettings.updateMany({ where: { companyId: company.id, lastMonthlyReport: period }, data: { lastMonthlyReport: claim.previous } });
        }
      }

      if (delivered > 0) {
        reportsSent++;
        emailsSent += delivered;
        await createAuditLog({
          companyId: company.id,
          userEmail: 'socios-cobros-informe-mensual',
          action: 'EXPORT',
          entity: 'BillingReport',
          entityId: period,
          metadata: { period, recipientCount: recipients.length, delivered },
        });
      }
      processedCompanies++;
    } catch (error) {
      captureException(error, { module: 'socios-cobros', companyId: company.id, extra: { reason: 'informe-mensual', period } });
    }
  }
  return { processedCompanies, reportsSent, emailsSent };
}
