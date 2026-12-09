/**
 * Rate limiter in-memory con sliding window, pensado para frenar ataques no
 * distribuidos contra endpoints públicos de autenticación.
 *
 * Limitaciones conocidas en Vercel Serverless:
 * - Cada instancia de función tiene su propio `globalThis`, así que un atacante
 *   distribuido cuyas requests caigan en instancias distintas no comparte
 *   contadores. Para rate limiting distribuido real se necesita Vercel WAF o
 *   Upstash Redis.
 * - Dentro de una misma instancia, la protección es real: una ráfaga desde una
 *   sola IP que caiga en la misma instancia se bloquea correctamente.
 *
 * Es "algo es mejor que nada" sin dependencias externas. El comentario explica
 * las limitaciones para que nadie asuma que esto detiene todo.
 */

interface WindowEntry {
  /** Timestamps de cada request dentro de la ventana actual. */
  timestamps: number[];
  /** Ventana propia de esta clave: la limpieza la respeta aunque la dispare otra configuración. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Cuántos requests quedan en la ventana actual. */
  remaining: number;
  /** Cuándo se puede reintentar (epoch ms), si fue bloqueado. */
  retryAfterMs: number | null;
  /** Máximo de requests permitidos en la ventana. */
  limit: number;
}

export interface RateLimitConfig {
  /** Clave que identifica la "dimensión" del rate limit (ej. 'login-ip', 'reset-ip'). */
  prefix: string;
  /** Máximo de requests permitidos dentro de la ventana. */
  limit: number;
  /** Tamaño de la ventana en milisegundos. */
  windowMs: number;
}

// ─── Store global (persiste entre requests dentro de la misma instancia) ─────

const STORE_KEY = '__erp_rate_limit_store__';
const CLEANUP_INTERVAL_MS = 60_000;

interface RateLimitStore {
  entries: Map<string, WindowEntry>;
  lastCleanup: number;
}

function getStore(): RateLimitStore {
  const g = globalThis as unknown as Record<string, RateLimitStore>;
  if (!g[STORE_KEY]) {
    g[STORE_KEY] = { entries: new Map(), lastCleanup: Date.now() };
  }
  return g[STORE_KEY];
}

/**
 * Elimina entradas cuya ventana ya expiró. Se ejecuta como máximo una vez cada
 * `CLEANUP_INTERVAL_MS` para no penalizar cada request.
 *
 * Cada entrada se juzga contra SU propia ventana. Antes se usaba la ventana de
 * la request que disparaba la limpieza: un login (1 min) borraba contadores de
 * una hora (postulaciones, compras públicas) y un atacante podía resetear su
 * propio bloqueo con una request a otra ruta (SEG-09).
 */
function maybeCleanup(store: RateLimitStore, now: number): void {
  if (now - store.lastCleanup < CLEANUP_INTERVAL_MS) return;
  store.lastCleanup = now;

  for (const [key, entry] of store.entries) {
    const newest = entry.timestamps[entry.timestamps.length - 1];
    if (newest === undefined || now - newest > entry.windowMs) {
      store.entries.delete(key);
    }
  }
}

/**
 * Comprueba y registra un intento contra el rate limiter.
 *
 * @param identifier - Clave única (ej. la IP del cliente).
 * @param config     - Configuración de la ventana.
 * @returns          - Si el request fue permitido o bloqueado.
 */
export function checkRateLimit(identifier: string, config: RateLimitConfig): RateLimitResult {
  const store = getStore();
  const now = Date.now();
  const key = `${config.prefix}:${identifier}`;

  maybeCleanup(store, now);

  let entry = store.entries.get(key);
  if (!entry) {
    entry = { timestamps: [], windowMs: config.windowMs };
    store.entries.set(key, entry);
  }

  // Descartar timestamps fuera de la ventana actual (sliding window).
  const windowStart = now - config.windowMs;
  entry.timestamps = entry.timestamps.filter((t) => t > windowStart);

  if (entry.timestamps.length >= config.limit) {
    // Bloqueado: el usuario ha superado el límite.
    const oldestInWindow = entry.timestamps[0]!;
    const retryAfterMs = oldestInWindow + config.windowMs;
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs,
      limit: config.limit,
    };
  }

  // Permitido: registrar el timestamp.
  entry.timestamps.push(now);

  return {
    allowed: true,
    remaining: config.limit - entry.timestamps.length,
    limit: config.limit,
    retryAfterMs: null,
  };
}

