import 'server-only';

import { randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { getAppUrl } from '@/lib/email/mailer';
import { ENROLLMENT_PERIOD, isEnrollmentPeriod, monthKey, monthsBetween } from '@/lib/academy/billing';
import { santiagoIsoDay } from '@/lib/academy/check-in';
import { ACADEMY_PAYMENT_TOKEN_PATTERN, academyPaymentPath } from '@/lib/academy/payments';
import { emergencyContactSchema } from '../schema';
import { AcademyError } from './academy.service';
import { lockAcademyPaymentStudent } from './academy-payment-lock';

const portalStudentSelect = {
  id: true,
  companyId: true,
  fullName: true,
  startMonth: true,
  emergencyContactName: true,
  emergencyContactPhone: true,
  group: { select: { monthlyFee: true, enrollmentFee: true } },
  company: {
    select: {
      businessName: true,
      status: true,
      features: { select: { hasAcademy: true } },
      settings: { select: { bankTransferInfo: true, academyBankTransferInfo: true, khipuApiCredential: true } },
    },
  },
} satisfies Prisma.AcademyStudentSelect;

type PortalStudent = Prisma.AcademyStudentGetPayload<{ select: typeof portalStudentSelect }>;

export async function findPaymentStudent(token: string, db: Prisma.TransactionClient = prisma): Promise<PortalStudent | null> {
  if (!ACADEMY_PAYMENT_TOKEN_PATTERN.test(token)) return null;
  const student = await db.academyStudent.findFirst({ where: { paymentPortalToken: token, isActive: true }, select: portalStudentSelect });
  if (!student || !student.company.features?.hasAcademy || !emergencyContactSchema.safeParse(student).success) return null;
  return student.company.status === 'ACTIVE' || student.company.status === 'TRIAL' ? student : null;
}

export async function getOrCreateAcademyPaymentLink(companyId: string, studentId: string): Promise<string> {
  const student = await prisma.academyStudent.findFirst({
    where: { id: studentId, companyId, isActive: true },
    select: { paymentPortalToken: true, emergencyContactName: true, emergencyContactPhone: true },
  });
  if (!student) throw new AcademyError('La alumna activa no existe');
  if (!emergencyContactSchema.safeParse(student).success) throw new AcademyError('Completa el contacto de emergencia en la ficha de la alumna');
  const token = student.paymentPortalToken ?? randomBytes(32).toString('hex');
  if (!student.paymentPortalToken) {
    const result = await prisma.academyStudent.updateMany({ where: { id: studentId, companyId, isActive: true, paymentPortalToken: null }, data: { paymentPortalToken: token } });
    if (!result.count) {
      const concurrent = await prisma.academyStudent.findFirst({ where: { id: studentId, companyId }, select: { paymentPortalToken: true } });
      if (!concurrent?.paymentPortalToken) throw new AcademyError('La ficha de la alumna cambió. Vuelve a intentarlo');
      return new URL(academyPaymentPath(concurrent.paymentPortalToken), getAppUrl()).href;
    }
  }
  return new URL(academyPaymentPath(token), getAppUrl()).href;
}

const paymentAttemptSummary = {
  id: true,
  period: true,
  amount: true,
  status: true,
  method: true,
  providerCheckoutUrl: true,
  reviewNote: true,
} satisfies Prisma.AcademyPaymentAttemptSelect;

function transferInfo(settings: { academyBankTransferInfo?: string | null; bankTransferInfo?: string | null } | null | undefined): string | null {
  return settings?.academyBankTransferInfo?.trim() || settings?.bankTransferInfo?.trim() || null;
}

export async function getAcademyPaymentSettings(companyId: string) {
  const settings = await prisma.companySettings.findUnique({
    where: { companyId },
    select: { bankTransferInfo: true, academyBankTransferInfo: true, khipuApiCredential: true },
  });
  return {
    academyBankTransferInfo: settings?.academyBankTransferInfo ?? '',
    defaultBankTransferInfo: settings?.bankTransferInfo?.trim() || null,
    khipuEnabled: Boolean(settings?.khipuApiCredential),
  };
}

export type AcademyPaymentSettings = Awaited<ReturnType<typeof getAcademyPaymentSettings>>;

export async function saveAcademyBankTransferInfo(companyId: string, value: string): Promise<void> {
  const academyBankTransferInfo = value || null;
  await prisma.companySettings.upsert({
    where: { companyId },
    update: { academyBankTransferInfo },
    create: { companyId, academyBankTransferInfo },
  });
}

export async function getAcademyPaymentPortal(student: PortalStudent, now = new Date()) {
  const periods = monthsBetween(monthKey(student.startMonth), santiagoIsoDay(now).slice(0, 7)).reverse();
  const [payments, attempts] = await Promise.all([
    prisma.academyMonthlyPayment.findMany({ where: { studentId: student.id, companyId: student.companyId }, select: { period: true, amount: true } }),
    prisma.academyPaymentAttempt.findMany({
      where: { studentId: student.id, OR: [{ method: 'TRANSFER' }, { status: 'PENDING' }] },
      select: paymentAttemptSummary,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  ]);
  const paidByPeriod = new Map(payments.map((payment) => [payment.period, payment.amount]));
  const latestByPeriod = new Map<string, (typeof attempts)[number]>();
  for (const attempt of attempts) {
    if (!latestByPeriod.has(attempt.period)) latestByPeriod.set(attempt.period, attempt);
  }
  const settings = student.company.settings;
  // La inscripción va primero (es lo primero que se debe) y solo si el grupo la
  // tiene o ya está pagada, para que quede en el historial.
  const enrollmentFee = student.group?.enrollmentFee ?? null;
  const charges = enrollmentFee || paidByPeriod.has(ENROLLMENT_PERIOD) ? [ENROLLMENT_PERIOD, ...periods] : periods;
  return {
    companyName: student.company.businessName,
    online: Boolean(settings?.khipuApiCredential),
    bankTransferInfo: settings?.khipuApiCredential ? null : transferInfo(settings),
    periods: charges.map((period) => {
      const attempt = latestByPeriod.get(period);
      return {
        period,
        amount: (isEnrollmentPeriod(period) ? enrollmentFee : student.group?.monthlyFee) ?? null,
        paidAmount: paidByPeriod.get(period) ?? null,
        pending: attempt?.status === 'PENDING' ? attempt.method : null,
        checkoutUrl: attempt?.status === 'PENDING' ? attempt.providerCheckoutUrl : null,
        reviewNote: attempt?.status === 'REJECTED' ? attempt.reviewNote : null,
      };
    }),
  };
}

export type AcademyPaymentPortal = Awaited<ReturnType<typeof getAcademyPaymentPortal>>;

export async function withPaymentStudent<T>(token: string, run: (tx: Prisma.TransactionClient, student: PortalStudent) => Promise<T>): Promise<T> {
  const owner = await findPaymentStudent(token);
  if (!owner) throw new AcademyError('Este enlace de pago no está disponible');
  return prisma.$transaction(async (tx) => {
    await lockAcademyPaymentStudent(tx, owner.companyId, owner.id);
    const student = await findPaymentStudent(token, tx);
    if (!student || student.id !== owner.id) throw new AcademyError('Este enlace de pago no está disponible');
    return run(tx, student);
  }, LOCKING_TX_OPTIONS);
}

export async function getPendingCharge(tx: Prisma.TransactionClient, student: PortalStudent, period: string) {
  const enrollment = isEnrollmentPeriod(period);
  if (!enrollment && (period < monthKey(student.startMonth) || period > santiagoIsoDay(new Date()).slice(0, 7))) {
    throw new AcademyError('Elige un mes con cuota pendiente');
  }
  const paid = await tx.academyMonthlyPayment.findUnique({
    where: { studentId_period: { studentId: student.id, period } },
    select: { id: true },
  });
  if (paid) throw new AcademyError('Esta cuota ya está pagada');
  const pending = await tx.academyPaymentAttempt.findFirst({
    where: { studentId: student.id, period, status: 'PENDING' },
    select: { id: true, method: true, providerCheckoutUrl: true },
  });
  const amount = enrollment ? student.group?.enrollmentFee : student.group?.monthlyFee;
  if (!pending && !amount) throw new AcademyError(enrollment ? 'Pide a la academia que configure el valor de la inscripción' : 'Pide a la academia que configure el monto de la mensualidad');
  return { pending, amount };
}

export async function submitAcademyTransfer(token: string, period: string, receipt: Uint8Array<ArrayBuffer>, receiptContentType: string) {
  return withPaymentStudent(token, async (tx, student) => {
    const settings = student.company.settings;
    if (settings?.khipuApiCredential || !transferInfo(settings)) throw new AcademyError('El pago por transferencia no está disponible');
    const { pending, amount } = await getPendingCharge(tx, student, period);
    if (pending) throw new AcademyError('Ya hay un pago pendiente de confirmación para este cobro');
    if (!amount) throw new AcademyError('La cuota todavía no tiene monto');
    const attempt = await tx.academyPaymentAttempt.create({
      data: { studentId: student.id, period, amount, method: 'TRANSFER', receipt, receiptContentType },
      select: { id: true },
    });
    return { id: attempt.id, companyId: student.companyId };
  });
}

export async function listAcademyTransfers(companyId: string) {
  const rows = await prisma.academyPaymentAttempt.findMany({
    where: { method: 'TRANSFER', status: 'PENDING', student: { companyId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true, period: true, amount: true,
      student: { select: { fullName: true, group: { select: { name: true } } } },
    },
  });
  return rows.map(({ student, ...transfer }) => ({ ...transfer, studentName: student.fullName, groupName: student.group?.name ?? null }));
}

export type AcademyTransferRow = Awaited<ReturnType<typeof listAcademyTransfers>>[number];

export async function getAcademyReceipt(companyId: string, id: string) {
  return prisma.academyPaymentAttempt.findFirst({
    where: { id, method: 'TRANSFER', student: { companyId } },
    select: { receipt: true, receiptContentType: true },
  });
}

export async function recordVerifiedAcademyPayment(
  tx: Prisma.TransactionClient,
  student: { id: string; companyId: string; fullName: string; rut: string },
  attempt: { period: string; amount: number; method: 'TRANSFER' | 'KHIPU' },
): Promise<void> {
  await tx.academyMonthlyPayment.createMany({
    data: [{
      companyId: student.companyId,
      studentId: student.id,
      studentName: student.fullName,
      studentRut: student.rut,
      period: attempt.period,
      amount: attempt.amount,
      note: attempt.method === 'TRANSFER' ? 'Transferencia verificada' : 'Pago confirmado por Khipu',
    }],
    skipDuplicates: true,
  });
}

export async function reviewAcademyTransfer(companyId: string, userId: string, id: string, approve: boolean, note?: string) {
  const owner = await prisma.academyPaymentAttempt.findFirst({
    where: { id, method: 'TRANSFER', student: { companyId } },
    select: { studentId: true },
  });
  if (!owner) throw new AcademyError('El comprobante no existe');
  return prisma.$transaction(async (tx) => {
    await lockAcademyPaymentStudent(tx, companyId, owner.studentId);
    const attempt = await tx.academyPaymentAttempt.findFirst({
      where: { id, method: 'TRANSFER', student: { companyId } },
      select: {
        status: true, period: true, amount: true, method: true,
        student: { select: { id: true, companyId: true, fullName: true, rut: true } },
      },
    });
    if (!attempt || attempt.status !== 'PENDING') throw new AcademyError('El comprobante ya fue revisado o no existe');
    if (approve) await recordVerifiedAcademyPayment(tx, attempt.student, attempt);
    await tx.academyPaymentAttempt.update({
      where: { id },
      data: {
        status: approve ? 'PAID' : 'REJECTED',
        reviewedAt: new Date(),
        reviewedById: userId,
        reviewNote: approve ? null : note,
      },
      select: { id: true },
    });
    return { period: attempt.period, amount: attempt.amount };
  }, LOCKING_TX_OPTIONS);
}
