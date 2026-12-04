'use server';

import { createHash, randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { sendEmail } from '@/lib/email/mailer';
import { escapeHtml } from '@/lib/email/templates';
import { confirmBrevoSenderCode, prepareCompanySender } from '@/lib/integrations/brevo';
import { decryptIntegrationCredential, encryptIntegrationCredential } from '@/lib/integrations/crypto';
import { brevoConfigSchema } from '@/lib/integrations/schema';
import { captureException } from '@/lib/observability';
import { prisma } from '@/lib/prisma';
import { checkLayeredRateLimit } from '@/lib/security/durable-rate-limit';

const settingsPath = '/dashboard/settings/company';
const windowMs = 15 * 60 * 1000;

interface Challenge {
  email: string;
  senderId: number;
  keyFingerprint: string;
  localCode: string | null;
  expiresAt: number;
}

type Result = { state: 'saved' | 'pending'; email: string } | { state: 'error'; message: string };

function failure(error: unknown): Result {
  const auth = authErrorMessage(error);
  if (auth) return { state: 'error', message: auth };
  captureException(error, { module: 'company-sender' });
  return { state: 'error', message: 'No se pudo configurar el remitente. Vuelve a intentarlo.' };
}

function resolveKey(credential: string | null | undefined) {
  return credential ? decryptIntegrationCredential(credential) : process.env.BREVO_API_KEY;
}

function fingerprint(key: string) {
  return createHash('sha256').update(key).digest('hex');
}

export async function requestCompanySender(address: string): Promise<Result> {
  try {
    const session = await requireAuthWithPermission('settings:company');
    const where = { companyId: session.companyId };
    if (address === '') {
      await prisma.companySettings.updateMany({ where, data: { companySenderEmail: null, companySenderChallengeCredential: null } });
      revalidatePath(settingsPath);
      return { state: 'saved', email: '' };
    }
    const parsed = brevoConfigSchema.shape.fromAddress.safeParse(address);
    if (!parsed.success) return { state: 'error', message: 'Escribe una dirección de correo válida.' };
    const email = parsed.data;
    const settings = await prisma.companySettings.findUnique({ where, select: {
      brevoApiCredential: true, companySenderEmail: true,
    } });
    if (settings?.companySenderEmail === email) {
      await prisma.companySettings.updateMany({ where: { ...where, companySenderEmail: email }, data: { companySenderChallengeCredential: null } });
      return { state: 'saved', email };
    }
    const key = resolveKey(settings?.brevoApiCredential);
    if (!key) return { state: 'error', message: 'Pide al soporte de Aether que habilite el envío de correo por Brevo.' };
    const limit = { prefix: 'company-sender-request', windowMs, limit: 5 };
    if (!(await checkLayeredRateLimit(session.companyId, limit)).allowed ||
        !(await checkLayeredRateLimit(email, { ...limit, prefix: 'company-sender-mailbox' })).allowed) {
      return { state: 'error', message: 'Espera 15 minutos antes de solicitar otro código.' };
    }
    const sender = await prepareCompanySender(key, email, session.companyName);
    // Solo una cuenta privada ya conectada demuestra autoridad sobre sus remitentes activos.
    if (sender.active && settings?.brevoApiCredential) {
      const saved = await prisma.companySettings.updateMany({ where: { ...where, brevoApiCredential: settings.brevoApiCredential },
        data: { companySenderEmail: email, companySenderChallengeCredential: null } });
      if (!saved.count) return { state: 'error', message: 'La cuenta de correo cambió. Vuelve a guardar.' };
      revalidatePath(settingsPath);
      return { state: 'saved', email };
    }
    const localCode = sender.active ? String(randomInt(100000, 1000000)) : null;
    const challenge: Challenge = { email, senderId: sender.id, keyFingerprint: fingerprint(key), localCode, expiresAt: Date.now() + windowMs };
    const data = { companySenderChallengeCredential: encryptIntegrationCredential(JSON.stringify(challenge)) };
    await prisma.companySettings.upsert({ where, update: data, create: { ...where, ...data } });
    if (localCode) {
      const text = `Código de Aether: ${localCode}. Confirma este código solo si autorizas a ${session.companyName} a enviar correos desde ${email}. Vence en 15 minutos.`;
      const result = await sendEmail({ to: email, subject: 'Confirma el remitente de tu empresa en Aether', text, html: `<p>${escapeHtml(text)}</p>` });
      if (result.status !== 'sent') return { state: 'error', message: 'No se pudo enviar el código. Vuelve a guardar el correo.' };
    }
    return { state: 'pending', email };
  } catch (error) {
    return failure(error);
  }
}

export async function confirmCompanySender(address: string, code: string): Promise<Result> {
  try {
    const { companyId } = await requireAuthWithPermission('settings:company');
    const where = { companyId };
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return { state: 'error', message: 'Escribe el código de seis dígitos.' };
    const limit = await checkLayeredRateLimit(companyId, { prefix: 'company-sender-confirm', windowMs, limit: 10 });
    if (!limit.allowed) return { state: 'error', message: 'Demasiados intentos. Intenta en 15 minutos.' };
    const settings = await prisma.companySettings.findUnique({ where, select: { brevoApiCredential: true, companySenderChallengeCredential: true } });
    const stored = settings?.companySenderChallengeCredential;
    const expired: Result = { state: 'error', message: 'La solicitud cambió o venció. Vuelve a guardar el correo.' };
    if (!stored) return expired;
    const challenge: Challenge = JSON.parse(decryptIntegrationCredential(stored));
    const key = resolveKey(settings.brevoApiCredential);
    if (challenge.email !== address || challenge.expiresAt <= Date.now() || !key || fingerprint(key) !== challenge.keyFingerprint) return expired;
    const valid = challenge.localCode !== null
      ? code === challenge.localCode
      : await confirmBrevoSenderCode(key, challenge.senderId, code);
    if (!valid) return { state: 'error', message: 'El código es incorrecto o venció.' };
    const saved = await prisma.companySettings.updateMany({
      where: { ...where, companySenderChallengeCredential: stored, brevoApiCredential: settings.brevoApiCredential },
      data: { companySenderEmail: address, companySenderChallengeCredential: null },
    });
    if (!saved.count) return expired;
    revalidatePath(settingsPath);
    return { state: 'saved', email: address };
  } catch (error) {
    return failure(error);
  }
}