/**
 * Consulta si un identificador todavía tiene cupo, SIN registrar un intento.
 * Para límites que solo deben contar lo que salió bien (ej. postulaciones
 * enviadas): se consulta al inicio con esto y se registra con
 * `checkRateLimit` recién cuando la operación tuvo éxito.
 */
export function peekRateLimit(identifier: string, config: RateLimitConfig): RateLimitResult {
  const store = getStore();
  const now = Date.now();
  const entry = store.entries.get(`${config.prefix}:${identifier}`);
  const recent = entry ? entry.timestamps.filter((t) => t > now - config.windowMs) : [];
  if (recent.length >= config.limit) {
    return { allowed: false, remaining: 0, retryAfterMs: recent[0]! + config.windowMs, limit: config.limit };
  }
  return { allowed: true, remaining: config.limit - recent.length, retryAfterMs: null, limit: config.limit };
}

/**
 * Resetea el contador de un identificador. Útil para tests.
 */
export function resetRateLimit(identifier: string, prefix: string): void {
  const store = getStore();
  store.entries.delete(`${prefix}:${identifier}`);
}

/**
 * Limpia todo el store. Solo para tests.
 */
export function clearAllRateLimits(): void {
  const store = getStore();
  store.entries.clear();
}

// ─── Configuraciones predefinidas para rutas de autenticación ────────────────

/** Login: 10 requests por minuto por IP. */
export const LOGIN_RATE_LIMIT: RateLimitConfig = {
  prefix: 'login-ip',
  limit: 10,
  windowMs: 60_000,
};

/** TOTP verification: 10 requests por minuto por IP. */
export const TOTP_RATE_LIMIT: RateLimitConfig = {
  prefix: 'totp-ip',
  limit: 10,
  windowMs: 60_000,
};

/** Password reset: 3 requests cada 5 minutos por IP. */
export const RESET_RATE_LIMIT: RateLimitConfig = {
  prefix: 'reset-ip',
  limit: 3,
  windowMs: 5 * 60_000,
};

/** Postulación pública de candidatas: 5 envíos por hora por IP (Sección 3
 * del módulo — "Límite de envíos por IP contra spam automatizado"). */
export const CANDIDATE_APPLICATION_RATE_LIMIT: RateLimitConfig = {
  prefix: 'candidate-apply-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/**
 * Intentos de postulación (válidos o no) por IP. `CANDIDATE_APPLICATION_RATE_LIMIT`
 * cuenta solo las postulaciones enviadas con éxito: antes contaba todo, y una
 * candidata que corregía un error de validación un par de veces (o todo un
 * casting conectado al mismo Wi-Fi) quedaba bloqueada una hora. Este tope
 * más holgado sigue frenando a un bot que martilla el endpoint.
 */
export const CANDIDATE_APPLICATION_ATTEMPT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'candidate-apply-attempt-ip',
  limit: 40,
  windowMs: 60 * 60_000,
};

/** Foto que sube la postulante desde el formulario público: 15 por hora por IP (cubre reintentos y cambiar de foto). */
export const CANDIDATE_PHOTO_UPLOAD_RATE_LIMIT: RateLimitConfig = {
  prefix: 'candidate-photo-ip',
  limit: 15,
  windowMs: 60 * 60_000,
};

/** Compra pública de entradas (`/api/public/tickets/[token]/purchase`): 5
 * órdenes por hora por IP — mismo criterio y misma cifra que la postulación
 * de candidatas, es el mismo tipo de endpoint público sin sesión. */
