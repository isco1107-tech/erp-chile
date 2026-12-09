import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { PublicButton, PublicCard, PublicCardHeader, PublicPage, PublicShell, PublicStatus, PublicTopBar } from '@/components/public/PublicShell';
import { checkRateLimit, SURVEY_VIEW_RATE_LIMIT } from '@/lib/security/rate-limiter';
import { getClientIp } from '@/lib/security/cloudflare';
import { getUnsubscribeView } from '@/modules/loyalty/services/campaign.service';

export const metadata: Metadata = { title: 'Dejar de recibir ofertas', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * Página del enlace «Dejar de recibir estas ofertas». Abrirla NO da de baja
 * (los antivirus de correo abren los enlaces solos): la baja es el botón, que
 * manda un POST a `/api/club/baja/[token]`.
 */
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = getClientIp(await headers()) ?? 'unknown';
  if (!checkRateLimit(`baja:${ip}`, SURVEY_VIEW_RATE_LIMIT).allowed) {
    return <PublicStatus accent="gold" variant="error" title="Demasiadas consultas" message="Espera unos minutos y vuelve a intentarlo." />;
  }
  const view = await getUnsubscribeView(token);
  if (!view) {
    return <PublicStatus accent="gold" variant="error" title="Enlace no válido" message="Revisa que el enlace esté completo. Si sigues recibiendo ofertas, pide la baja directamente a la tienda." />;
  }
  // El estado sale de la base: tras el botón, la página vuelve y lo muestra.
  if (view.alreadyUnsubscribed) {
    return (
      <PublicStatus
        accent="gold"
        variant="success"
        title="Listo, ya no recibirás ofertas"
        message={`${view.companyName} no te enviará más ofertas por correo. Sigues siendo socio del club y tus puntos no cambian.`}
      />
    );
  }
  return (
    <PublicPage accent="gold">
      <PublicTopBar brand={view.companyName} />
      <PublicShell>
        <PublicCard glow>
          <PublicCardHeader
            eyebrow="Club de clientes"
            title="¿Dejar de recibir ofertas?"
            subtitle={`Dejarás de recibir los correos con ofertas de ${view.companyName}. Sigues siendo socio del club y conservas tus puntos.`}
          />
          <form method="post" action={`/api/club/baja/${encodeURIComponent(token)}`} className="mt-4">
            <input type="hidden" name="origen" value="pagina" />
            <PublicButton type="submit" full>Sí, no quiero recibir más ofertas</PublicButton>
          </form>
        </PublicCard>
      </PublicShell>
    </PublicPage>
  );
}
