import { z } from 'zod';
import { calculateTotal } from '@/lib/chile/tax';
import { tenantListPrice } from '@/lib/pricing/presets';
import type { CompanyFeatureFlags } from '@/lib/auth/modules';

/**
 * Contrato con el servicio central de cobros de Aether (Webpay Oneclick Mall, ADR 0019).
 *
 * Aether NO habla con Transbank ni guarda datos de tarjeta: pide al servicio un link para inscribirla y le
 * consulta el estado. Todo lo que vuelve del servicio se valida con Zod antes de mostrarlo. Este archivo es
 * puro (sin I/O) para que lo usen la pantalla, las acciones y las pruebas.
 */

/** Versión de los términos de la suscripción que el cliente acepta antes de inscribir su tarjeta. */
export const BILLING_TERMS_VERSION = '2026-12';

export const SUBSCRIPTION_STATUSES = ['pending_card', 'active', 'past_due', 'suspended', 'canceled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const CHARGE_STATUSES = ['processing', 'authorized', 'rejected', 'unknown', 'refunded'] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const subscriptionViewSchema = z.object({
  id: z.string().min(1).max(64),
  customer_id: z.string().min(1).max(64),
  status: z.enum(SUBSCRIPTION_STATUSES),
  plan_code: z.string().min(1).max(64),
  /** CLP con IVA incluido. */
  amount_clp: z.number().int().nonnegative(),
  cancel_at_period_end: z.boolean(),
  current_period_end: isoDay.nullable(),
  next_charge_date: isoDay.nullable(),
  failed_attempts: z.number().int().nonnegative(),
  /** Solo tipo y últimos 4 dígitos: el servicio nunca devuelve más. */
  card: z.object({ type: z.string().max(40).nullable(), last4: z.string().regex(/^\d{4}$/).nullable() }).nullable(),
});
export type SubscriptionView = z.infer<typeof subscriptionViewSchema>;

export const chargeViewSchema = z.object({
  id: z.string().min(1).max(64),
  period_start: isoDay,
  amount_clp: z.number().int().nonnegative(),
  status: z.enum(CHARGE_STATUSES),
  created_at: z.string().max(40),
});
export type ChargeView = z.infer<typeof chargeViewSchema>;
export const chargeListSchema = z.object({ charges: z.array(chargeViewSchema).max(120) });

/** Respuesta de `POST /v1/checkout` y de `POST /v1/customers/{id}/card`. */
export const checkoutResultSchema = z.object({
  status: z.enum(SUBSCRIPTION_STATUSES),
  /** Presente cuando falta tarjeta: página del servicio que lleva al cliente a Transbank. */
  inscription_url: z.string().url().max(2000).optional(),
});
export type CheckoutResult = z.infer<typeof checkoutResultSchema>;

/** Resultado del regreso desde Transbank: `?card=ok|failed` en la pantalla de suscripción. */
export function cardReturnFlag(value: string | string[] | undefined): 'ok' | 'failed' | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v === 'ok' || v === 'failed' ? v : null;
}

/**
 * La página de inscripción solo vale si es https y del MISMO origen que el servicio de cobros: así una respuesta
 * adulterada (o un servicio mal configurado) no puede mandar a un administrador a otro sitio a «ingresar su tarjeta».
 */
export function isTrustedInscriptionUrl(inscriptionUrl: string, billingBaseUrl: string): boolean {
  try {
    const target = new URL(inscriptionUrl);
    const base = new URL(billingBaseUrl);
    return target.protocol === 'https:' && target.origin === base.origin;
  } catch {
    return false;
  }
}

export interface SubscriptionQuote {
  planCode: string;
  planName: string;
  /** Neto mensual de lista. */
  net: number;
  /** CLP con IVA incluido: lo que se cobra cada mes. */
  amountClp: number;
}

/**
 * Lo que se cobra a una empresa, SIEMPRE calculado aquí desde el tarifario (`tenantListPrice`); del navegador no
 * llega ningún monto. Un plan a medida o sin lista (`null`) no se puede suscribir solo: no se inventa un precio.
 */
export function quoteSubscription(input: { planName: string; features: CompanyFeatureFlags; maxUsers: number }): SubscriptionQuote | null {
  const price = tenantListPrice(input.planName, input.features, input.maxUsers);
  if (!price || price.net <= 0) return null;
  const planCode = input.planName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return { planCode, planName: input.planName, net: price.net, amountClp: calculateTotal(price.net) };
}

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  pending_card: 'Falta inscribir la tarjeta',
  active: 'Al día',
  past_due: 'Pago pendiente',
  suspended: 'Suspendida por falta de pago',
  canceled: 'Cancelada',
};

export const CHARGE_STATUS_LABEL: Record<ChargeStatus, string> = {
  processing: 'En proceso',
  authorized: 'Pagado',
  rejected: 'Rechazado',
  unknown: 'Confirmando con el banco',
  refunded: 'Reembolsado',
};

/** Cuántos días de reintentos quedan antes de la suspensión (política del servicio: día 0, 2, 4 y 7). */
export function describeFailedAttempts(attempts: number): string | null {
  if (attempts <= 0) return null;
  return attempts === 1
    ? 'No pudimos cobrar tu tarjeta. Reintentaremos automáticamente; actualízala para evitar la suspensión.'
    : `Llevamos ${attempts} intentos sin poder cobrar tu tarjeta. Actualízala para evitar la suspensión.`;
}