export const TICKET_PURCHASE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'ticket-purchase-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Formulario "Quiero auspiciar" del micrositio de un certamen
 * (`/api/public/pageants/[slug]/sponsor-lead`): pocas solicitudes legítimas
 * por hora desde una misma conexión; más que eso es spam contra el CRM. */
export const SPONSOR_LEAD_RATE_LIMIT: RateLimitConfig = {
  prefix: 'sponsor-lead-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Solicitud de contratación de módulos desde el panel
 * (`requestModulesAction`): clave por empresa, no por IP — ya hay sesión y
 * varias personas de una misma empresa comparten salida a internet. Pocas
 * solicitudes legítimas por hora; más es insistencia o un script. */
export const MODULE_REQUEST_RATE_LIMIT: RateLimitConfig = {
  prefix: 'module-request-company',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Acciones de «Suscripción y pagos» (suscribirse, cambiar tarjeta, cancelar): por empresa. Cada una crea un link de
 * inscripción o toca el cobro en el servicio de cobros; más de 10 por hora es un script o un doble clic repetido. */
export const BILLING_ACTION_RATE_LIMIT: RateLimitConfig = {
  prefix: 'billing-action-company',
  limit: 10,
  windowMs: 60 * 60_000,
};

/** Compra pública de votos (`/api/public/votes/[token]/purchase`): mismo
 * criterio que `TICKET_PURCHASE_RATE_LIMIT`. */
export const VOTE_PURCHASE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'vote-purchase-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Webhook entrante de automatización externa (`POST /api/webhooks`):
 * clave por companyId (no por IP) porque n8n/Zapier suele correr desde IPs
 * fijas de infraestructura compartida entre muchos clientes de ese
 * proveedor — limitar por IP ahí penalizaría a todas las empresas que usan
 * el mismo proveedor de automatización. 60/min alcanza sobrado para
 * conciliación bancaria real y frena un loop de reintentos descontrolado. */
/** API para la caja de Hermes (`/api/hermes/v1/*`): por empresa (la llave la identifica). */
export const HERMES_LINK_RATE_LIMIT: RateLimitConfig = {
  prefix: 'hermes-link-company',
  limit: 120,
  windowMs: 60_000,
};

/**
 * Antes de buscar la llave: frena a quien prueba llaves al azar. Generoso porque todas las
 * empresas de Hermes llegan desde los mismos servidores de su API.
 */
export const HERMES_LINK_IP_RATE_LIMIT: RateLimitConfig = {
  prefix: 'hermes-link-ip',
  limit: 600,
  windowMs: 60_000,
};

export const N8N_WEBHOOK_RATE_LIMIT: RateLimitConfig = {
  prefix: 'n8n-webhook-company',
  limit: 60,
  windowMs: 60_000,
};

/** Asistente con la clave propia de la persona (Claude o GPT): lo que gasta es suyo. */
export const PERSONAL_AI_RATE_LIMIT: RateLimitConfig = {
  prefix: 'personal-ai-user',
  limit: 15,
  windowMs: 60_000,
};

/** Probar una clave de API contra el proveedor. */
export const PERSONAL_AI_CONNECT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'personal-ai-connect-user',
  limit: 8,
  windowMs: 60_000,
};

/**
 * Asistente (`/api/ai/manual-assistant`): no exige ningún módulo contratado
 * ni permiso puntual para abrirse — cualquier usuario autenticado de
 * cualquier empresa puede llamarlo. Todos los usos de IA comparten la misma
 * cuota (Gemini gratuito ~10 req/min para TODA la plataforma, ver
 * `gemini-agent.ts`), así que sin un límite por usuario acá, un solo usuario
 * podría acaparar esa cuota y dejar sin respuesta a los agentes de otras
 * empresas. Por identificador de usuario
 * (`session.id`), no por IP: es una ruta autenticada.
 */
export const MANUAL_ASSISTANT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'manual-assistant-user',
  limit: 5,
  windowMs: 60_000,
};

