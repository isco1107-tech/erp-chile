import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { ERP_ENTRY_COOKIE, ERP_ENTRY_COOKIE_OPTIONS } from '@/lib/auth/entry-preference';
import { canonicalPlatformBase, customDomainRoute, domainFromHost, isPlatformHost, platformBaseUrl } from '@/lib/hosting/custom-domain';

/**
 * Rutas alcanzables sin sesión. `forgot-password` y `reset-password` tienen que
 * estar acá por definición: quien las necesita es justamente alguien que no
 * puede iniciar sesión.
 */
const PUBLIC_ROUTES = [
  '/login',
  '/favicon.ico',
  // Convención de ícono de Next.js 16 (src/app/icon.png) — el navegador la
  // pide directo, sin sesión, igual que /favicon.ico.
  '/icon.png',
  '/api/auth/login',
  '/api/auth/signin',
  '/api/auth/signout',
  '/accept-invitation',
  '/forgot-password',
  '/reset-password',
  // Acceso de jurado por link con token — el jurado no tiene cuenta ni sesión
  // ERP (ver JudgeAssignment.accessToken); la ruta valida el token ella misma.
  '/judging',
  // Portal público de la marca auspiciadora por link con token — mismo
  // criterio que /judging (ver SponsorshipContract.portalToken).
  '/sponsors',
  // Verificación pública de credenciales de staff/proveedores por QR — quien
  // controla el ingreso no tiene cuenta ERP; la ruta valida el token ella
  // misma (ver StaffAccreditation.qrToken).
  '/verify',
  // Auto-inscripción pública de candidatas por link de certamen — la
  // postulante no tiene cuenta ni contraseña ERP; la ruta valida el token
  // ella misma (ver Project.candidateRegistrationToken).
  '/register',
  // Venta pública de entradas y votación pagada del público, cada una por su
  // propio link de certamen — mismo criterio que `/register` (el comprador no
  // tiene cuenta ni sesión ERP; la ruta valida el token ella misma contra
  // `Project.ticketSalesToken` / `Project.voteSalesToken`).
  '/tickets',
  '/votar',
  // Micrositio público de cada certamen (`/certamen/[slug]`): lo ve
  // cualquiera en internet; la página solo publica si el certamen tiene el
  // sitio activado (`Project.publicSiteEnabled`) y la empresa está operativa.
  '/certamen',
  // Portal de pago de cuotas de candidatas (`/pagar/[token]`) y su página de
  // estado/comprobante (`/pagar/estado/[accessToken]`): quien paga (familia,
  // auspiciador) no tiene cuenta ERP; la ruta valida el token ella misma
  // contra `CompanySettings.installmentPortalToken` / la orden de pago.
  '/pagar',
  // Sitios web publicados (`/web/[slug]`): los ve cualquiera en internet; la
  // página solo publica un sitio con estado PUBLISHED de una empresa operativa.
  // Con barra final a propósito: `/web` a secas no es una ruta pública.
  '/web/',
  // Portal del trabajador (`/trabajador/[token]`): el trabajador no tiene
  // cuenta ERP; la ruta valida el token ella misma contra el hash guardado en
  // `Employee.portalTokenHash`.
  '/trabajador',
  // Seguimiento de servicio técnico (`/servicio/[token]`): el cliente no
  // tiene cuenta ERP; la ruta valida el token ella misma contra
  // `ServiceTicket.trackingToken`.
  '/servicio',
  // Encuesta de satisfacción (`/encuesta/[token]`): el cliente no tiene cuenta
  // ERP; la ruta valida el token contra `CustomerSurvey.token`.
  '/encuesta',
  // Baja de las ofertas del club de clientes (`/baja/[token]` y la baja en un
  // clic que piden Gmail/Outlook por POST, sin cookies): la ruta valida el
  // token contra `LoyaltyCampaignRecipient.tokenHash`. Con barra final a propósito.
  '/baja/',
  '/api/club/baja/',
  // Inscripción pública a la academia (`/academia/inscripcion/[token]`): la
  // interesada no tiene cuenta ERP; la ruta valida el token contra
  // `CompanySettings.academyEnrollmentToken`. Con barra final a propósito.
  '/academia/',
  // Portal de clientes (`/cliente/[token]`): el cliente no tiene cuenta ERP;
  // la ruta valida el token ella misma contra `Contact.portalTokenHash`.
  '/cliente',
  // Portal de proveedores (`/proveedor`): el proveedor no tiene cuenta ERP; entra con el código que le
  // dio la empresa y las rutas lo validan ellas mismas contra `SupplierPortalAccess.codeHash`.
  '/proveedor',
  // Activos estáticos de marca (logo/ícono de Aether ERP en `public/branding`)
  // — deben verse en TODA la superficie del producto, incluida la pantalla de
  // login, que por definición no tiene sesión.
  '/branding',
  // Políticas de privacidad públicas: la de la empresa cliente (enlazada
  // desde el formulario público de postulación, sin sesión ERP) y la de la
  // propia plataforma Aether (enlazada desde el pie de la landing y el login; el `AetherBadge` ahora lleva a la landing, visible en toda
  // la app, login incluido).
  '/politica-privacidad',
  // Servidor OAuth del conector de IA: los metadatos los pide la IA sin cookies, y `/oauth/*` llega
  // desde otro sitio (la cookie de sesión es `sameSite=strict`); la pantalla de permiso valida la sesión ella misma.
  '/.well-known/oauth-',
  '/oauth/',
  // Aviso de privacidad de los demás formularios públicos (entradas, votos,
  // cuotas, auspiciador, encuesta): la empresa sale del token del enlace.
  '/aviso-privacidad',
  '/aether',
  // Formulario público de derechos sobre datos personales (`/derechos/[token]`):
  // el titular no tiene cuenta ERP; la ruta valida el token contra
  // `CompanySettings.privacyPortalToken`.
  // Con barra final a propósito (como `/web/`): `/derechos-x` no debe quedar público por accidente.
  '/derechos/',
  // Metadatos de rastreo de la landing (`src/app/robots.ts` y
  // `src/app/sitemap.ts`): un buscador los pide sin cookies, así que si
  // cayeran en el redirect a /login la landing quedaría sin robots ni sitemap.
  '/robots.txt',
  '/sitemap.xml',
  // Imagen para compartir en redes (`src/app/opengraph-image.tsx`) y manifest
  // web: los piden WhatsApp, LinkedIn o el navegador, siempre sin sesión.
  '/opengraph-image',
  '/manifest.webmanifest',
  // Service worker de avisos push: el navegador lo revisa en segundo plano
  // y no debe recibir una redirección al login si la sesión ya venció.
  '/sw.js',
  // App del bodeguero (`/bodega`): su manifest y su service worker los pide el
  // navegador en segundo plano, sin sesión garantizada. La pantalla en sí
  // (`/bodega`) SÍ exige sesión y NO está en esta lista.
  '/bodega/manifest.webmanifest',
  '/bodega-sw.js',
  // App del POS (`/pos`): igual que Bodega, el navegador pide su manifest y su
  // service worker sin sesión garantizada. La pantalla (`/pos`) SÍ exige sesión.
  '/pos/manifest.webmanifest',
  '/pos/install-sw.js',
  // Apps Aether Aula (`/aula`, academia) y Aether Puerta (`/puerta`, control de
  // acceso de entradas): mismo caso. Sus pantallas y su ingreso se resuelven abajo.
  '/aula/manifest.webmanifest',
  '/aula/install-sw.js',
  '/puerta/manifest.webmanifest',
  '/puerta/install-sw.js',
];

