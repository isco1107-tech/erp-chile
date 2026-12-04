import 'server-only';

import { captureException } from '@/lib/observability';
import { billingEnabledFor, getSubscription, listCharges } from './client';
import type { ChargeView, SubscriptionView } from './contract';

/**
 * Lo que muestra «Suscripción y pagos». Aether no guarda el estado del cobro: lo consulta al servicio cada vez que
 * un Dueño o Administrador abre la pantalla (es también el respaldo si se perdió un aviso, ADR 0019). Si el
 * servicio no responde, la pantalla lo dice; la empresa sigue trabajando porque su licencia vive en Aether.
 */
export type BillingOverview =
  | { state: 'unconfigured' }
  | { state: 'unavailable' }
  | { state: 'none' }
  | { state: 'ready'; subscription: SubscriptionView; charges: ChargeView[] };

export async function loadBillingOverview(companyId: string): Promise<BillingOverview> {
  if (!billingEnabledFor(companyId)) return { state: 'unconfigured' };
  try {
    const subscription = await getSubscription(companyId);
    if (!subscription) return { state: 'none' };
    // El historial es secundario: si falla, la pantalla igual muestra el estado de la suscripción.
    const charges = await listCharges(subscription.id).catch((error: unknown) => {
      captureException(error, { module: 'billing', companyId, extra: { step: 'charges' } });
      return [] as ChargeView[];
    });
    return { state: 'ready', subscription, charges };
  } catch (error) {
    captureException(error, { module: 'billing', companyId });
    return { state: 'unavailable' };
  }
}