/** Confirmación de una acción propuesta por el asistente — límite aparte del
 * de `MANUAL_ASSISTANT_RATE_LIMIT` (que cubre las consultas al modelo), para
 * frenar reintentos automatizados contra el endpoint que sí escribe en la
 * base de datos. */
export const MANUAL_ASSISTANT_CONFIRM_RATE_LIMIT: RateLimitConfig = {
  prefix: 'manual-assistant-confirm-user',
  limit: 10,
  windowMs: 60_000,
};

/** Conector de IA: registro de aplicaciones y canje de tokens (rutas públicas, por IP). */
export const MCP_OAUTH_REGISTER_RATE_LIMIT: RateLimitConfig = { prefix: 'mcp-oauth-register-ip', limit: 20, windowMs: 60 * 60_000 };
export const MCP_OAUTH_TOKEN_RATE_LIMIT: RateLimitConfig = { prefix: 'mcp-oauth-token-ip', limit: 120, windowMs: 60_000 };
/** Registros que una IA conectada puede crear por persona: frena un modelo en bucle. */
export const MCP_WRITE_RATE_LIMIT: RateLimitConfig = { prefix: 'mcp-write-user', limit: 15, windowMs: 60_000 };

/**
 * App del bodeguero (`/api/bodega/*`). Son rutas autenticadas, así que el
 * límite es por usuario (o por empresa), no por IP: toda una bodega comparte la
 * misma salida a internet. Son topes de cortesía delante del control de cuota de
 * la IA (`budget.ts`), que es el que protege a Gemini.
 */
export const WAREHOUSE_IDENTIFY_RATE_LIMIT: RateLimitConfig = {
  prefix: 'warehouse-identify-user',
  limit: 20,
  windowMs: 60_000,
};
export const WAREHOUSE_IDENTIFY_COMPANY_RATE_LIMIT: RateLimitConfig = {
  prefix: 'warehouse-identify-company',
  limit: 60,
  windowMs: 60_000,
};
export const WAREHOUSE_LOOKUP_RATE_LIMIT: RateLimitConfig = {
  prefix: 'warehouse-lookup-user',
  limit: 180,
  windowMs: 60_000,
};
export const WAREHOUSE_SYNC_RATE_LIMIT: RateLimitConfig = {
  prefix: 'warehouse-sync-user',
  limit: 60,
  windowMs: 60_000,
};
export const WAREHOUSE_PHOTO_RATE_LIMIT: RateLimitConfig = {
  prefix: 'warehouse-photo-user',
  limit: 30,
  windowMs: 60_000,
};

/** Descarga del manual en Word (`GET /api/manual/docx`): arma el archivo con
 * todas las capturas en cada pedido, así que se limita por usuario para que un
 * doble clic insistente o un script no lo genere decenas de veces seguidas. */
export const MANUAL_DOCX_RATE_LIMIT: RateLimitConfig = {
  prefix: 'manual-docx-user',
  limit: 6,
  windowMs: 60_000,
};

/** Formulario comercial del landing (`POST /api/public/leads`): público y sin
 * sesión, mismo criterio que las postulaciones — 5 solicitudes por hora por IP
 * alcanzan para cualquier persona real y frenan el spam automatizado. */
export const SALES_LEAD_RATE_LIMIT: RateLimitConfig = {
  prefix: 'sales-lead-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Visita al landing desde una campaña del marketing propio de Aether
 * (`POST /api/public/marketing/visit`, ADR 0015): el navegador avisa una vez
 * por campaña y pestaña, así que 30 por hora alcanzan a una persona que abre
 * varias publicaciones y frenan a quien quiera inflar las visitas. */
export const MARKETING_VISIT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'marketing-visit-ip',
  limit: 30,
  windowMs: 60 * 60_000,
};