/** Apps instalables con su propio ingreso (`/<app>/ingresar`) y sin preferencia de entrada guardada. */
const OWN_LOGIN_APPS = ['/aula', '/puerta'] as const;
const ownLoginApp = (pathname: string) => OWN_LOGIN_APPS.find((scope) => pathname === scope || pathname.startsWith(`${scope}/`));

/**
 * Petición que llegó por el dominio propio de un certamen (ej.
 * missuniversotemuco.cl): la raíz muestra su micrositio, los flujos públicos
 * que enlaza (postulación, entradas, votación, pagos) se sirven igual, las
 * páginas internas de un sitio web (`/servicios`) se reescriben a `/sitio/[host]/[page]`, y todo
 * lo demás (login, panel) se manda a la plataforma: el ERP nunca se sirve
 * bajo el dominio de un cliente. Sin base de datos: `/sitio/[host]` resuelve
 * qué certamen es.
 */
function routeCustomDomain(req: NextRequest, host: string): NextResponse {
  const { pathname, search } = req.nextUrl;
  const route = customDomainRoute(pathname);
  if (route.kind === 'site') {
    const url = req.nextUrl.clone();
    url.pathname = `/sitio/${encodeURIComponent(domainFromHost(host))}`;
    return NextResponse.rewrite(url);
  }
  if (route.kind === 'pass') return NextResponse.next();
  if (route.kind === 'page') {
    // Página interna de un sitio web (`minegocio.cl/servicios`): `/sitio/[host]/[page]` decide si existe.
    const url = req.nextUrl.clone();
    url.pathname = `/sitio/${encodeURIComponent(domainFromHost(host))}/${route.slug}`;
    return NextResponse.rewrite(url);
  }
  if (route.kind === 'store') {
    // Ficha de producto o seguimiento de pedido de la tienda de ese dominio: `/sitio/[host]/producto/[id]` decide si existe.
    const url = req.nextUrl.clone();
    url.pathname = `/sitio/${encodeURIComponent(domainFromHost(host))}/${route.prefix}/${route.id}`;
    return NextResponse.rewrite(url);
  }
  if (route.kind === 'seo') {
    // `robots.txt` y `sitemap.xml` del sitio de ese dominio (no los de la plataforma).
    const url = req.nextUrl.clone();
    url.pathname = `/sitio/${encodeURIComponent(domainFromHost(host))}/${route.file}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.redirect(`${platformBaseUrl()}${pathname}${search}`);
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const host = req.headers.get('host');
  // Producción por *.vercel.app → dominio de la plataforma (APP_URL). /api
  // queda fuera del matcher: cron y webhooks ya registrados siguen igual.
  const canonical = canonicalPlatformBase(host);
  if (canonical) return NextResponse.redirect(`${canonical}${pathname}${req.nextUrl.search}`, 308);
  if (!isPlatformHost(host)) return routeCustomDomain(req, host ?? '');

  // The dedicated mobile entry remains inside the installed app's scope.
  if (pathname === '/bodega/ingresar') {
    const response = NextResponse.next();
    response.cookies.set(ERP_ENTRY_COOKIE, 'bodega', ERP_ENTRY_COOKIE_OPTIONS);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  if (pathname === '/control/ingresar') {
    const response = NextResponse.next(); response.cookies.set(ERP_ENTRY_COOKIE,'control',ERP_ENTRY_COOKIE_OPTIONS); response.headers.set('Cache-Control','private, no-store'); return response;
  }
  if (pathname === '/control/manifest.webmanifest' || pathname === '/control/install-sw.js' || pathname === '/apps') return NextResponse.next();
  if (pathname === '/login' && req.nextUrl.searchParams.get('callbackUrl') === '/control') return NextResponse.redirect(new URL('/control/ingresar',req.url));
  const appScope = ownLoginApp(pathname);
  if (appScope && pathname === `${appScope}/ingresar`) {
    const response = NextResponse.next();
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  const loginCallback = pathname === '/login' ? req.nextUrl.searchParams.get('callbackUrl') : null;
  const callbackApp = loginCallback ? OWN_LOGIN_APPS.find((scope) => scope === loginCallback) : undefined;
  if (callbackApp) return NextResponse.redirect(new URL(`${callbackApp}/ingresar`, req.url));
  if (pathname === '/pos/ingresar') {
    const response = NextResponse.next();
    response.cookies.set(ERP_ENTRY_COOKIE, 'pos', ERP_ENTRY_COOKIE_OPTIONS);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  if (pathname === '/login' && req.nextUrl.searchParams.get('callbackUrl') === '/bodega') {
    return NextResponse.redirect(new URL('/bodega/ingresar', req.url));
  }
  if (pathname === '/login' && req.nextUrl.searchParams.get('callbackUrl') === '/pos') {
    return NextResponse.redirect(new URL('/pos/ingresar', req.url));
  }
  if (pathname === '/login') {
    const response = NextResponse.next();
    response.cookies.set(ERP_ENTRY_COOKIE, 'erp', ERP_ENTRY_COOKIE_OPTIONS);
    return response;
  }

  // La raíz del dominio es siempre la landing comercial, también para quien
  // ya tiene sesión: al ERP se entra con el botón "Ingresar" (y /login manda
  // al panel si la sesión sigue vigente). Solo la app de escritorio, que no
  // tiene landing, entra directo al ERP. Nada de esto autoriza: los guards
  // del panel validan la sesión y la empresa.
  if (pathname === '/') {
    const token = req.cookies.get('session')?.value;
    const desktop = /\bAetherDesktop\//i.test(req.headers.get('user-agent') ?? '');
    if (desktop) {
      let destination = '/login';
      if (token) {
        try {
          if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
          const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET));
          if (payload.purpose !== 'session') throw new Error('Token de sesión inválido');
          destination = '/dashboard';
        } catch { /* An expired session still belongs at login, not marketing. */ }
      }
      const response = NextResponse.redirect(new URL(destination, req.url));
      response.headers.set('Cache-Control', 'private, no-store');
      response.cookies.set(ERP_ENTRY_COOKIE, 'erp', ERP_ENTRY_COOKIE_OPTIONS);
      if (token && destination === '/login') response.cookies.delete('session');
      return response;
    }
    return NextResponse.next();
  }

  if (
    pathname === '/conoce-aether' ||
    pathname === '/landing-v2' ||
    // Landing corporativa blanca para compradores B2B: distinta de la
    // cinematográfica de `/`, pero igual de pública (sin sesión).
    // Incluye `/empresas/opengraph-image`: las redes la piden sin sesión.
    pathname === '/empresas' ||
    pathname.startsWith('/empresas/') ||
    // Vitrina de módulos: una página pública por módulo (`/modulos/[slug]`).
    pathname === '/modulos' ||
    pathname.startsWith('/modulos/') ||
    pathname.startsWith('/marketing/') ||
    pathname.startsWith('/downloads/') ||
    pathname.startsWith('/manual/screenshots/') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    PUBLIC_ROUTES.some((route) => pathname.startsWith(route))
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get('session')?.value;

  if (!token) {
    const loginUrl = new URL(pathname === '/bodega' || pathname.startsWith('/bodega/') ? '/bodega/ingresar' : pathname === '/pos' || pathname.startsWith('/pos/') ? '/pos/ingresar' : pathname === '/control' || pathname.startsWith('/control/') ? '/control/ingresar' : appScope ? `${appScope}/ingresar` : '/login', req.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  try {
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    // Defensa en profundidad: el token de challenge de 2FA (totp-challenge.ts)
    // ya está firmado con una clave distinta y por eso falla `jwtVerify` acá
    // mismo, pero este chequeo explícito no depende de que esa separación de
    // claves se mantenga para siempre.
    if (payload.purpose !== 'session') throw new Error('Token de sesión inválido');

    const response = NextResponse.next();
    if (pathname === '/control' || pathname.startsWith('/control/')) response.cookies.set(ERP_ENTRY_COOKIE,'control',ERP_ENTRY_COOKIE_OPTIONS);
    if (pathname === '/pos' || pathname.startsWith('/pos/')) response.cookies.set(ERP_ENTRY_COOKIE, 'pos', ERP_ENTRY_COOKIE_OPTIONS);
    return response;
  } catch {
    const loginUrl = new URL(pathname === '/bodega' || pathname.startsWith('/bodega/') ? '/bodega/ingresar' : pathname === '/pos' || pathname.startsWith('/pos/') ? '/pos/ingresar' : pathname === '/control' || pathname.startsWith('/control/') ? '/control/ingresar' : appScope ? `${appScope}/ingresar` : '/login', req.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete('session');
    return response;
  }
}

export const config = {
  // `/api` queda fuera a propósito: un 307 hacia el HTML de /login es una
  // respuesta inútil para un cliente que espera JSON. Cada route handler bajo
  // src/app/api/** DEBE llamar `requireAuthWithPermission()` por su cuenta y
  // devolver 401/403 con cuerpo JSON. Si agregas una ruta API nueva, ese guard
  // no es opcional.
  // `_vercel` (Web Analytics y Speed Insights) queda fuera: sin sesión, el proxy
  // lo mandaba a /login y en un dominio propio lo reescribía al micrositio.
  // `epione` y `hermes` son otras apps del ecosistema que next.config.js
  // reenvía a su despliegue: tienen su propio acceso, el del ERP no aplica.
  matcher: ['/((?!api|epione|hermes|_next/static|_next/image|_vercel|favicon.ico).*)'],
};
