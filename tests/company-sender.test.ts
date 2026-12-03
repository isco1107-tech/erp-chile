import { requestCompanySender, confirmCompanySender } from '@/lib/actions/company-sender';
import { getCompanyEmailConfig } from '@/lib/integrations/company-integrations';
import { sendEmail } from '@/lib/email/mailer';
import { prisma } from '@/lib/prisma';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/prisma', () => ({ prisma: { companySettings: { findUnique: jest.fn(), upsert: jest.fn(), updateMany: jest.fn() } } }));
jest.mock('@/lib/auth/guards', () => ({
  requireAuthWithPermission: jest.fn().mockResolvedValue({ companyId: 'acme', companyName: 'Acme' }),
  authErrorMessage: () => null,
}));
jest.mock('@/lib/security/durable-rate-limit', () => ({ checkLayeredRateLimit: jest.fn().mockResolvedValue({ allowed: true }) }));

const originalEnv = { ...process.env };
const originalFetch = global.fetch;
const db = prisma.companySettings;
const email = 'cobranza@ejemplo.cl';
let pending: string | null;
let saved: string | null;
let providerActive: boolean;
let providerExists: boolean;
let calls: jest.Mock;

beforeEach(() => {
  pending = null;
  saved = null;
  providerActive = false;
  providerExists = false;
  process.env.TOTP_ENCRYPTION_KEY = 'test-company-sender';
  process.env.BREVO_API_KEY = 'shared-test-key';
  process.env.EMAIL_FROM = 'Aether <avisos@example.org>';
  (db.findUnique as jest.Mock).mockImplementation(() => ({
    companySenderChallengeCredential: pending, companySenderEmail: saved, brevoApiCredential: null, company: { businessName: 'Acme' },
  }));
  (db.upsert as jest.Mock).mockImplementation(({ update }) => { pending = update.companySenderChallengeCredential; });
  (db.updateMany as jest.Mock).mockImplementation(({ data }) => {
    pending = data.companySenderChallengeCredential;
    saved = data.companySenderEmail;
    return { count: 1 };
  });
  calls = jest.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/senders') && init.method === 'POST') {
      providerExists = true;
      return new Response('{"id":42}', { status: 201 });
    }
    if (url.endsWith('/senders')) {
      return Response.json({ senders: providerExists ? [{ email, id: 42, active: providerActive }] : [] });
    }
    if (url.endsWith('/senders/42/validate')) {
      const valid = JSON.parse(String(init.body)).otp === 654321;
      if (valid) providerActive = true;
      return new Response(null, { status: valid ? 204 : 400 });
    }
    if (url.endsWith('/smtp/email')) return new Response(null, { status: 201 });
    throw new Error('Petición inesperada');
  });
  global.fetch = calls;
});

afterEach(() => { global.fetch = originalFetch; process.env = { ...originalEnv }; });

test('crear, confirmar y enviar una cobranza desde el correo de la empresa', async () => {
  expect(await requestCompanySender(email.toUpperCase())).toEqual({ state: 'pending', email });
  expect(saved).toBeNull();
  expect((await confirmCompanySender(email, '111111')).state).toBe('error');
  expect((await confirmCompanySender('otro@example.org', '654321')).state).toBe('error');
  expect(saved).toBeNull();
  expect(await confirmCompanySender(email, '654321')).toEqual({ state: 'saved', email });
  expect((await confirmCompanySender(email, '654321')).state).toBe('error');
  const message = { to: 'cliente@example.org', subject: 'Recordatorio', text: 'Pago pendiente', html: 'Pago pendiente' };
  await sendEmail({ ...message, companyId: 'acme' });
  expect(JSON.parse(calls.mock.lastCall![1].body)).toMatchObject({ sender: { email, name: 'Acme' }, replyTo: { email } });
  const receipt = { ...message, subject: 'Comprobante', replyTo: 'tienda@ejemplo.cl', companyId: 'acme' };
  await sendEmail(receipt);
  expect(JSON.parse(calls.mock.lastCall![1].body)).toMatchObject({ sender: { email }, replyTo: { email: receipt.replyTo } });
  await sendEmail(message);
  expect(JSON.parse(calls.mock.lastCall![1].body).sender.email).toBe('avisos@example.org');
  expect(await getCompanyEmailConfig('acme', true)).toBeNull();
  await requestCompanySender('');
  expect(await getCompanyEmailConfig('acme')).toBeNull();
});

test('un remitente ya activo en la cuenta compartida requiere prueba del buzón para esta empresa', async () => {
  providerExists = providerActive = true;
  expect((await requestCompanySender(email)).state).toBe('pending');
  const notice = JSON.parse(calls.mock.lastCall![1].body);
  expect(notice.to).toEqual([{ email }]);
  const code = notice.textContent.match(/Código de Aether: (\d{6})/)[1];
  expect(saved).toBeNull();
  expect((await confirmCompanySender(email, code)).state).toBe('saved');
  expect(calls.mock.calls.some(([url]) => url.endsWith('/validate'))).toBe(false);
});
