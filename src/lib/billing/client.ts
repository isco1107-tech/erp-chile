import 'server-only';

import { z } from 'zod';
import { chargeListSchema, checkoutResultSchema, isTrustedInscriptionUrl, subscriptionViewSchema } from './contract';
import type { ChargeView, CheckoutResult, SubscriptionView } from './contract';

/**
 * Cliente del servicio central de cobros (ADR 0019), sobre `fetch` y sin SDK, como `khipu.ts` y `webpay.ts`.
 *
 * Aether nunca habla con Transbank: llama a este servicio con la llave de SU producto (`BILLING_API_KEY`) y el
 * servicio cobra. Sin `BILLING_API_URL` y `BILLING_API_KEY` el módulo queda apagado y la pantalla lo dice
 * (degradación honesta: no se simula nada). Nunca se registra la llave ni el cuerpo de las respuestas.
 *
 * La suspensión y la reactivación NO viajan por aquí: el servicio las manda como órdenes firmadas a
 * `/api/supersuite/ordenes` (`cuenta.suspender`, `suscripcion.activar`). Este cliente solo consulta y pide links.
 */

const REQUEST_TIMEOUT_MS = 15_000;

export class BillingApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function config(): { baseUrl: string; apiKey: string } | null {
  const baseUrl = process.env.BILLING_API_URL?.trim().replace(/\/$/, '');
  const apiKey = process.env.BILLING_API_KEY?.trim();
  if (!baseUrl || !apiKey) return null;
  // Fuera de producción se permite http://localhost para el servicio local; en producción solo https.
  if (process.env.VERCEL_ENV === 'production' && !baseUrl.startsWith('https://')) return null;
  return { baseUrl, apiKey };
}

export function billingConfigured(): boolean {
  return config() !== null;
}

/**
 * Quién puede suscribirse. `BILLING_COMPANY_IDS` lista las empresas habilitadas (separadas por coma) o `*` para
 * todas. Vacío = ninguna: mientras el servicio apunte a Transbank de integración, una tarjeta de prueba pública
 * activaría la cuenta de cualquiera, así que abrirlo es una decisión explícita.
 */
export function billingEnabledFor(companyId: string): boolean {
  const allowed = (process.env.BILLING_COMPANY_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  return billingConfigured() && (allowed.includes('*') || allowed.includes(companyId));
}

async function call<S extends z.ZodTypeAny>(method: string, path: string, schema: S, body?: unknown): Promise<z.infer<S>> {
  const cfg = config();
  if (!cfg) throw new BillingApiError('El servicio de cobros no está configurado', 503);
  const res = await fetch(`${cfg.baseUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    // Una redirección podría llevar la llave a otro host.
    redirect: 'error',
    cache: 'no-store',
  });
  if (!res.ok) throw new BillingApiError(`El servicio de cobros respondió ${res.status}`, res.status);
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new BillingApiError('Respuesta inesperada del servicio de cobros', 502);
  return parsed.data;
}

const seg = encodeURIComponent;

/** Estado de la suscripción de una empresa; `null` si todavía no tiene una. */
export async function getSubscription(accountId: string): Promise<SubscriptionView | null> {
  try {
    return await call('GET', `/v1/subscriptions/${seg(accountId)}`, subscriptionViewSchema);
  } catch (error) {
    if (error instanceof BillingApiError && error.status === 404) return null;
    throw error;
  }
}

export interface CheckoutInput {
  accountId: string;
  rut: string;
  businessName: string;
  billingEmail: string;
  planCode: string;
  /** CLP con IVA incluido, calculado en el servidor desde el tarifario. */
  amountClp: number;
  /** Página de Aether a la que vuelve el cliente (`?card=ok|failed`). */
  returnUrl: string;
  termsVersion: string;
  termsAcceptedAt: string;
}

/** Crea o reactiva la suscripción. `active` si ya había tarjeta; si no, trae la página para inscribirla. */
export async function startCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const result = await call('POST', '/v1/checkout', checkoutResultSchema, {
    account_id: input.accountId,
    rut: input.rut,
    business_name: input.businessName,
    billing_email: input.billingEmail,
    plan_code: input.planCode,
    amount_clp: input.amountClp,
    return_url: input.returnUrl,
    terms_version: input.termsVersion,
    terms_accepted_at: input.termsAcceptedAt,
  });
  return trusted(result);
}

/** Inicia el cambio de tarjeta; la anterior sigue sirviendo hasta que la nueva se confirme. */
export async function startCardChange(customerId: string, returnUrl: string): Promise<CheckoutResult> {
  return trusted(await call('POST', `/v1/customers/${seg(customerId)}/card`, checkoutResultSchema, { return_url: returnUrl }));
}

/** Cancela al final del período: la licencia sigue activa hasta `current_period_end`. */
export async function cancelSubscription(subscriptionId: string): Promise<SubscriptionView> {
  return call('POST', `/v1/subscriptions/${seg(subscriptionId)}/cancel`, subscriptionViewSchema, {});
}

export async function listCharges(subscriptionId: string): Promise<ChargeView[]> {
  return (await call('GET', `/v1/subscriptions/${seg(subscriptionId)}/charges`, chargeListSchema)).charges;
}

/** Descarta una `inscription_url` que no sea de la página del servicio de cobros. */
function trusted(result: CheckoutResult): CheckoutResult {
  const cfg = config();
  if (result.inscription_url && !(cfg && isTrustedInscriptionUrl(result.inscription_url, cfg.baseUrl))) {
    throw new BillingApiError('La página de inscripción no pertenece al servicio de cobros', 502);
  }
  return result;
}
