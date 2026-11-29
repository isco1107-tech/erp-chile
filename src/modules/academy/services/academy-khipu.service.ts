import 'server-only';

import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { getAppUrl } from '@/lib/email/mailer';
import { captureException } from '@/lib/observability';
import { academyPaymentPath } from '@/lib/academy/payments';
import { isEnrollmentPeriod } from '@/lib/academy/billing';
import { createKhipuPayment, getKhipuPayment } from '@/lib/payments/khipu';
import { decryptPaymentCredential } from '@/lib/payments/crypto';
import { evaluateKhipuPayment, ONLINE_PAYMENT_TTL_MINUTES } from '@/modules/payment-plans/online-payment-calc';
import { AcademyError } from './academy.service';
import { lockAcademyPaymentStudent } from './academy-payment-lock';
import { findPaymentStudent, getPendingCharge, recordVerifiedAcademyPayment, withPaymentStudent } from './academy-payment.service';

const EXPIRY_GRACE_MS = 15 * 60_000;
const KHIPU_NOTIFY_PATH = '/api/public/installments/khipu/notify';

export async function startAcademyKhipuPayment(token: string, period: string, payerEmail: string): Promise<string> {
  const setup = await withPaymentStudent(token, async (tx, student) => {
    const { pending, amount } = await getPendingCharge(tx, student, period);
    if (pending?.method === 'KHIPU' && pending.providerCheckoutUrl) return { checkoutUrl: pending.providerCheckoutUrl } as const;
    if (pending) throw new AcademyError('Ya hay un pago pendiente de confirmación para este cobro');
    const credential = student.company.settings?.khipuApiCredential;
    if (!credential) throw new AcademyError('El pago en línea no está disponible');
    if (!amount) throw new AcademyError('La cuota todavía no tiene monto');
    const expiresAt = new Date(Date.now() + ONLINE_PAYMENT_TTL_MINUTES * 60_000);
    const attempt = await tx.academyPaymentAttempt.create({
      data: { studentId: student.id, period, amount, method: 'KHIPU', expiresAt },
      select: { id: true },
    });
    return { id: attempt.id, amount, expiresAt, credential, payerName: student.fullName };
  });
  if ('checkoutUrl' in setup && setup.checkoutUrl) return setup.checkoutUrl;
  if (!setup.id) throw new AcademyError('No se pudo preparar el cobro');

  const base = getAppUrl();
  const returnUrl = new URL(academyPaymentPath(token), base);
  returnUrl.searchParams.set('mes', period);
  try {
    const created = await createKhipuPayment(decryptPaymentCredential(setup.credential), {
      subject: isEnrollmentPeriod(period) ? 'Inscripción de Academia' : 'Mensualidad de Academia · ' + period,
      amount: setup.amount,
      transactionId: setup.id,
      returnUrl: returnUrl.href,
      cancelUrl: returnUrl.href,
      notifyUrl: new URL(KHIPU_NOTIFY_PATH, base).href,
      expiresAt: setup.expiresAt,
      payerName: setup.payerName,
      payerEmail,
    });
    const checkout = new URL(created.paymentUrl);
    if (checkout.protocol !== 'https:') throw new Error('Khipu devolvió una URL de pago inválida');
    const stored = await prisma.academyPaymentAttempt.updateMany({
      where: { id: setup.id, status: 'PENDING' },
      data: { providerPaymentId: created.paymentId, providerCheckoutUrl: checkout.href },
    });
    if (!stored.count) throw new Error('El cobro ya no está disponible');
    return checkout.href;
  } catch (error) {
    // El enlace solo se entrega después de guardar el ID de Khipu.
    await prisma.academyPaymentAttempt.updateMany({
      where: { id: setup.id, status: 'PENDING', providerPaymentId: null },
      data: { status: 'EXPIRED' },
    });
    captureException(error, { module: 'academia', extra: { action: 'createKhipuPayment', attemptId: setup.id } });
    throw new AcademyError('No pudimos iniciar el pago en Khipu. Intenta nuevamente');
  }
}

const gatewayAttemptSelect = {
  id: true, studentId: true, status: true, period: true, amount: true, expiresAt: true, providerPaymentId: true,
  student: {
    select: {
      id: true, companyId: true, fullName: true, rut: true,
      company: { select: { settings: { select: { khipuApiCredential: true } } } },
    },
  },
} as const;

async function syncAcademyKhipuPayment(where: { providerPaymentId: string } | { studentId: string; period: string }) {
  const attempt = await prisma.academyPaymentAttempt.findFirst({
    where: { ...where, method: 'KHIPU', ...('providerPaymentId' in where ? {} : { status: 'PENDING' }) },
    select: gatewayAttemptSelect,
  });
  if (!attempt) return false;
  if (attempt.status !== 'PENDING') return true;
  const credential = attempt.student.company.settings?.khipuApiCredential;
  if (attempt.providerPaymentId && !credential) throw new AcademyError('Pide a la academia que revise este pago');
  const provider = attempt.providerPaymentId && credential
    ? await getKhipuPayment(decryptPaymentCredential(credential), attempt.providerPaymentId)
    : null;
  const stale = Boolean(attempt.expiresAt && attempt.expiresAt.getTime() + EXPIRY_GRACE_MS <= Date.now());
  const match = !provider || (
    provider.payment_id === attempt.providerPaymentId &&
    provider.transaction_id === attempt.id &&
    provider.currency === 'CLP' &&
    Number(provider.amount) === attempt.amount
  );
  if (!match) throw new Error('Khipu devolvió un cobro que no coincide con el cobro');
  const outcome = provider ? evaluateKhipuPayment(provider, attempt).outcome : 'PENDING';
  const canExpire = stale && (!provider || provider.status === 'pending');
  if (outcome !== 'PAID' && outcome !== 'FAILED' && !canExpire) return true;

  await prisma.$transaction(async (tx) => {
    if (!(await lockAcademyPaymentStudent(tx, attempt.student.companyId, attempt.studentId))) return;
    const claimed = await tx.academyPaymentAttempt.updateMany({
      where: { id: attempt.id, status: 'PENDING', providerPaymentId: attempt.providerPaymentId },
      data: { status: outcome === 'PAID' ? 'PAID' : 'EXPIRED', reviewedAt: new Date() },
    });
    if (claimed.count && outcome === 'PAID') await recordVerifiedAcademyPayment(tx, attempt.student, { ...attempt, method: 'KHIPU' });
  }, LOCKING_TX_OPTIONS);
  return true;
}

export async function handleAcademyKhipuNotification(providerPaymentId: string): Promise<boolean> {
  return syncAcademyKhipuPayment({ providerPaymentId });
}

export async function refreshAcademyKhipuPayment(token: string, period: string): Promise<void> {
  const student = await findPaymentStudent(token);
  if (!student) throw new AcademyError('Este enlace de pago no está disponible');
  await syncAcademyKhipuPayment({ studentId: student.id, period });
}
