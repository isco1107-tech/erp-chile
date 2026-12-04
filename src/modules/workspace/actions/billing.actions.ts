'use server';

import { z } from 'zod';
import { authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { toFeatureFlags } from '@/lib/auth/modules';
import { BillingApiError, billingConfigured, billingEnabledFor, cancelSubscription, getSubscription, startCardChange, startCheckout } from '@/lib/billing/client';
import { BILLING_TERMS_VERSION, quoteSubscription } from '@/lib/billing/contract';
import { platformBaseUrl } from '@/lib/hosting/custom-domain';
import { captureException } from '@/lib/observability';
import { prisma } from '@/lib/prisma';
import { BILLING_ACTION_RATE_LIMIT, checkRateLimit } from '@/lib/security/rate-limiter';

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

/** A dónde sigue el navegador: la página de Transbank (vía el servicio) o ninguna si el cobro ya quedó hecho. */
export interface BillingRedirect {
  redirectUrl: string | null;
}

const NOT_CONFIGURED = 'El cobro automático todavía no está disponible. Escríbele a tu ejecutivo de Aether.';
const UNAVAILABLE = 'No pudimos comunicarnos con el servicio de pagos. Intenta de nuevo en unos minutos; tu cuenta sigue funcionando.';
const TOO_MANY = 'Hiciste varios intentos seguidos. Espera un rato y vuelve a intentarlo.';

const subscribeSchema = z.object({ acceptTerms: z.literal(true, { message: 'Debes aceptar los términos de la suscripción para continuar' }) });

/** El cliente vuelve siempre a esta pantalla (`?card=ok|failed`); el destino no viene del navegador. */
const returnUrl = () => `${platformBaseUrl()}/dashboard/settings/billing`;

function failure(error: unknown, companyId: string | undefined): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  captureException(error, { module: 'billing', companyId });
  if (error instanceof BillingApiError && error.status === 422) return { success: false, error: 'El servicio de pagos rechazó los datos de la empresa. Revisa el RUT y el correo en Datos de la empresa.' };
  return { success: false, error: UNAVAILABLE };
}

/**
 * Suscribe a la empresa a su plan. El monto lo calcula `quoteSubscription` desde el tarifario (nunca viene del
 * navegador). Acepta los términos antes de inscribir la tarjeta y deja constancia (fecha, usuario e IP) en
 * Auditoría, que es lo que sirve ante un desconocimiento del cargo. Solo Dueño o Administrador.
 */
export async function subscribeAction(input: unknown): Promise<ActionResult<BillingRedirect>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('settings:company');
    companyId = session.companyId;
    const parsed = subscribeSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Solicitud no válida' };
    if (!billingEnabledFor(session.companyId)) return { success: false, error: NOT_CONFIGURED };
    if (!checkRateLimit(session.companyId, BILLING_ACTION_RATE_LIMIT).allowed) return { success: false, error: TOO_MANY };

    const company = await prisma.company.findFirst({
      where: { id: session.companyId },
      select: { rut: true, taxIdType: true, businessName: true, email: true, planName: true, maxUsers: true, features: true },
    });
    if (!company) return { success: false, error: 'No se encontró tu empresa' };
    if (company.taxIdType) return { success: false, error: 'El cobro automático con tarjeta solo está disponible para empresas de Chile. Escríbele a tu ejecutivo de Aether.' };
    if (!company.rut) return { success: false, error: 'Completa el RUT de tu empresa en Configuración → Datos de la empresa para poder cobrarte.' };

    const quote = quoteSubscription({ planName: company.planName, features: toFeatureFlags(company.features), maxUsers: company.maxUsers });
    if (!quote) return { success: false, error: 'Tu plan es a medida y no tiene un precio de lista: tu ejecutivo de Aether te enviará el link de pago.' };

    const termsAcceptedAt = new Date().toISOString();
    const result = await startCheckout({
      accountId: session.companyId,
      rut: company.rut,
      businessName: company.businessName,
      billingEmail: company.email?.trim() || session.email,
      planCode: quote.planCode,
      amountClp: quote.amountClp,
      returnUrl: returnUrl(),
      termsVersion: BILLING_TERMS_VERSION,
      termsAcceptedAt,
    });

    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'Subscription',
      entityId: session.companyId,
      metadata: { plan: quote.planCode, amountClp: quote.amountClp, termsVersion: BILLING_TERMS_VERSION, termsAcceptedAt, status: result.status },
    });

    return { success: true, data: { redirectUrl: result.inscription_url ?? null }, message: result.inscription_url ? undefined : result.status === 'active' ? 'Suscripción activa. Cobraremos tu tarjeta inscrita.' : 'Estamos confirmando el cobro con el banco. Revisa el estado en unos minutos.' };
  } catch (error) {
    return failure(error, companyId);
  }
}

/** Cambio de tarjeta: lleva a Transbank; la tarjeta anterior solo deja de servir cuando la nueva se confirma. */
export async function changeCardAction(): Promise<ActionResult<BillingRedirect>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('settings:company');
    companyId = session.companyId;
    if (!billingEnabledFor(session.companyId)) return { success: false, error: NOT_CONFIGURED };
    if (!checkRateLimit(session.companyId, BILLING_ACTION_RATE_LIMIT).allowed) return { success: false, error: TOO_MANY };

    // El id del cliente sale del servicio por la empresa de la SESIÓN: nunca de un parámetro del navegador.
    const subscription = await getSubscription(session.companyId);
    if (!subscription) return { success: false, error: 'Tu empresa todavía no tiene una suscripción. Suscríbete primero.' };
    const result = await startCardChange(subscription.customer_id, returnUrl());

    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'Subscription', entityId: session.companyId, metadata: { operacion: 'cambiar_tarjeta' } });
    return { success: true, data: { redirectUrl: result.inscription_url ?? null } };
  } catch (error) {
    return failure(error, companyId);
  }
}

/** Cancela al final del período ya pagado: la licencia sigue activa hasta esa fecha. */
export async function cancelSubscriptionAction(): Promise<ActionResult<{ validUntil: string | null }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('settings:company');
    companyId = session.companyId;
    if (!billingConfigured()) return { success: false, error: NOT_CONFIGURED };
    if (!checkRateLimit(session.companyId, BILLING_ACTION_RATE_LIMIT).allowed) return { success: false, error: TOO_MANY };

    const current = await getSubscription(session.companyId);
    if (!current) return { success: false, error: 'Tu empresa no tiene una suscripción activa.' };
    const updated = await cancelSubscription(current.id);

    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'Subscription', entityId: session.companyId, metadata: { operacion: 'cancelar_al_fin_del_periodo', validUntil: updated.current_period_end } });
    return { success: true, data: { validUntil: updated.current_period_end }, message: 'Suscripción cancelada. Seguirás con acceso hasta el fin del período pagado.' };
  } catch (error) {
    return failure(error, companyId);
  }
}
