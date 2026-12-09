import 'server-only';
import { captureException, captureMessage } from '@/lib/observability';

/**
 * Envío de correo transaccional.
 *
 * Soporta dos proveedores por API HTTP (`fetch`), sin instalar sus SDK: es una
 * sola petición POST en cada caso y evita sumar dependencias a un proyecto que
 * ya arrastra advisories de terceros.
 *
 * - **Brevo**: permite verificar un remitente por dirección individual, sin
 *   dominio propio, y desde ahí enviar a cualquier destinatario.
 * - **Resend**: exige dominio verificado; sin él solo entrega al correo dueño
 *   de la cuenta, lo que sirve para probar pero no para invitar a nadie.
 *
 * Si hay ambas claves, gana Brevo por esa razón. Si no hay ninguna, el
 * transporte cae a consola en vez de fallar: un entorno sin credenciales debe
 * poder invitar gente y ver el enlace en el log, y una invitación NUNCA debe
 * perderse porque el proveedor esté caído — el registro en base ya se creó y el
 * enlace se puede copiar a mano desde el panel de Equipo.
 */

export interface EmailAttachment {
  filename: string;
  /** Contenido binario crudo — cada proveedor lo codifica a base64 recién al armar su request. */
  content: Buffer;
  contentType?: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  /** Dirección a la que va la respuesta (p. ej. el interesado de un formulario). */
  replyTo?: string;
  /**
   * Empresa en cuyo nombre sale el correo. Si tiene su propia cuenta de Brevo
   * (Configuración → Empresa → Integraciones) el correo sale por ella y con su
   * remitente; si no, por la cuenta de la plataforma. Los correos de la propia
   * plataforma (p. ej. el formulario comercial) no la llevan.
   *
   * NUNCA en correos de acceso a la cuenta (recuperación de contraseña, aviso de
   * inicio de sesión): quien administra el Brevo de una empresa puede leer lo que
   * sale por él, y una cuenta de usuario es de toda la plataforma, no de una empresa.
   */
  companyId?: string;
}

export type EmailDeliveryStatus = 'sent' | 'logged' | 'failed';
export type EmailProvider = 'brevo' | 'resend' | 'none';

export interface EmailResult {
  status: EmailDeliveryStatus;
  provider: EmailProvider;
  /** Motivo cuando `status` es `failed`; se registra, no se muestra al usuario final. */
  error?: string;
}

export interface SenderAddress {
  name: string;
  email: string;
}

/**
 * Separa "ERP <no-reply@x.cl>" en nombre y dirección. Brevo los exige por
 * separado; Resend acepta la forma combinada.
 */
export function parseSender(raw: string): SenderAddress {
  const match = raw.match(/^\s*(.*?)\s*<\s*([^>]+)\s*>\s*$/);
  if (match && match[2]) {
    return { name: (match[1] || 'ERP').replace(/^"|"$/g, ''), email: match[2].trim() };
  }
  return { name: 'ERP', email: raw.trim() };
}

function getFromAddress(): string {
  return process.env.EMAIL_FROM ?? 'ERP <onboarding@resend.dev>';
}

export function getEmailProvider(): EmailProvider {
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.RESEND_API_KEY) return 'resend';
  return 'none';
}

export function isEmailConfigured(): boolean {
  return getEmailProvider() !== 'none';
}

async function sendViaBrevo(input: SendEmailInput & { headers?: Record<string, string> }, apiKey: string, senderOverride?: SenderAddress): Promise<EmailResult> {
  const sender = senderOverride ?? parseSender(getFromAddress());
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender,
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: input.html,
      textContent: input.text,
      ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {}),
      ...(input.headers ? { headers: input.headers } : {}),
      ...(input.attachments && input.attachments.length > 0
        ? { attachment: input.attachments.map((a) => ({ name: a.filename, content: a.content.toString('base64') })) }
        : {}),
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    captureMessage('email:brevo:fallo', 'error', { module: 'email', extra: { status: response.status, to: input.to, detail } });
    return { status: 'failed', provider: 'brevo', error: `${response.status}: ${detail}` };
  }
  return { status: 'sent', provider: 'brevo' };
}