/** Cotización de módulos desde la vitrina de la landing
 * (`POST /api/public/module-quote`): mismo criterio que el formulario
 * comercial, con su propio contador para que uno no agote al otro. */
export const MODULE_QUOTE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'module-quote-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Portal público de pago de cuotas, consulta por RUT
 * (`/api/public/installments/[token]/lookup`): el RUT no es secreto, así que
 * el límite apunta a frenar el barrido de RUTs, no a una familia que
 * consulta varias veces. */
export const INSTALLMENT_LOOKUP_RATE_LIMIT: RateLimitConfig = {
  prefix: 'installment-lookup-ip',
  limit: 30,
  windowMs: 15 * 60_000,
};

/** Portal de cuotas: consultas por RUT dentro de UN portal (impide adivinar la fecha de nacimiento de una candidata conocida). */
/**
 * Correos de confirmación que salen a la dirección que ESCRIBIÓ un visitante
 * (postulación, "quiero auspiciar"): como máximo 2 al día por destinatario y
 * empresa, aunque lleguen desde muchas IP. Sin esto, el formulario servía para
 * mandar correo con el remitente de la empresa a cualquier víctima. La
 * solicitud se registra igual; solo se omite el correo.
 */
export const VISITOR_CONFIRMATION_EMAIL_RATE_LIMIT: RateLimitConfig = {
  prefix: 'visitor-confirmation-email',
  limit: 2,
  windowMs: 24 * 60 * 60_000,
};

export const INSTALLMENT_LOOKUP_RUT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'installment-lookup-rut',
  limit: 10,
  windowMs: 60 * 60_000,
};

/** Portal de cuotas: consultas totales por portal (un barrido de RUTs desde muchas IP choca acá). */
export const INSTALLMENT_LOOKUP_TOKEN_RATE_LIMIT: RateLimitConfig = {
  prefix: 'installment-lookup-token',
  limit: 300,
  windowMs: 60 * 60_000,
};

/** Formulario público de solicitudes de derechos sobre datos personales: pocas por IP, es un trámite, no una consulta. */
export const PRIVACY_REQUEST_RATE_LIMIT: RateLimitConfig = {
  prefix: 'privacy-request-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/**
 * Mismo formulario, por enlace (empresa) y por correo del solicitante: el tope por IP no basta
 * si alguien rota de dirección. Frenan el spam de solicitudes y de acuses a un tercero.
 */
export const PRIVACY_REQUEST_TOKEN_RATE_LIMIT: RateLimitConfig = {
  prefix: 'privacy-request-token',
  limit: 30,
  windowMs: 60 * 60_000,
};
export const PRIVACY_REQUEST_EMAIL_RATE_LIMIT: RateLimitConfig = {
  prefix: 'privacy-request-email',
  limit: 3,
  windowMs: 24 * 60 * 60_000,
};

/** Portal público de pago de cuotas, creación del cobro en la pasarela. */
export const INSTALLMENT_CHECKOUT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'installment-checkout-ip',
  limit: 10,
  windowMs: 60 * 60_000,
};

/** Página de estado del pago: cada consulta de una orden en curso pregunta a
 * Khipu, y la página refresca sola unos minutos mientras espera. */
export const INSTALLMENT_STATUS_RATE_LIMIT: RateLimitConfig = {
  prefix: 'installment-status-ip',
  limit: 120,
  windowMs: 10 * 60_000,
};

/** Portal del trabajador (`/trabajador/[token]`): lecturas por IP. El token es
 * secreto y largo, así que el límite apunta a frenar barridos, no a quien
 * revisa sus liquidaciones varias veces. */
export const EMPLOYEE_PORTAL_RATE_LIMIT: RateLimitConfig = {
  prefix: 'employee-portal-ip',
  limit: 60,
  windowMs: 15 * 60_000,
};

