import { createHash } from 'node:crypto';
import { after } from 'next/server';
import { z } from 'zod';
import { ACADEMY_PAYMENT_TOKEN_PATTERN, ACADEMY_RECEIPT_MAX_BYTES } from '@/lib/academy/payments';
import { notifyCompany } from '@/lib/notifications/company-notification';
import { captureException } from '@/lib/observability';
import { checkLayeredRateLimit } from '@/lib/security/durable-rate-limit';
import { sniffCertificateType } from '@/lib/security/file-signature';
import { jsonError, jsonOk, limitByIp } from '@/modules/ecommerce/public-api';
import { chargePeriodSchema } from '@/modules/academy/schema';
import { AcademyError } from '@/modules/academy/services/academy.service';
import { findPaymentStudent, submitAcademyTransfer } from '@/modules/academy/services/academy-payment.service';
import { refreshAcademyKhipuPayment, startAcademyKhipuPayment } from '@/modules/academy/services/academy-khipu.service';

const MAX_BODY_BYTES = ACADEMY_RECEIPT_MAX_BYTES + 32 * 1024;
const ipLimit = { prefix: 'academy-payments-ip', limit: 60, windowMs: 15 * 60_000 };
const linkLimit = { prefix: 'academy-payments-link', limit: 20, windowMs: 15 * 60_000 };
const emailSchema = z.email('Ingresa un correo válido').max(120);

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!ACADEMY_PAYMENT_TOKEN_PATTERN.test(token)) return jsonError('Este enlace de pago no está disponible', 404);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return jsonError('El comprobante debe pesar hasta 4 MB', 413);

  try {
    const limited = await limitByIp(req, ipLimit);
    if (limited) return limited;
    if (!(await findPaymentStudent(token))) return jsonError('Este enlace de pago no está disponible', 404);
    const link = await checkLayeredRateLimit(createHash('sha256').update(token).digest('hex'), linkLimit);
    if (!link.allowed) return jsonError('Espera unos minutos antes de intentarlo nuevamente', 429);

    const form = await req.formData().catch(() => null);
    if (!form) return jsonError('No pudimos leer el formulario', 400);
    const period = chargePeriodSchema.safeParse(form.get('period'));
    if (!period.success) return jsonError('Elige un mes o la inscripción', 400);
    const action = form.get('action');
    if (action === 'sync') {
      await refreshAcademyKhipuPayment(token, period.data);
      return jsonOk(null);
    }
    if (action === 'online') {
      const email = emailSchema.safeParse(form.get('email')?.toString().trim());
      if (!email.success) return jsonError('Ingresa un correo válido', 400);
      return jsonOk({ checkoutUrl: await startAcademyKhipuPayment(token, period.data, email.data) });
    }
    if (action !== 'transfer') return jsonError('Elige cómo quieres pagar', 400);

    const file = form.get('receipt');
    if (!(file instanceof File) || !file.size) return jsonError('Adjunta el comprobante de transferencia', 400);
    if (file.size > ACADEMY_RECEIPT_MAX_BYTES) return jsonError('El comprobante debe pesar hasta 4 MB', 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const contentType = sniffCertificateType(bytes);
    if (!contentType) return jsonError('Adjunta un comprobante en PDF, JPG, PNG o WebP', 400);

    const result = await submitAcademyTransfer(token, period.data, bytes, contentType);
    after(async () => {
      try {
        await notifyCompany(result.companyId, {
          severity: 'INFO',
          title: 'Comprobante de mensualidad por verificar',
          message: 'Revisa la transferencia en Academia → Mensualidades.',
          href: '/dashboard/academy?tab=mensualidades',
        });
      } catch (error) {
        captureException(error, { module: 'academia', companyId: result.companyId, extra: { action: 'notifyAcademyTransfer' } });
      }
    });
    return jsonOk(null, 201);
  } catch (error) {
    if (error instanceof AcademyError) return jsonError(error.message, 409);
    captureException(error, { module: 'academia', extra: { action: 'submitAcademyPayment' } });
    return jsonError('No pudimos completar la solicitud. Intenta nuevamente', 500);
  }
}