async function sendViaResend(input: SendEmailInput, apiKey: string): Promise<EmailResult> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: getFromAddress(),
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      ...(input.replyTo ? { reply_to: input.replyTo } : {}),
      ...(input.attachments && input.attachments.length > 0
        ? { attachments: input.attachments.map((a) => ({ filename: a.filename, content: a.content.toString('base64') })) }
        : {}),
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    captureMessage('email:resend:fallo', 'error', { module: 'email', extra: { status: response.status, to: input.to, detail } });
    return { status: 'failed', provider: 'resend', error: `${response.status}: ${detail}` };
  }
  return { status: 'sent', provider: 'resend' };
}

export async function sendEmail(input: SendEmailInput): Promise<EmailResult> {
  // Cuenta propia de la empresa: si la tiene, es la única que se usa (no hay
  // respaldo a la de la plataforma si falla, para no enviar con otra marca ni
  // gastar su cuota sin que lo sepa). Import dinámico: así el mailer sigue
  // siendo utilizable sin base de datos cuando no hay `companyId`.
  if (input.companyId) {
    try {
      const { getCompanyEmailConfig } = await import('@/lib/integrations/company-integrations');
      const own = await getCompanyEmailConfig(input.companyId);
      if (own) {
        try {
          return await sendViaBrevo({ ...input, replyTo: input.replyTo ?? own.sender.email }, own.apiKey, own.sender);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          captureException(error, { module: 'email', companyId: input.companyId, extra: { provider: 'brevo', source: 'empresa', to: input.to } });
          return { status: 'failed', provider: 'brevo', error: message };
        }
      }
    } catch (error) {
      captureException(error, { module: 'email', companyId: input.companyId, extra: { reason: 'config-empresa' } });
      return { status: 'failed', provider: 'brevo', error: 'No se pudo resolver el remitente de la empresa' };
    }
  }

  const provider = getEmailProvider();

  if (provider === 'none') {
    console.info(
      `[email:no-configurado] Para: ${input.to}\nAsunto: ${input.subject}\n${input.text}\n` +
        'Define BREVO_API_KEY (o RESEND_API_KEY) y EMAIL_FROM para enviar de verdad.'
    );
    return { status: 'logged', provider: 'none' };
  }

  try {
    if (provider === 'brevo') return await sendViaBrevo(input, process.env.BREVO_API_KEY!);
    return await sendViaResend(input, process.env.RESEND_API_KEY!);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    captureException(error, { module: 'email', extra: { provider, to: input.to } });
    return { status: 'failed', provider, error: message };
  }
}

export interface MarketingEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Cabeceras extra (p. ej. `List-Unsubscribe` y `List-Unsubscribe-Post` para la baja en un clic). */
  headers?: Record<string, string>;
}

/**
 * Correo promocional de una empresa (campañas del club de clientes). Sale SOLO
 * por la cuenta de Brevo propia de la empresa y con su remitente: nunca por la
 * de la plataforma, para que una campaña no afecte la entrega de los correos
 * de las demás empresas. Sin cuenta propia no se envía.
 */
export async function sendCompanyMarketingEmail(companyId: string, input: MarketingEmailInput): Promise<EmailResult> {
  const { getCompanyEmailConfig } = await import('@/lib/integrations/company-integrations');
  const own = await getCompanyEmailConfig(companyId, true);
  if (!own) return { status: 'failed', provider: 'none', error: 'La empresa no tiene su propia cuenta de Brevo' };
  try {
    return await sendViaBrevo({ ...input, companyId, replyTo: own.sender.email }, own.apiKey, own.sender);
  } catch (error) {
    captureException(error, { module: 'email', companyId, extra: { provider: 'brevo', source: 'campaña' } });
    return { status: 'failed', provider: 'brevo', error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * URL base pública de la aplicación, para construir enlaces absolutos.
 *
 * En Vercel `VERCEL_PROJECT_PRODUCTION_URL` apunta al dominio estable de
 * producción; `VERCEL_URL` cambia en cada deploy y serviría un enlace que deja
 * de funcionar. `APP_URL` permite fijarlo a mano cuando hay dominio propio.
 */
export function getAppUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return 'http://localhost:3000';
}