/** Portal del trabajador: solicitudes de vacaciones o permisos por token. */
export const EMPLOYEE_PORTAL_REQUEST_RATE_LIMIT: RateLimitConfig = {
  prefix: 'employee-portal-request',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Seguimiento público de servicio técnico: vistas por IP. */
export const SERVICE_TRACKING_RATE_LIMIT: RateLimitConfig = {
  prefix: 'service-tracking-ip',
  limit: 60,
  windowMs: 15 * 60_000,
};

/** Seguimiento público de servicio técnico: responder un presupuesto. */
export const SERVICE_ESTIMATE_DECISION_RATE_LIMIT: RateLimitConfig = {
  prefix: 'service-estimate-decision',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Portal de clientes: vistas por IP. */
export const CUSTOMER_PORTAL_RATE_LIMIT: RateLimitConfig = {
  prefix: 'customer-portal-ip',
  limit: 90,
  windowMs: 15 * 60_000,
};

/** Formulario de contacto de un sitio web publicado: mensajes por IP. Pocos
 * mensajes legítimos por hora desde una misma conexión; más es spam. */
export const WEB_SITE_CONTACT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'web-site-contact-ip',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Mismo formulario, por sitio: tope global para que un ataque distribuido no
 * llene la bandeja ni el correo de una empresa. */
export const WEB_SITE_CONTACT_SITE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'web-site-contact-site',
  limit: 60,
  windowMs: 60 * 60_000,
};

/** Tienda en línea: cotizar el carrito (lee catálogo y stock) por IP. Un comprador cambia cantidades muchas veces. */
export const STORE_QUOTE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'store-quote-ip',
  limit: 120,
  windowMs: 10 * 60_000,
};

/** Tienda en línea: crear pedidos por IP. Un comprador real hace pocos; más es un bot probando tarjetas o agotando stock.
 * No puede ser muy bajo: las redes móviles comparten una IP entre muchos clientes y no deben bloquearse entre sí
 * (el tope por tienda, más abajo, frena el ataque distribuido). */
export const STORE_CHECKOUT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'store-checkout-ip',
  limit: 20,
  windowMs: 60 * 60_000,
};

/** Mismo flujo, por tienda: tope global para que un ataque distribuido no reserve todo el stock ni llene la bandeja. */
export const STORE_CHECKOUT_SITE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'store-checkout-site',
  limit: 120,
  windowMs: 60 * 60_000,
};

/** Tienda en línea: abrir de nuevo el pago de un pedido y ver su seguimiento (consulta a la pasarela) por IP. */
export const STORE_ORDER_RATE_LIMIT: RateLimitConfig = {
  prefix: 'store-order-ip',
  limit: 60,
  windowMs: 10 * 60_000,
};

/** Tienda en línea: aviso de Khipu y regreso de Webpay por IP. Cada uno provoca una consulta a la pasarela con la llave de la empresa, así que no puede ser ilimitado; el tope de aviso es holgado porque Khipu notifica desde pocas direcciones. */
export const STORE_GATEWAY_NOTIFY_RATE_LIMIT: RateLimitConfig = {
  prefix: 'store-gateway-notify-ip',
  limit: 600,
  windowMs: 10 * 60_000,
};

/** Portal de cuotas: aviso de Khipu por IP (mismo criterio que la tienda: cada aviso consulta a Khipu con la llave de la empresa). */
export const INSTALLMENT_KHIPU_NOTIFY_RATE_LIMIT: RateLimitConfig = {
  prefix: 'installment-khipu-notify-ip',
  limit: 600,
  windowMs: 10 * 60_000,
};

export const STORE_GATEWAY_RETURN_RATE_LIMIT: RateLimitConfig = {
  prefix: 'store-gateway-return-ip',
  limit: 60,
  windowMs: 10 * 60_000,
};

/** Encuesta pública de satisfacción: vistas por IP. */
export const SURVEY_VIEW_RATE_LIMIT: RateLimitConfig = {
  prefix: 'survey-view-ip',
  limit: 60,
  windowMs: 15 * 60_000,
};

