import { NextResponse } from 'next/server';
import { captureException } from '@/lib/observability';
import { checkLayeredRateLimit, retryAfterSeconds } from '@/lib/security/durable-rate-limit';
import { CLUB_UNSUBSCRIBE_RATE_LIMIT } from '@/lib/security/rate-limiter';
import { unsubscribeByToken } from '@/modules/loyalty/services/campaign.service';

/**
 * Baja de las ofertas del club, sin sesión: el token del correo ES la
 * autenticación y solo da de baja a ESE socio de ESA empresa.
 *
 * - Baja en un clic (RFC 8058): el cliente de correo manda `POST` con
 *   `List-Unsubscribe=One-Click` y espera un 200 sin redirecciones.
 * - Botón de la página `/baja/[token]`: el formulario manda `origen=pagina` y
 *   vuelve a la página con la confirmación (303).
 *
 * Nunca hay baja por `GET`: los antivirus de correo abren los enlaces solos.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const form = await req.formData().catch(() => null);
  const fromPage = form?.get('origen') === 'pagina';
  try {
    const limit = await checkLayeredRateLimit(String(token).slice(0, 64), CLUB_UNSUBSCRIBE_RATE_LIMIT);
    if (!limit.allowed) {
      return new NextResponse('Demasiados intentos. Intenta más tarde.', { status: 429, headers: { 'Retry-After': String(retryAfterSeconds(limit)) } });
    }
    const result = await unsubscribeByToken(String(token));
    if (!result) return new NextResponse('Enlace no válido', { status: 404 });
    if (fromPage) return NextResponse.redirect(new URL(`/baja/${encodeURIComponent(token)}`, req.url), 303);
    return new NextResponse('Baja registrada', { status: 200 });
  } catch (error) {
    captureException(error, { module: 'club_clientes', extra: { step: 'baja' } });
    return new NextResponse('No se pudo registrar la baja. Intenta de nuevo más tarde.', { status: 500 });
  }
}
