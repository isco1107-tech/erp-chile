import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/PageHeader';
import { can, getAuthContext } from '@/lib/auth/guards';
import { toFeatureFlags } from '@/lib/auth/modules';
import { cardReturnFlag, quoteSubscription } from '@/lib/billing/contract';
import { loadBillingOverview } from '@/lib/billing/overview';
import { prisma } from '@/lib/prisma';
import BillingClient from '@/components/settings/BillingClient';

export const metadata = { title: 'Suscripción y pagos' };
export const dynamic = 'force-dynamic';

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ card?: string | string[] }> }) {
  const context = await getAuthContext();

  if (!can(context, 'settings:company')) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Configuración" title="Suscripción y pagos" />
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          No tienes permisos para ver esta sección. Está reservada para Dueños y Administradores.
        </p>
      </div>
    );
  }

  const [overview, company, query] = await Promise.all([
    loadBillingOverview(context.companyId),
    prisma.company.findFirst({ where: { id: context.companyId }, select: { planName: true, maxUsers: true, features: true } }),
    searchParams,
  ]);
  const quote = company ? quoteSubscription({ planName: company.planName, features: toFeatureFlags(company.features), maxUsers: company.maxUsers }) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuración"
        title="Suscripción y pagos"
        description="Paga tu plan de Aether con tarjeta, cámbiala o cancela cuando quieras. Ingresas la tarjeta en la página de Transbank: Aether nunca la ve."
        actions={
          <Link href="/dashboard/settings" className={buttonVariants({ variant: 'outline' })}>
            ← Volver
          </Link>
        }
      />
      <BillingClient
        overview={overview}
        quote={quote ? { planName: quote.planName, amountClp: quote.amountClp, net: quote.net } : null}
        cardReturn={cardReturnFlag(query.card)}
      />
    </div>
  );
}