/**
 * Baja de las ofertas del club (`/baja/[token]` y la baja en un clic): por
 * enlace, no por IP, porque la baja en un clic la piden los servidores del
 * proveedor de correo (Gmail, Outlook) desde pocas IP compartidas.
 */
export const CLUB_UNSUBSCRIBE_RATE_LIMIT: RateLimitConfig = {
  prefix: 'club-unsubscribe-token',
  limit: 20,
  windowMs: 60 * 60_000,
};

/** Encuesta pública de satisfacción: envíos por IP y enlace. */
export const SURVEY_SUBMIT_RATE_LIMIT: RateLimitConfig = {
  prefix: 'survey-submit',
  limit: 5,
  windowMs: 60 * 60_000,
};

/** Inscripción pública a la academia: envíos por IP. Una familia puede inscribir
 * a unas pocas hermanas desde la misma conexión; más es spam. */
export const ACADEMY_APPLICATION_RATE_LIMIT: RateLimitConfig = {
  prefix: 'academy-application-ip',
  // Un curso completo puede inscribirse en clase escaneando el QR desde el
  // mismo Wi-Fi (una sola IP). El tope por empresa y por hora sigue en 60.
  limit: 20,
  windowMs: 60 * 60_000,
};

/** Asistencia con QR, por IP: un curso entero suele compartir el Wi-Fi de la academia. */
export const ACADEMY_CHECK_IN_IP_RATE_LIMIT: RateLimitConfig = {
  prefix: 'academy-check-in-ip',
  limit: 60,
  windowMs: 10 * 60_000,
};

/**
 * RUT válidos que no están en el grupo, por IP: frena a quien prueba RUT para
 * saber quién es alumna. Un RUT mal escrito casi nunca cuenta (lo ataja el
 * dígito verificador antes), y el curso comparte la IP: por eso no es menor.
 */
export const ACADEMY_CHECK_IN_MISS_RATE_LIMIT: RateLimitConfig = {
  prefix: 'academy-check-in-miss',
  limit: 30,
  windowMs: 10 * 60_000,
};

/** Por QR: tope total, para que un QR que circuló no sirva para probar RUT en masa. */
export const ACADEMY_CHECK_IN_LINK_RATE_LIMIT: RateLimitConfig = {
  prefix: 'academy-check-in-link',
  limit: 400,
  windowMs: 60 * 60_000,
};

/** Mismo formulario, por empresa: tope global para que un ataque distribuido no llene la bandeja. */
export const ACADEMY_APPLICATION_COMPANY_RATE_LIMIT: RateLimitConfig = {
  prefix: 'academy-application-company',
  limit: 60,
  windowMs: 60 * 60_000,
};

/**
 * Portal de proveedores (`/proveedor`): intentos con un código, por IP. Es más estricto que el del
 * cliente porque aquí SÍ se prueban códigos (la página de ingreso acepta cualquiera); con 80 bits
 * adivinar uno es inviable de todos modos, esto frena el ruido y el abuso.
 */
export const SUPPLIER_PORTAL_RATE_LIMIT: RateLimitConfig = {
  prefix: 'supplier-portal-ip',
  limit: 60,
  windowMs: 15 * 60_000,
};

/** Seller Center (`/proveedor/cuenta`): intentos de ingreso con correo y contraseña, por IP. */
export const SUPPLIER_ACCOUNT_LOGIN_RATE_LIMIT: RateLimitConfig = {
  prefix: 'supplier-account-login-ip',
  limit: 10,
  windowMs: 60_000,
};

/**
 * Seller Center: pedir un enlace de recuperación o aceptar una invitación, por IP. Cada pedido
 * puede mandar un correo: más estricto que el ingreso.
 */
export const SUPPLIER_ACCOUNT_LINK_RATE_LIMIT: RateLimitConfig = {
  prefix: 'supplier-account-link-ip',
  limit: 5,
  windowMs: 5 * 60_000,
};
