'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Tone } from '@/components/ui/tone';
import { useConfirm } from '@/components/ui/confirm-provider';
import { formatCurrency } from '@/lib/chile/tax';
import {
  CHARGE_STATUS_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  describeFailedAttempts,
  type ChargeStatus,
  type SubscriptionStatus,
} from '@/lib/billing/contract';
import type { BillingOverview } from '@/lib/billing/overview';
import { cancelSubscriptionAction, changeCardAction, subscribeAction } from '@/modules/workspace/actions/billing.actions';

const STATUS_TONE: Record<SubscriptionStatus, Tone> = { pending_card: 'warning', active: 'success', past_due: 'warning', suspended: 'danger', canceled: 'neutral' };
const CHARGE_TONE: Record<ChargeStatus, Tone> = { processing: 'info', authorized: 'success', rejected: 'danger', unknown: 'warning', refunded: 'neutral' };

/** `2026-12-10` → `10-12-2026`, sin pasar por `Date` (una zona horaria no debe correr el día). */
function formatDay(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export interface BillingQuoteView {
  planName: string;
  amountClp: number;
  net: number;
}

interface Props {
  overview: BillingOverview;
  quote: BillingQuoteView | null;
  cardReturn: 'ok' | 'failed' | null;
}

export default function BillingClient({ overview, quote, cardReturn }: Props) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);

  /** Llama a una acción y, si trae una página de Transbank, lleva al navegador allá. */
  async function run(action: () => ReturnType<typeof subscribeAction>) {
    setBusy(true);
    try {
      const result = await action();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (result.data.redirectUrl) {
        window.location.assign(result.data.redirectUrl);
        return; // se queda «ocupado» mientras navega: evita un segundo clic
      }
      toast.success(result.message ?? 'Listo');
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    const ok = await confirm({
      title: '¿Cancelar la suscripción?',
      description: 'Seguirás usando Aether hasta el último día del período que ya pagaste. Después de esa fecha tu cuenta se suspende y no se te cobra más.',
      confirmLabel: 'Cancelar suscripción',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const result = await cancelSubscriptionAction();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Suscripción cancelada');
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  if (overview.state === 'unconfigured') {
    return (
      <EmptyState
        icon={<CreditCard className="size-12 text-muted-foreground/40" aria-hidden="true" />}
        title="El cobro automático todavía no está disponible"
        description="Tu ejecutivo de Aether coordina el pago de tu plan mientras tanto. No tienes que hacer nada aquí."
      />
    );
  }

  const banner =
    cardReturn === 'ok' ? (
      <p role="status" className="rounded-lg border border-success/30 bg-success-soft p-3 text-sm text-success">
        Recibimos tu tarjeta. Si el estado de abajo aún no cambia, actualiza la página en unos segundos.
      </p>
    ) : cardReturn === 'failed' ? (
      <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
        No pudimos inscribir tu tarjeta (el banco la rechazó, venció el tiempo o cancelaste). No se te cobró nada. Puedes intentarlo de nuevo.
      </p>
    ) : null;

  if (overview.state === 'unavailable') {
    return (
      <div className="space-y-4">
        {banner}
        <p role="alert" className="rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
          No pudimos consultar el servicio de pagos. Tu cuenta sigue funcionando con normalidad; recarga la página en unos minutos.
        </p>
      </div>
    );
  }

  const subscription = overview.state === 'ready' ? overview.subscription : null;
  // Sin suscripción, o una que se canceló / nunca tuvo tarjeta: se (re)contrata con los mismos términos.
  const needsSubscribe = !subscription || subscription.status === 'canceled' || subscription.status === 'pending_card';

  return (
    <div className="space-y-6">
      {banner}

      {needsSubscribe && (
        <section aria-labelledby="billing-subscribe" className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-card">
          <div>
            <h2 id="billing-subscribe" className="text-lg font-semibold">Suscribirte con tarjeta</h2>
            {quote ? (
              <p className="mt-1 text-sm text-muted-foreground">
                Plan <strong className="text-foreground">{quote.planName}</strong>: {formatCurrency(quote.net)} + IVA al mes ({formatCurrency(quote.amountClp)} con IVA).
                Ingresas tu tarjeta en la página de Transbank; Aether nunca ve el número.
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Tu plan es a medida y no tiene un precio de lista, así que no se puede suscribir solo. Escríbele a tu ejecutivo de Aether.
              </p>
            )}
          </div>
          {quote && (
            <>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 size-4" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                <span>
                  Acepto los{' '}
                  <Link href="/aether/terminos" target="_blank" className="font-medium text-primary underline-offset-4 hover:underline">
                    términos
                  </Link>{' '}
                  y que Aether cobre <strong>{formatCurrency(quote.amountClp)}</strong> cada mes, de forma automática, a la tarjeta que inscriba. Puedo cancelar cuando quiera desde esta pantalla.
                </span>
              </label>
              <Button type="button" disabled={!accepted || busy} onClick={() => run(() => subscribeAction({ acceptTerms: accepted }))}>
                {busy ? 'Abriendo Transbank…' : 'Inscribir tarjeta y suscribirme'}
              </Button>
            </>
          )}
        </section>
      )}

      {subscription && (
        <section aria-labelledby="billing-state" className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="billing-state" className="text-lg font-semibold">Tu suscripción</h2>
            <StatusBadge tone={STATUS_TONE[subscription.status]}>{SUBSCRIPTION_STATUS_LABEL[subscription.status]}</StatusBadge>
          </div>

          {(subscription.status === 'past_due' || subscription.status === 'suspended') && (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
              {subscription.status === 'suspended'
                ? 'Tu cuenta está suspendida por falta de pago. Actualiza tu tarjeta para reactivarla: se cobra lo adeudado y vuelve a operar.'
                : (describeFailedAttempts(subscription.failed_attempts) ?? 'No pudimos cobrar tu tarjeta. Actualízala para evitar la suspensión.')}
            </p>
          )}

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Plan</dt>
              <dd className="text-sm font-medium">{subscription.plan_code.replace(/_/g, ' ')}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Monto mensual (IVA incluido)</dt>
              <dd className="text-sm font-medium">{formatCurrency(subscription.amount_clp)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{subscription.cancel_at_period_end ? 'Acceso hasta' : 'Próximo cobro'}</dt>
              <dd className="text-sm font-medium">
                {subscription.cancel_at_period_end ? formatDay(subscription.current_period_end) : formatDay(subscription.next_charge_date)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tarjeta</dt>
              <dd className="text-sm font-medium">
                {subscription.card ? `${subscription.card.type ?? 'Tarjeta'} ···· ${subscription.card.last4 ?? ''}` : 'Sin tarjeta'}
              </dd>
            </div>
          </dl>

          {subscription.cancel_at_period_end && (
            <p className="text-sm text-muted-foreground">Cancelaste la suscripción: no habrá más cobros. Para seguir con Aether, suscríbete de nuevo antes de esa fecha.</p>
          )}

          {!needsSubscribe && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => run(() => changeCardAction())}>
                {busy ? 'Abriendo Transbank…' : 'Cambiar tarjeta'}
              </Button>
              {!subscription.cancel_at_period_end && subscription.status !== 'suspended' && (
                <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
                  Cancelar suscripción
                </Button>
              )}
            </div>
          )}
        </section>
      )}

      {overview.state === 'ready' && (
        <section aria-labelledby="billing-history" className="space-y-3">
          <h2 id="billing-history" className="text-lg font-semibold">Historial de cobros</h2>
          {overview.charges.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay cobros.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <caption className="sr-only">Cobros de la suscripción, del más reciente al más antiguo</caption>
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Período</th>
                    <th scope="col" className="px-3 py-2 font-medium">Monto</th>
                    <th scope="col" className="px-3 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {overview.charges.map((charge) => (
                    <tr key={charge.id}>
                      <td className="px-3 py-2">{formatDay(charge.period_start)}</td>
                      <td className="px-3 py-2">{formatCurrency(charge.amount_clp)}</td>
                      <td className="px-3 py-2">
                        <StatusBadge tone={CHARGE_TONE[charge.status]}>{CHARGE_STATUS_LABEL[charge.status]}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
