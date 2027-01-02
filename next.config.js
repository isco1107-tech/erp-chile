/**
 * CSP del documento HTML propio de un sitio web (`/web/[slug]/raw`). DEBE ser
 * idéntica a `SANDBOX_CSP` de src/lib/web-sites/html.ts (un test las compara).
 * Va acá y no solo en el route handler porque Next aplica primero las cabeceras
 * globales de `/:path*` y no deja que el handler las reemplace: sin esta
 * entrada, el HTML de un cliente correría con la CSP global (scripts permitidos)
 * y con el origen de la plataforma. Ver docs/adr/0003.
 */
const WEB_SITE_SANDBOX_CSP = [
  'sandbox allow-popups allow-popups-to-escape-sandbox',
  "default-src 'none'",
  "script-src 'none'",
  "style-src 'unsafe-inline'",
  'img-src https: data:',
  'font-src https: data:',
  'media-src https:',
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ');

/**
 * CSP de la página puente hacia Webpay (`/api/public/store/webpay/start`). DEBE ser
 * idéntica a `WEBPAY_BRIDGE_CSP` de src/lib/ecommerce/webpay-bridge.ts (un test las
 * compara). La global solo deja enviar formularios al propio origen (`form-action
 * 'self'`), lo que bloquearía el POST a Transbank; esta lo permite SOLO hacia sus
 * hosts, sin más recursos que el script de una línea (por su hash).
 */
const WEBPAY_BRIDGE_CSP = [
  "default-src 'none'",
  "script-src 'sha256-L4apREZm//cGgtIun4wuxOMRgynVrFlN3eegGdr86Ow='",
  "style-src 'unsafe-inline'",
  'form-action https://webpay3g.transbank.cl https://webpay3gint.transbank.cl',
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Productos del ecosistema servidos bajo el dominio de Aether
 * (aetherp.online/epione y aetherp.online/hermes). Cada uno es su propio
 * despliegue de Agenda Salud con basePath = el prefijo (VITE_BASE_PATH), así
 * que el rewrite conserva la ruta completa. Hermes solo se enruta si existe su
 * despliegue (HERMES_ORIGIN). Esas rutas traen sus propias cabeceras de
 * seguridad: la CSP global del ERP NO se les aplica (ver headers()).
 */
const ECOSYSTEM_ZONES = [
  { prefix: '/epione', origin: process.env.EPIONE_ORIGIN ?? 'https://agendasalud-plataforma-web-patient.vercel.app' },
  { prefix: '/hermes', origin: process.env.HERMES_ORIGIN ?? '' },
]
  .map((zone) => ({ ...zone, origin: zone.origin.replace(/\/+$/, '') }))
  .filter((zone) => /^https?:\/\//.test(zone.origin));

/**
 * CSP global de la app. Se arma con una función porque las rutas que sirven un PDF
 * para verlo en el navegador (comprobantes de pago) necesitan `object-src 'self'`:
 * el visor de PDF de Chrome/Edge se monta como un plugin embebido y con
 * `object-src 'none'` la pestaña queda en blanco. Todo lo demás es idéntico.
 */
/**
 * Origen público de R2 (`R2_PUBLIC_URL`), si está configurado: los videos de
 * fondo de los sitios web se sirven desde ahí o desde Vercel Blob (legado).
 */
function r2MediaOrigin() {
  try {
    return process.env.R2_PUBLIC_URL ? ` ${new URL(process.env.R2_PUBLIC_URL).origin}` : '';
  } catch {
    return '';
  }
}

function appCsp(objectSrc) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"} https://challenges.cloudflare.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
    "font-src 'self'",
    // Videos de fondo de los sitios web: solo de nuestro almacenamiento (ver `backgroundVideoSource`).
    `media-src 'self' https://*.public.blob.vercel-storage.com${r2MediaOrigin()}`,
    "connect-src 'self' https://generativelanguage.googleapis.com https://challenges.cloudflare.com",
    "frame-src 'self' https://challenges.cloudflare.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com/maps https://open.spotify.com https://w.soundcloud.com https://calendly.com https://docs.google.com/forms/ https://calendar.google.com/calendar/",
    `object-src ${objectSrc}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

// Vercel's Linux runtime uses glibc. Sharp's broad optional-dependency trace
// also includes musl and WASM binaries that this runtime never loads. Detect
// glibc rather than excluding binaries for developers running another platform.
const usesGlibc = process.platform === 'linux' && Boolean(process.report?.getReport().header.glibcVersionRuntime);
const unusedSharpBinaries = usesGlibc ? [
  './node_modules/@img/sharp-linuxmusl-*/**/*',
  './node_modules/@img/sharp-libvips-linuxmusl-*/**/*',
  './node_modules/@img/sharp-wasm32/**/*',
] : [];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Dominio de la plataforma para los enlaces que se copian desde el panel
  // (ver src/lib/public-url.ts). Es una URL pública, no un secreto.
  env: { NEXT_PUBLIC_APP_URL: process.env.APP_URL ?? '' },
  // La descarga del manual en Word lee las capturas desde `public/` con `fs`:
  // en Vercel `public/` se sirve desde el CDN y no entra sola a la función.
  outputFileTracingIncludes: {
    '/api/manual/docx': ['./public/manual/screenshots/**/*'],
    // La imagen para compartir de un certamen dibuja su logo.
    '/certamen/**': ['./public/branding/certamenes/**/*'],
  },
  outputFileTracingExcludes: {
    '/*': unusedSharpBinaries,
    // Next also traces its base server separately from individual routes.
    'next-server': unusedSharpBinaries,
    '/api/manual/docx': ['./public/downloads/**/*', './public/marketing/**/*'],
  },
  async redirects() {
    // Keep existing download buttons/bookmarks. Large installers are delivered
    // by GitHub Releases rather than stored in every Vercel deployment.
    const releases = [
      ...require('./public/downloads/releases.json'),
      ...require('./public/downloads/pos-releases.json'),
    ];
    return releases.filter((release) => release.url).map((release) => ({
      source: `/downloads/${release.file}`,
      destination: release.url,
      // This stable path points to the current version; never cache it forever.
      permanent: false,
    }));
  },
  async rewrites() {
    return {
      beforeFiles: ECOSYSTEM_ZONES.flatMap(({ prefix, origin }) => [
        { source: prefix, destination: `${origin}${prefix}` },
        { source: `${prefix}/:path*`, destination: `${origin}${prefix}/:path*` },
      ]),
    };
  },
  async headers() {
    return [
      {
        // Fotogramas del hero: las URLs llevan ?v=<hash del contenido>
        // (scripts/generate-cinematic-frames.cjs), así que no cambian nunca.
        source: '/marketing/cinematic/seq/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // Imágenes de los sitios web que viajan con el código: una que cambia estrena nombre.
        source: '/branding/sitios/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/downloads/:path*',
        headers: [
          { key: 'Content-Disposition', value: 'attachment' },
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
      {
        // No incluye /api/agents/run (SSE) a propósito: una CSP restrictiva no
        // le afecta, pero mantenerla explícita en todas las rutas simplifica
        // el razonamiento — es la misma política en toda la app.
        // Excluye /epione y /hermes: son otras apps (ver ECOSYSTEM_ZONES) con
        // su propia CSP; sumarles esta bloquearía su API y su autenticación.
        source: '/((?!epione(?:/|$)|hermes(?:/|$)).*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // ── CSP ──────────────────────────────────────────────────────────
          // `unsafe-inline` es necesario para Next.js sin nonce (la hidratación
          // inyecta scripts inline). `unsafe-eval` solo en desarrollo (lo usa
          // la recarga en caliente de React): en producción no se necesita y
          // quitarlo deja sin `eval`/`new Function` a un XSS. `base-uri 'self'`
          // y `form-action 'self'` son las directivas más valiosas que no
          // rompen compatibilidad: impiden ataques de base-tag hijacking y
          // data exfiltration vía forms respectivamente.
          //
          // `frame-ancestors 'self'` reemplaza a X-Frame-Options (obsoleto) y
          // bloquea clickjacking. `img-src` incluye Vercel Blob (logos/fotos)
          // y data:/blob: (thumbnails generados). `connect-src` permite la API
          // de Gemini (módulo de agentes de IA).
          //
          // `challenges.cloudflare.com` es Cloudflare Turnstile (login y
          // postulación de candidatas, ver src/lib/security/turnstile.ts): su
          // script, su iframe y su verificación. Solo se usa si están las
          // llaves; permitirlo siempre no abre nada más.
          // `frame-src` suma YouTube (sin cookies), Vimeo y Google Maps, y los
          // servicios de la sección "Incrustar" (Spotify, SoundCloud, Calendly,
          // Google Forms y Google Calendar): son los únicos orígenes que los
          // sitios web de los clientes pueden incrustar (ver `videoEmbed`,
          // `mapEmbedUrl` y `embedFrom`/`EMBED_ORIGINS` en
          // src/lib/web-sites/urls.ts, que arman el iframe solo con esos hosts y
          // con las piezas extraídas del enlace). El contenido del iframe corre
          // en el origen de ellos, no en el nuestro, y el iframe va con `sandbox`.
          // `object-src 'none'` bloquea plugins (Flash/PDF embebido como
          // vector de XSS) y `upgrade-insecure-requests` sube a HTTPS cualquier
          // recurso http:// que se haya colado.
          { key: 'Content-Security-Policy', value: appCsp("'none'") },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Sin geolocalización/cámara/micrófono/USB/Bluetooth en ninguna pantalla del ERP (el POS
          // independiente abre USB y Bluetooth más abajo).
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), browsing-topics=()' },
          // Aísla la ventana de otras pestañas de origen distinto (Spectre /
          // tabnabbing) sin romper ventanas emergentes propias (OAuth, pago).
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          // HSTS solo se respeta sobre HTTPS igualmente; en dev por HTTP el
          // navegador la ignora, así que no hace falta condicionarla a NODE_ENV.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        ],
      },
      {
        // Comprobantes de pago en PDF (se abren en la pestaña del navegador): misma política
        // que la global salvo `object-src 'self'`, sin el cual el visor de PDF no se muestra.
        // Van DESPUÉS de la global a propósito (con la misma clave gana la última).
        source: '/api/member-billing/payments/:id/receipt',
        headers: [{ key: 'Content-Security-Policy', value: appCsp("'self'") }],
      },
      {
        source: '/api/payment-plans/online-payments/:orderId/receipt',
        headers: [{ key: 'Content-Security-Policy', value: appCsp("'self'") }],
      },
      {
        source: '/api/public/installments/orders/:accessToken/receipt',
        headers: [{ key: 'Content-Security-Policy', value: appCsp("'self'") }],
      },
      {
        // App del bodeguero: es la única parte del producto que usa la cámara
        // (fotos de productos y lectura de códigos de barras). Va DESPUÉS de la
        // global a propósito (la última gana); repite la política completa y
        // solo abre `camera` al propio origen.
        source: '/bodega/:path*',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), browsing-topics=()' },
        ],
      },
      {
        // Aether Puerta (control de acceso de entradas): lee el QR de cada entrada con la
        // cámara del celular. Igual que Bodega: repite la política completa y solo abre
        // `camera` al propio origen.
        source: '/puerta/:path*',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), browsing-topics=()' },
        ],
      },
      {
        // Punto de venta independiente: el cajón y la impresora pueden conectarse por USB directo
        // (WebUSB) o por Bluetooth (Web Bluetooth), así que abre `usb` y `bluetooth` al propio
        // origen. Va DESPUÉS de la global (la última gana) y repite la política completa. El resto
        // del ERP sigue sin USB ni Bluetooth; el POS dentro del panel (`/dashboard/pos`) usa puerto
        // serie o la impresora del sistema.
        source: '/pos/:path*',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(self), bluetooth=(self), browsing-topics=()' },
        ],
      },
      {
        // Va DESPUÉS de la global a propósito: con la misma clave repetida gana la última.
        source: '/web/:slug/raw',
        headers: [
          { key: 'Content-Security-Policy', value: WEB_SITE_SANDBOX_CSP },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
      {
        // Puente hacia Webpay: también DESPUÉS de la global (la última gana).
        source: '/api/public/store/webpay/start',
        headers: [
          { key: 'Content-Security-Policy', value: WEBPAY_BRIDGE_CSP },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
