# CLAUDE.md - Directrices del Proyecto: ERP chileno + Producción de Eventos (Aether)

Este archivo contiene las reglas arquitectónicas, estándares de seguridad y lógica tributaria chilena obligatorias para cualquier modelo o agente de desarrollo (Cline, Claude Code, Gemini).

**Cómo está organizado:** este archivo trae lo que vale en todo el repo. El detalle de cada módulo grande vive en `.claude/rules/<módulo>.md` y Claude Code lo carga solo al leer o editar un archivo de ese módulo; abajo queda cada uno resumido con su invariante principal y el nombre de su archivo. Si vas a cambiar un módulo sin haber abierto todavía sus archivos (p. ej. solo con Grep), o le pasas el trabajo a un subagente, lee —o pásale— su regla primero. Otros agentes (Cline, Gemini) no cargan `.claude/rules/` por sí solos: deben leer la regla del módulo antes de tocarlo.

---

## 1. Stack Tecnológico & Arquitectura

- **Framework:** Next.js 16 (App Router, Server Actions, React Server Components, Route Handlers). Next.js 16 renombró `middleware.ts` a `proxy.ts` — ver Sección 2.2.
- **Lenguaje:** TypeScript en modo estricto (`strict: true`). Prohibido terminantemente el uso de `any` o `@ts-ignore`.
- **Base de Datos & ORM:** PostgreSQL (Neon) gestionado con Prisma 7, con driver adapters (`@prisma/adapter-pg`). Bajo adapters, `error.meta.target` no existe; usar `src/lib/prisma-errors.ts` (`getUniqueConstraintInfo`, `constraintInvolves`) para traducir violaciones de constraint.
- **Estilos & UI:** Tailwind CSS v4, shadcn/ui, Lucide Icons, Recharts (gráficos), TanStack Table (tablas interactivas).
- **Validación:** Zod para esquemas y validación simétrica (cliente, servidor y webhooks).
- **Excel:** `exceljs` + `papaparse`. El paquete `xlsx` de npm está vetado por vulnerabilidades sin parche (GHSA-4r6h-8v6p-xvw6, GHSA-5pgg-2g8v-p4x9).
- **Alcance real del producto:** no es solo un ERP. Sobre el núcleo ERP/tributario chileno hay una plataforma de **producción de certámenes y eventos** (candidatas, jurado, escaleta en vivo, auspicios, entradas, votación del público). Ambas mitades comparten empresa, permisos y contabilidad. Todo módulo se vende por separado vía `CompanyFeatures` (ver Sección 2.4).
- **Estructura de Carpetas:** Enfoque modular por dominio en `src/modules/`. **59 módulos existen hoy**; la lista completa se obtiene con `ls src/modules/`. Los principales, por área:
  - **Núcleo ERP:** `auth/` (sesiones, guards, invitaciones), `contacts/`, `inventory/` (catálogo, multibodega, kardex PMP), `sales/` (documentos de venta, cotizaciones — el POS vive aparte), `purchases/`, `pos/`, `treasury/` (CxC, CxP, flujo de caja), `accounting/` (asientos, plan de cuentas, cierre mensual), `reports/`, `import/`, `budgets/`, `crm/` (embudo de oportunidades, flag `hasSalesPipeline`), `fixed-assets/` (depreciación lineal/acelerada, asiento mensual 6105/1202), `expenses/` (rendición de gastos con flujo de aprobación).
  - **Personas:** `hr/` (trabajadores, liquidaciones de sueldo, vacaciones; flag `hasPayroll`). El cálculo de remuneraciones es puro en `src/lib/chile/payroll.ts`: UF, UTM, topes y tasas NUNCA se escriben en código como verdad — entran como parámetros guardados en `PayrollPeriod`, y la pantalla obliga a confirmarlos contra Previred.
  - **Inteligencia:** `intelligence/` (Radiografía 360, caja a 13 semanas, flujos del negocio; flag `hasIntelligence`). No persiste nada: todo sale de funciones puras en `src/lib/intelligence/` sobre documentos reales. Regla: una métrica sin datos se omite, nunca se rellena con un valor inventado. Las boletas a consumidor final (RUT 66.666.666-6) no cuentan como cliente.
  - **Bodega móvil** (`warehouse-mobile/`, PWA en `/bodega`; ADR `docs/adr/0004` y `0005`): todo es API JSON `/api/bodega/*` con `withBodegaAuth` (nunca Server Actions), idempotente por `clientOpId`, y mueve el stock con el MISMO `registerStock*Tx` del escritorio; la IA es el último recurso, solo propone y su cupo se cuenta en la base. → `.claude/rules/bodega-movil.md`
  - **Movimientos de bodega, Trazabilidad y Mermas** (Inventario): el registro y su saldo van UNA bodega a la vez; cada movimiento recuerda su documento (`sourceKind`/`sourceId`, lista cerrada que solo crece) y a su operario (`userId`); el responsable de una pérdida vive en `ShrinkageLiability`, nunca en el movimiento. **Desde cualquier módulo:** toda entrada o salida nueva ligada a un documento pasa `source` (con el id generado ANTES con `randomUUID()`), y toda llamada nueva a `registerStockIn/Out/Transfer` desde una pantalla con persona pasa `userId`. → `.claude/rules/inventario.md`
  - **Métricas de retail** (`hasRetailMetrics`; stock muerto, mapa de calor, canasta cruzada y reposición predictiva tienen cada una su interruptor): una bodega a la vez, solo días COMPLETOS con stock y nunca un número inventado; la reposición no compra nada (crea un borrador de solicitud). → `.claude/rules/retail.md`
  - **Portal del proveedor, Consignación (sellers) y Seller Center** (ADR `docs/adr/0009` y `0010`): el portal muestra solo cantidades de los productos de ESE proveedor; la mercadería de un seller es suya hasta venderse y nunca se valoriza (PMP 0, sin asiento); cada línea de venta congela `consignorId` y su comisión, y la liquidación no genera asientos ni DTE. → `.claude/rules/consignacion-y-portales.md`
  - **Conexión con Hermes** (`src/lib/hermes/`, `/api/hermes/v1/*`): la empresa sale de la llave (en la base solo su SHA-256), jamás costos ni PMP, y cada venta emite una boleta con `createSalesDocument`, idempotente por `hermes:<clave>`. → `.claude/rules/hermes.md`
  - **Tributario:** `dte/` (CAF, folios autorizados y timbre electrónico — ver Sección 3 para su alcance exacto). La lógica transversal (RUT, IVA, F29) vive en `src/lib/chile/`, y el núcleo DTE puro en `src/lib/chile/dte/`.
  - **Producción de eventos:** `candidates/`, `judging/`, `production/`, `sponsorships/`, `ticketing/`, `public-voting/`, `projects/`, `org-chart/`; afiches en `src/lib/posters/` y micrositio `/certamen/[slug]` con editor visual. El micrositio y los afiches se arman campo por campo con datos públicos (de una candidata jamás RUT, edad, contacto ni la ficha de postulación) y nunca con un dato inventado; el lienzo del editor nunca guarda. → `.claude/rules/certamenes.md`
  - **Sitios web** (`web-sites/`, `hasWebSites`): el HTML de un cliente solo sale por `/web/[slug]/raw` con `SANDBOX_CSP`, sin `allow-scripts` ni `allow-same-origin`; borrador y publicado son copias distintas; los formularios validan contra el publicado y todo envío queda en `WebSiteMessage`. → `.claude/rules/sitios-web.md`
  - **Tienda en línea** (`ecommerce/`, `hasEcommerce`; ADR `docs/adr/0006`–`0008`): precio y stock salen siempre del ERP (del navegador solo producto y cantidad); un pedido solo pasa a pagado en `markOrderPaid` tras CONSULTAR el cobro a la pasarela; cobrar emite la venta con `createSalesDocument`. → `.claude/rules/tienda-en-linea.md`
  - **Fidelización, calidad y equipo** (`customer-care/`, `quality/`, `tasks/`, cada uno con su flag): la encuesta pública admite una sola respuesta, el resultado de una inspección lo calcula SIEMPRE el servidor y las reglas de delegación orientan pero NO reemplazan al RBAC. → `.claude/rules/fidelizacion-calidad-tareas.md`
  - **Academia** (`academy/`, `hasAcademy`): el sitio público se arma campo por campo (jamás RUT, contactos, asistencia ni pagos); la asistencia con QR solo vale para la clase de HOY en Santiago y solo llena marcas vacías; una clase por grupo y día. → `.claude/rules/academia.md`
  - **Socios y Cobros** (`member-billing/`, `hasMemberBilling`): personas propias (no `Contact`) con mensualidad sin fin, cuotas y cobros únicos; es control de cobranza (sin DTE ni asientos); los recordatorios salen UNA vez por (cobro, etapa) —reserva única en `BillingReminder`— y las fechas son día calendario con «hoy» en Santiago. → `.claude/rules/socios-cobros.md`
  - **Multimoneda, país e impuesto por empresa** (`hasMultiCurrency`, dentro de Tesorería; `src/lib/currency/`, `src/lib/country.ts`): toda empresa elige país, moneda base e impuesto en Perfil de Empresa (sin depender del interruptor, que es solo conversor, tipos de cambio y documentos en otra moneda) y guarda TODO en la unidad menor de esa moneda (CLP por defecto); solo `isChile` tiene SII/DTE/F29/RCV/honorarios/remuneraciones; el impuesto de otros países lo configura la empresa (nunca una tasa en código); sin tipo de cambio nunca se inventa uno. → `.claude/rules/multimoneda.md`
  - **Idiomas, región y direcciones** (`src/lib/i18n/`, `src/lib/places/`): panel en español, inglés y portugués (empresa y persona); todo texto nace en `messages/es.ts` y el menú se traduce por `id`; el idioma cambia textos, nunca el formato de los montos; la dirección se busca con Google Places solo desde el servidor (`/api/places/*`, con sesión y tope) y lo que Google no trae queda vacío. → `.claude/rules/idiomas.md`
  - **Cobranza y documentos:** `fees/` (boletas de honorarios), `promissory-notes/` (pagarés), `payment-plans/` (cuotas), `documents/`.
  - **Pago en línea de cuotas** (`/pagar/[token]`, Khipu): una orden SOLO pasa a `PAID` en `syncOrderWithProvider`, tras consultar el cobro a Khipu; ni la notificación ni el retorno del navegador se creen. → `.claude/rules/pagos-de-cuotas.md`
  - **Suscripción y pagos** (`src/lib/billing/`, `/dashboard/settings/billing`; ADR `docs/adr/0019`): Aether no integra Transbank; pide al servicio central de cobros un link para inscribir la tarjeta y le consulta el estado. El monto sale del tarifario en el servidor, la licencia solo cambia por orden firmada (`suscripcion.activar`, `cuenta.suspender`) y el servicio firma con su propio `BILLING_WEBHOOK_SECRET`, nunca con el de la Supersuite. → `docs/adr/0019-suscripcion-y-pagos-webpay-oneclick.md`
  - **Tarifario y planes** (`src/lib/pricing/`): fuente única de precios, recalculada siempre en el servidor; pedir módulos no activa ni cobra nada (los enciende la Supersuite); nunca costos ni márgenes en el catálogo, que viaja al navegador. → `.claude/rules/tarifario.md`
  - **Exportar datos** (`/dashboard/exports`; ADR `docs/adr/0013`): pantalla y archivo usan el mismo filtro, quién ve qué sale de `access.ts`, Excel sin fórmulas (`safeCell`) y cada descarga queda en la bitácora. → `.claude/rules/exportar-datos.md`
  - **Plataforma y transversales:** `platform/` (solo servicios y esquemas que aplican las órdenes de la Supersuite: no hay pantallas ni superusuarios en Aether; **borrar datos por categorías**, ADR `docs/adr/0019`: la empresa lo SOLICITA en Configuración → «Borrar datos» (`company:request_erasure`) y solo una orden firmada de la Supersuite `datos.borrar.aprobar` lo ejecuta), `roles/`, `backup/` (exportación completa por empresa), `messaging/` (mensajería interna cifrada; módulo de pago con flag `hasMessaging`, sin precio todavía —`UNPRICED_FEATURES`, Supersuite `mensajeria`—; la migración `20261118120000_messaging_module` dejó encendida a toda empresa que ya tenía conversaciones), `alerts/`, `automation/` (motor de flujos de trabajo propios de cada empresa — ver más abajo), `webhooks/` (n8n entrante), `calendar/`, `manual/`, `agents/` + `agent-actions/` (equipo ejecutivo virtual con Gemini), `workspace/` (qué ítems del menú lateral apagó cada empresa).
  - **Marketing propio de Aether** (ADR `docs/adr/0015`; NO es un módulo: sin flag, tarifario ni pantalla): atribución sin cookies en el landing y eventos a la Supersuite que jamás llevan datos personales; si cambia lo que el producto hace, se actualiza `claims.ts`. → `.claude/rules/marketing-aether.md`
- **Dominio propio en TODO sitio público (regla):** cada sitio público nuevo (certamen, sitio web, academia y los que vengan) debe permitir conectar un dominio ya comprado, también al crearlo, con el mecanismo común (`src/lib/hosting/domain-lifecycle.ts` + `DomainPanel`). Un dominio es de UN solo destino y solo queda verificado cuando de verdad muestra la plataforma (`domainServesPlatform`). Toda página nueva pide UNA vez `assignDefaultDomain` (dominio predeterminado de la empresa, ADR `docs/adr/0017`), que nunca pisa un dominio propio. → `.claude/rules/dominios.md`
- **Funcionalidades con interruptor propio dentro de otro módulo (regla):** cada propuesta nueva se enciende y apaga por sí sola desde la Supersuite, aunque viva dentro de otro módulo. Se declara en `MODULES` con `requires: '<flag del padre>'` y `permissions: []` (usa los del padre), su columna en `CompanyFeatures` (migración aditiva), su nombre en `FLAG_A_MODULO` y en `UNPRICED_FEATURES` mientras no tenga precio. Se comprueba SIEMPRE con `moduleEnabled(features, key)` (exige el suyo y el del padre): en el menú, en la página (`ModuleGate` ya lo hace), en cada acción y ruta con `assertModuleEnabled(session, key)` después del permiso, y en el manual con `key: <hijo>` + `anyOfFeatures: [<padre>]`. Apagar el padre la oculta sin tocar su interruptor (al volver, vuelve como estaba); la orden `modulo.activar` de un hijo enciende también al padre (`flagsParaEncender`); apagar nunca arrastra. En Configuración → Módulos y menú su pantalla queda con su propio interruptor (`module-catalog.ts` procesa primero los hijos).
- **Menú configurable por empresa:** cada enlace de `workspace-nav.ts` tiene un `id` estable que se guarda en `CompanySettings.disabledNavItems` cuando la empresa lo apaga (Configuración → Módulos y menú). No cambiar un `id` existente: reactivaría en silencio el ítem para quien lo tenía apagado. `home` y `settings` no se pueden apagar. Apagar es configuración del espacio de trabajo (menú, paleta ⌘K y `DisabledSectionGate`), no un control de acceso: los permisos siguen en los guards.
- **Observabilidad:** todo error de producción se reporta con `captureException` / `captureMessage` desde `src/lib/observability/`, **nunca** con `console.error` suelto. Emite JSON estructurado siempre y, si hay `SENTRY_DSN`, además envía a Sentry (cliente propio sobre la API de envelopes, sin el SDK). `src/instrumentation.ts` captura toda excepción no controlada del servidor vía `onRequestError`. El contexto que se adjunta se sanea solo: nunca incluir manualmente contraseñas o tokens, pero tampoco preocuparse si vienen dentro del objeto — `redact.ts` los censura por patrón de nombre de clave. Con `ERROR_ISSUES_REPO` + `ERROR_ISSUES_TOKEN` (solo producción) cada error nuevo abre además UN issue `auto-fix` con mensaje y stack saneados (`github-issues.ts`; sin `companyId`/`userId`) que dispara `.github/workflows/auto-fix.yml`: Claude abre un PR, nunca mergea, y no toca esquema, tributario, auth ni multi-tenant. Con `ERROR_SHEET_URL` + `ERROR_SHEET_SECRET` (solo producción, salvo `ERROR_SHEET_ALL_ENVS=1`) cada error va además como fila a la planilla de errores (`error-sheet.ts` → Apps Script de `docs/error-sheet/`, que agrupa por la misma huella y vigila `/api/health` cada 5 min); mismo saneo que GitHub, con `companyId` pero nunca `userId`.
- **Sin superusuarios en Aether (regla):** toda la administración de la plataforma (crear empresas, módulos, plan y límites, suspender/reactivar, IPs, acceso multiempresa, sesiones, avisos, reiniciar o eliminar una empresa) llega como orden firmada de la **Supersuite** (`POST /api/supersuite/ordenes`, `src/lib/supersuite/ordenes.ts`). Aether no tiene `/superadmin`, `requireSuperAdmin()` ni guard o excepción que mire una bandera de superusuario, y `User.isSuperAdmin` no debe volver a leerse. Una capacidad de plataforma nueva es una orden con su prueba en `tests/supersuite-ordenes.test.ts`, nunca una pantalla. En Aether queda la gestión de colaboradores de cada empresa (Equipo, roles, invitaciones). → `.claude/rules/plataforma-supersuite.md`
- **Supersuite (telemetría)** (`src/lib/supersuite/`): no hace nada sin `SUPERSUITE_URL`/`SUPERSUITE_KEY`, nunca lanza ni frena la operación y solo envía ids, módulo y acción (nunca datos personales ni de documentos); se alimenta sola desde `createAuditLog`. `cliente.ts` es una copia del SDK: no se edita aquí. → `.claude/rules/plataforma-supersuite.md`
- **Motor de automatizaciones** (`src/lib/workflows/` + `src/modules/automation/`): cada empresa arma sus propias reglas — disparador de negocio (venta emitida, stock bajo mínimo, folios del SII por agotarse, entrada/voto pagado, etc. — catálogo completo en `WORKFLOW_TRIGGER_DEFINITIONS` de `types.ts`) + condiciones opcionales + una o más acciones (correo, notificación interna, webhook saliente firmado con HMAC). `emitWorkflowEvent(companyId, trigger, payload)` es el único punto de entrada: **nunca lanza** y siempre se llama DESPUÉS de que la transacción de negocio que lo dispara ya confirmó, nunca desde dentro de un `prisma.$transaction` — un correo o webhook es I/O externo y no debe poder influir en si una venta se guarda o no. El webhook saliente pasa por `src/lib/security/outbound-url.ts` (bloquea IP privadas/localhost/metadata de nube, exige `https://`, sin seguir redirecciones) antes de cada envío, no solo al guardar la regla.

### Checklist al agregar un módulo, pantalla, sitio público o app

Cada punto ya es una regla de este archivo o de `.claude/rules/`; se juntan aquí porque son los que se olvidan:

- **Módulo vendible:** su entrada en `src/lib/pricing/catalog.ts` (`tests/pricing-catalog.test.ts`) y su nombre en `FLAG_A_MODULO` (`tests/supersuite.test.ts`); mientras no tenga precio, en `UNPRICED_FEATURES`. Avisar al conector de la Supersuite.
- **Funcionalidad dentro de otro módulo:** interruptor propio (regla de arriba), comprobado con `moduleEnabled`/`assertModuleEnabled`.
- **Pantalla del menú:** su enlace en `workspace-nav.ts` con un `id` estable, y su manual, tutorial y `SCREEN_PURPOSES` (`tests/manual-coverage.test.ts`).
- **Entidad auditada nueva:** sumarla en `src/lib/supersuite/modulos.ts`.
- **Modelo con `companyId`:** entra solo al respaldo y al reinicio de empresa; si debe sobrevivir al reinicio, a `KEPT_TENANT_TABLES` (y a la eliminación, a `KEPT_WHEN_DELETING`); si guarda credenciales, revisar el patrón de `src/modules/backup/` o `EXCLUDED_MODELS`.
- **Sitio público nuevo:** dominio propio (`customDomain` + `customDomainVerifiedAt`, `DOMAIN_OWNER_KINDS`, `/sitio/[host]`), `assignDefaultDomain` al crearse y `verify:responsive`.
- **App instalable nueva:** su entrada en `src/lib/apps/registry.ts`, su ícono, su manifest y service worker públicos en `src/proxy.ts` y un alcance que no se anide con otro.
- **Capacidad de plataforma:** una orden en `src/lib/supersuite/ordenes.ts` con su prueba, nunca una pantalla.

---

## 2. Seguridad en la Nube (Zero-Trust) & Multi-Tenant

1. **Autenticación & Sesiones:**
   - Cifrado de contraseñas con `bcryptjs` (cost factor 12).
   - Generación y verificación de tokens JWT cifrados mediante `jose`.
   - Almacenamiento exclusivo de sesión en Cookies seguras con flags: `httpOnly: true`, `secure: process.env.NODE_ENV === 'production'`, `sameSite: 'strict'`, expiración máxima de 8 horas.
   - **Un solo dispositivo activo por usuario (regla; una licencia no se traspasa):** gana el último inicio de sesión y cierra el anterior. Lo hace cumplir `recordSession` (`src/lib/auth/sessions.ts`) en UNA transacción con la fila del usuario bloqueada; la base lo respalda con el índice único parcial `UserSession_one_live_per_user`, y `getAuthContext` exige la fila viva y **falla cerrado** (un token sin fila NO entra). Todo código que emita un token (`createSessionToken`) debe llamar `recordSession` y poner la cookie solo DESPUÉS de que haya tenido éxito (lanza si no puede); el reemplazo del mismo dispositivo (cambio de empresa o de contraseña) pasa `replacesToken` para no contarse como desplazamiento. Cada desplazamiento queda en la bitácora (`displaced_by_new_login`, con IP y navegador de ambos): es la señal de una licencia compartida. No agregar una sesión por otra vía ni un interruptor por empresa: el cliente que comparte licencias lo apagaría. Pruebas: `tests/single-active-session.test.ts`.
2. **Control de Acceso Basado en Roles (RBAC):**
   - Roles disponibles (enum `Role` en `prisma/schema.prisma`): `OWNER`, `ADMIN`, `SALES`, `WAREHOUSE`, `ACCOUNTANT`.
   - Además existen `CustomRole` por empresa: listas de permisos a medida que reemplazan la matriz del rol base (salvo para `OWNER`, que nunca se limita). Ver `src/lib/auth/permissions.ts` (matriz `PERMISSIONS`) y `src/lib/auth/modules.ts` (qué permisos habilita cada módulo contratado).
   - `src/proxy.ts` (NO `middleware.ts` — Next.js 16 lo renombró) intercepta todas las rutas privadas y redirige a `/login` si no existe sesión válida.
   - Toda Server Action debe comenzar llamando al helper `await requireAuthWithPermission(permission)` (`src/lib/auth/guards.ts`). **Nunca** `requireAuth(roles)`: existe por compatibilidad pero ignora los roles personalizados que cree el cliente, así que un permiso otorgado vía `CustomRole` quedaría bloqueado igual.
   - **Equipo (regla):** quien no es Dueño nunca otorga ni administra (cambiar rol o rol personalizado, suspender, eliminar, reiniciar contraseña) a alguien con permisos que él no tiene (`src/lib/auth/team-access.ts`: `grantProblem`/`manageProblem`). Por eso solo un Dueño crea o administra a un Contador con el rol base (cierre contable y de remuneraciones, que el Administrador no tiene). **La empresa nunca queda sin Dueño:** cambiar rol, suspender o eliminar bloquean la fila de la empresa (`lockCompanyRow`) y cuentan los Dueños DENTRO de la transacción; la propiedad se traspasa con `transferOwnership` (Dueño → Administrador en el mismo paso, con contraseña). Las invitaciones se buscan solo por `tokenHash` (nunca el token en claro en la base) y los correos de cuenta se guardan en minúsculas (`src/lib/auth/account-email.ts`). `AuditLog` es de solo agregar (trigger `trg_audit_log_append_only`): borrar exige `set_config('aether.audit_purge','on',true)` en la misma transacción. Ciclo de vida de la empresa (`TRIAL`→`ACTIVE`→`SUSPENDED`→`PENDING_DELETION`): ADR `docs/adr/0018`.
   - **Límite de tasa compartido:** las rutas públicas y de acceso usan `checkLayeredRateLimit` (`src/lib/security/durable-rate-limit.ts`): primero el limitador en memoria y luego el contador en Postgres (`RateLimitBucket`, atómico, compartido por todas las instancias; la clave es el SHA-256 del identificador, nunca la IP ni el correo; falla abierto). Un correo inexistente se bloquea igual que una cuenta real tras 5 intentos (no revela quién tiene cuenta), el código TOTP es de un solo uso (`User.totpLastUsedStep`) y los correos de confirmación a una dirección que escribió un visitante tienen tope por destinatario (`allowVisitorConfirmationEmail`).
   - **Llaves de cifrado por módulo** (`src/lib/security/keyring.ts`): cifra con la llave propia del módulo si existe y descifra probando la propia y luego las de respaldo (`TOTP_ENCRYPTION_KEY`), así se puede configurar la propia sin perder lo ya cifrado. `JWT_SECRET` de menos de 32 caracteres detiene el build de producción (`scripts/check-secrets.mjs`).
   - **Subidas:** el tipo de archivo sale SIEMPRE de la firma binaria (`sniffAllowedUpload` en `src/lib/security/file-signature.ts`), nunca de `file.type`; nada de SVG ni HTML al almacenamiento público. Contratos, facturas archivadas y PDF firmados van al bucket privado (`putPrivate`) y se sirven por una ruta autenticada; su ubicación real nunca viaja al navegador.
3. **Aislamiento Multi-Tenant:**
   - Toda consulta a la base de datos (SELECT, INSERT, UPDATE, DELETE) debe incluir obligatoriamente la cláusula `where: { companyId: session.companyId }`. Usar `updateMany`/`deleteMany` con ese filtro en vez de `update`/`delete` por id solo, para que el filtro de tenant sea imposible de omitir por accidente.
   - `getAuthContext()` (`src/lib/auth/guards.ts`) relee la base de datos en cada request (memoizado con `cache()`), no confía solo en el JWT: una empresa suspendida o un usuario desactivado pierde el acceso de inmediato, no al expirar el token de 8h.

---

## 3. Localización Chilena & Reglas Tributarias (SII)

- **Moneda:** en empresas de Chile, CLP en enteros (sin decimales); otras empresas guardan en la unidad menor de su moneda base (ver Multimoneda). Formato estándar en Chile: `$1.250.000` (sin espacio tras el `$` — así lo produce `formatCurrency` en `src/lib/chile/tax.ts`, usado consistentemente en toda la app).
- **RUT Chileno:** Validación estricta mediante algoritmo Módulo 11 en `src/lib/chile/rut.ts`. Formato canónico: `12.345.678-K`.
- **Impuestos (IVA 19%):**
  - IVA General: 19% aplicado sobre líneas afectas. Helpers simples en `src/lib/chile/tax.ts` (`calculateIva`, `calculateTotal`); redondeo con `Math.round` (aritmético estándar, no bancario) de forma consistente en todo el código.
  - El mecanismo canónico de reparto de IVA por documento es `src/modules/sales/calc.ts`: redondea el IVA una sola vez sobre el neto agregado y reparte ese entero entre líneas afectas por el método del resto mayor, de modo que la suma de IVA por línea siempre cuadra exactamente con el total del documento.
  - Soporte para productos y servicios exentos de IVA vía `Product.isExempt`. Este flag se lee SIEMPRE del catálogo, nunca del formulario del cliente — tomarlo del cliente ya fue un bug real (sobrecobro de 19% a productos exentos).
  - `CompanySettings` (1:1 con `Company`) guarda parámetros tributarios editables por empresa: `industryType`, `allowNegativeStock`, `ppmRateBasisPoints` (tasa de PPM), `honorariumRetentionBps` (retención de honorarios), `fiscalYear`.
  - Motor F29 real en `src/lib/chile/f29.ts` (tabla `TaxPeriod`): calcula débito fiscal, crédito fiscal, arrastra remanente de crédito del mes anterior, PPM sobre ventas netas según `ppmRateBasisPoints`, e impuesto determinado. No es un "estimador" simbólico: corre sobre documentos reales `ISSUED` del período.
- **Documentos Tributarios Electrónicos (DTEs):** enum `DteType` en `prisma/schema.prisma`. Códigos del SII en `src/lib/chile/dte/codes.ts` — usar SIEMPRE ese mapa, nunca literales sueltos.
  - Tipo 33: Factura Electrónica Afecta · 34: Factura Exenta · 39: Boleta · 41: Boleta Exenta · 52: Guía de Despacho · 56: Nota de Débito · 61: Nota de Crédito.
  - `COTIZACION` **no es un DTE**: no tiene código SII, ni folio autorizado, ni timbre. `isDte()` es el chequeo canónico.
  - **Qué SÍ está implementado hoy** (`src/modules/dte/` + `src/lib/chile/dte/`):
    - Carga y validación de **CAF** (rango de folios autorizado por el SII), guardado cifrado con AES-256-GCM en `DteCaf.encryptedXml`.
    - Asignación de folios **desde el rango autorizado**, con lock explícito `SELECT ... FOR UPDATE` sobre la fila del CAF y dentro de la transacción que crea el documento (si la emisión falla, el folio vuelve atrás y no queda hueco).
    - **TED** (timbre electrónico) firmado con RSA-SHA1 usando la llave del CAF, verificable sin conexión.
    - Generación del **XML del DTE** conforme al esquema del SII (orden de bloques, ISO-8859-1, `IndExe`, referencias en notas).
  - **Qué NO está implementado todavía:** firma XML-DSig con el certificado digital de la empresa, envío al SII (semilla/token, `EnvioDTE`), consulta de estado por Track ID, y Consumo de Folios de boletas. Los campos `signedXml`, `siiTrackId` y `siiStatus` en `SalesDocument` existen para ese paso; `siiStatus: 'PENDING'` significa "timbrado, aún no despachado".
  - **Regla de compatibilidad:** una empresa sin CAF cargado sigue emitiendo con el contador interno (`FolioSequence`), sin timbre y sin validez tributaria. Es deliberado — hay clientes operando así — y se distingue en el dato por `cafId: null` / `tedXml: null`. No cambiar esto a "falla si no hay CAF" sin migrar a esos clientes primero.
  - **Nunca reserializar un XML firmado.** El bloque `<DA>` del CAF viaja dentro del TED byte a byte porque la firma del propio SII se calculó sobre esos bytes; parsear a un árbol y volver a serializar invalida la firma. Por eso `caf.ts` extrae texto en vez de usar un parser XML.
- **Control de Inventario (Kardex PMP):**
  - El costo se actualiza exclusivamente por Precio Medio Ponderado al registrar compras:
    $$\text{Nuevo PMP} = \frac{(\text{Stock Actual} \times \text{Costo Actual}) + (\text{Cantidad Entrante} \times \text{Costo Entrante})}{\text{Stock Actual} + \text{Cantidad Entrante}}$$
  - Implementado en `src/lib/inventory/pmp.ts` + `src/modules/inventory/services/stock.service.ts`, con lock explícito (`SELECT ... FOR UPDATE`) sobre la fila del producto para evitar condiciones de carrera, dentro de `prisma.$transaction`.
  - **Excepción deliberada a "CLP en enteros":** el PMP se redondea a 2 decimales, no a entero — es un costo unitario intermedio, y redondear a entero en cada compra sucesiva arrastraría error de redondeo. Los montos finales (totales de documento, pagos) sí son siempre enteros.
  - Salidas y ventas descuentan inventario al PMP vigente en el momento de la salida (leído dentro de la misma transacción, nunca recalculado después) dentro de transacciones atómicas `prisma.$transaction`.
  - Venta con stock insuficiente: bloqueada por defecto; permitida solo si `CompanySettings.allowNegativeStock` está activo para esa empresa.

---

## 4. Estándares de Código y Respuestas del Servidor

- Todas las Server Actions deben retornar una estructura de tipo `ActionResult<T>`:
  ```typescript
  type ActionResult<T> = 
    | { success: true; data: T; message?: string }
    | { success: false; error: string };
  ```
- **Manejo de errores:** el mensaje que llega al usuario debe ser accionable y en español; el detalle técnico va a observabilidad, no a la pantalla. Patrón estándar en un `catch`:
  ```typescript
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  captureException(error, { module: 'ventas', companyId, extra: { folio } });
  return { success: false, error: 'No se pudo emitir el documento' };
  ```
- **Verificación antes de dar algo por terminado:** `npm run ci` corre `prisma validate` + `typecheck` + `lint` + `test`. Los cuatro deben pasar.

### Interfaz del panel (convenciones)

- **Identidad:** tinta `#12161f` + dorado `#dbc076` (los del logo). Los colores salen de los tokens de `globals.css` (`bg-primary`, `text-muted-foreground`, `bg-success-soft`/`text-success`, etc.), nunca de hex sueltos ni de `emerald-600`/`cyan-300`. `:root` es el tema oscuro (login, accesos públicos); `.theme-saas-light` es el panel. Las clases `hud-*` del tema antiguo ya no se usan.
- **Navegación:** `src/lib/navigation/workspace-nav.ts` es el ÚNICO registro de módulos; lo consumen la barra lateral y la paleta ⌘K. Una pantalla nueva se agrega ahí, no en el layout.
- **Guías por rubro:** `SUPERMARKET_GUIDE` en `src/modules/manual/knowledge.ts` (recetas filtradas por módulos contratados, como `WORKFLOWS`) se muestra en el manual (Referencia → «Guía para supermercados, minimarkets y almacenes») y como bloque propio en el prompt del asistente. Solo cita lo que existe; las brechas y apps recomendadas para supermercados viven en `docs/supermercado.md` hasta que se construyan.
- **Ayuda (manual, tutorial, asistente):** toda pantalla del menú necesita (1) su sección o tema en `src/modules/manual/sections/` con pasos verificados contra la pantalla real (botones con su texto exacto, nunca inventados), (2) su tutorial en `tutorial-content.ts` + ruta propia en `tutorial-routes.ts`, y (3) su "para qué sirve" en `SCREEN_PURPOSES` (`knowledge.ts`); `tests/manual-coverage.test.ts` lo exige. El manual se filtra siempre por módulos contratados ("Mi rol" además por permisos, tema por tema) y se descarga en Word por `GET /api/manual/docx`. Las capturas (`public/manual/screenshots/<id>.jpg`) se regeneran con `scripts/capture-manual-screenshots.ts` contra una base LOCAL (pasos en el script; `seed-manual-demo-data.ts` se niega a correr fuera de localhost). Las acciones del asistente (`agent-actions/registry.ts`) crean altas y borradores con el mismo servicio del formulario y siempre con confirmación: nunca emiten DTE, mueven stock ni registran pagos.
- **Confirmaciones:** `const confirm = useConfirm()` (`src/components/ui/confirm-provider.tsx`), nunca `window.confirm()`.
- **Aplicaciones instalables** (`/apps`: POS, Bodega, Seller Center y Control): cada app es independiente y sale de `src/lib/apps/registry.ts`; sus alcances NO se anidan (el ERP es `/dashboard`; ninguna app usa `/` ni la ruta de otra) y sus service workers no cachean HTML privado ni APIs. → `.claude/rules/apps-instalables.md`
- **POS multicaja** (ADR `docs/adr/0011`, `0012` y `0016`): `pos:operate` opera el turno PROPIO y `pos:close` cierra los ajenos; precios, IVA, stock y descuentos los decide `createPosSale` desde el catálogo; un fallo de cajón o impresora NUNCA deshace ni frena una venta; ningún cajón, impresora ni balanza física fue probado. → `.claude/rules/pos.md`
- **Ventas y POS:** toda emisión manda `idempotencyKey` con `createIdempotencyTracker()` (`src/lib/idempotency.ts`): el reintento de la misma operación no debe duplicar documentos.
- **Encabezados:** `PageHeader` (`src/components/ui/PageHeader.tsx`); indicadores con `KpiCard`, estados con `StatusBadge`, vacíos con `EmptyState`.
- **Nada flotante sobre el contenido:** los asistentes se abren desde la barra superior (`HeaderAssistantButtons`).
- **Páginas públicas: responsividad verificada ANTES de publicar.** Todo cambio de diseño en una página pública pasa `npm run verify:responsive` (sitios web: `verify:responsive:web-sites`; academia: `verify:responsive:academy`) y se miran las capturas, no solo el «pasó». Ningún título con texto del usuario lleva tamaño fijo, y en capas grandes solo se anima `transform`/`opacity`. → `.claude/rules/paginas-publicas.md`

---

## 5. Base de Datos Compartida con Producción ⚠️

**La `DATABASE_URL` del `.env` local apunta a la MISMA base Neon que producción.** Consecuencias que no son negociables:

1. Una migración aplicada en local **ya está en producción**. Desplegar el código inmediatamente después, o producción queda corriendo código viejo contra un esquema nuevo.
2. Preferir siempre migraciones **aditivas** (tablas nuevas, columnas nullable o con default). Un `DROP COLUMN` o un `NOT NULL` sobre tabla con datos rompe producción al instante.
3. Para generar el SQL **sin aplicarlo** y revisarlo primero:
   ```bash
   npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
   ```
   (En Prisma 7 los flags `--from-schema-datasource` fueron reemplazados por `--from-config-datasource`.)
4. **El build de producción aplica las migraciones** (`scripts/migrate-deploy.mjs`, solo con `VERCEL_ENV=production` o `MIGRATE_ON_BUILD=1`): si una migración falla, el build falla y Vercel deja viva la versión anterior. Reintenta solo una migración marcada como fallida (P3009).
5. **Toda migración desde 2026-09-27 debe ser idempotente** (`IF NOT EXISTS`, `IF EXISTS`, `DO $$ … EXCEPTION WHEN duplicate_object`): producción recibió parte del esquema con `prisma db push`, y crear de nuevo lo que ya existe rompía `migrate deploy` (P3018). `tests/migrations-idempotent.test.ts` lo exige.
6. Los seeds y scripts destructivos **no** se corren contra este `.env` sin confirmarlo antes con el dueño del proyecto.
7. **Reseteo de los datos de UNA empresa** (`scripts/reset-company-data.ts`; la vía normal son las órdenes `empresa.reiniciar.*` de la Supersuite): **es irreversible y apunta a esta misma base de producción.** Simula por defecto; ejecutar exige `--commit --confirmar "<razón social>"` (y `--acepto-perder-datos-reales` si hay CAF, documentos enviados al SII o cobros reales) y un respaldo previo. Nunca correrlo en firme sin confirmarlo con el dueño. → `.claude/rules/plataforma-supersuite.md`

---

## 6. Respaldo y Portabilidad

- `src/modules/backup/` exporta **todos** los datos de una empresa a JSON, en streaming, vía `GET /api/backup/company` (permiso `company:export`).
- Las tablas a exportar se derivan del **DMMF de Prisma** (toda tabla con `companyId`), no de una lista escrita a mano: un modelo nuevo entra solo. No reemplazar por una lista manual — un respaldo incompleto no se nota hasta que se necesita.
- Los campos que matcheen `/password|secret|token|hash|salt|credential|privatekey/i` nunca salen. Al agregar un modelo con credenciales, verificar que el patrón lo cubra o excluir el modelo entero en `EXCLUDED_MODELS`.
- **No es una herramienta de restauración**: reimportar exigiría resolver orden de claves foráneas y colisiones de id. Es portabilidad y archivo, no *disaster recovery*.

---

## 7. Navegación del Código con Graphify

El paso a paso está en el skill `mapa-del-repo` (`.claude/skills/mapa-del-repo/SKILL.md`): úsalo al empezar toda tarea que toque código existente. Paquete `graphifyy==0.9.122` (`uv tool install graphifyy==0.9.122`). `graphify update .` es solo AST local, sin LLM ni red (~40 s la primera vez, ~8 s incremental; `graphify-out/` no se versiona). **Nunca** `graphify extract`, `label`, `add` ni el `/graphify` del paquete: mandan el repo a un LLM externo con las claves que encuentre en el entorno. Con el grafo al día, consultarlo **antes** de abrir archivos para preguntas estructurales:

- `graphify explain "<símbolo>"`: quién llama a una función y qué llama ella, con archivo y línea.
- `graphify affected "<símbolo>"`: qué se ve afectado si se cambia (usar antes de tocar `calc.ts`, `tax.ts`, guards, etc.).
- `graphify path "<A>" "<B>"`: cómo se conectan dos piezas.

`graphify query "<pregunta>"` en lenguaje natural trae mucho ruido en este repo: preferir un símbolo concreto. El grafo solo orienta; antes de editar, leer el código real. Si el grafo no existe o está desactualizado, seguir con Grep/Read normalmente.

---

## 8. Delegar tareas mecánicas para ahorrar tokens

Si la herramienta `mcp__model-delegate__delegate_task` está disponible (servidor `scripts/mcp/model-delegate.mjs`, declarado en `.mcp.json`), delegar a un modelo más barato **cuando el trabajo es voluminoso y mecánico** y lo que vuelve es corto. Claude sigue siendo el cerebro: decide qué delegar, revisa lo que vuelve y hace el trabajo delicado él mismo.

- **Límites prácticos de la herramienta** (medidos): la llamada MCP se corta a los **60 s** (NVIDIA con su modelo más grande y >15k tokens de entrada suele no alcanzar: usar `provider: "gemini"` para entradas largas) y la respuesta que llega al contexto se recorta a **16.000 caracteres**, así que pedir SOLO un archivo pequeño por llamada (borradores de componentes React grandes llegaron cortados). Los modelos **inventan funciones que no existen** (filtros, botones, "reabrir") y usan colores fuera de los tokens (`emerald-*`, `red-*`): revisar contra el código real antes de aplicar. Un "sin hallazgos" de una revisión delegada no sustituye a `security-multitenant-guardian`.
- **Tres proveedores, todos por API compatible con OpenAI**, en este orden cuando hay más de uno configurado: NVIDIA (`NVIDIA_API_KEY`, catálogo gratuito en build.nvidia.com) → Gemini (`GEMINI_API_KEY`, de Google AI Studio) → OpenRouter (`OPENROUTER_API_KEY`, de pago, más variedad, respaldo). En `provider: "auto"`, si uno falla (key sin acceso, host bloqueado por la red, cuota) se intenta el siguiente, y la respuesta dice cuál falló. Una respuesta que llegó al tope de tokens vuelve marcada `[CORTADA…]`: no usarla como si estuviera completa. Sin ninguna clave en el entorno, la herramienta no aparece o responde con un error claro, y Claude sigue haciendo el trabajo él mismo.
- **NVIDIA y OpenRouter: siempre el modelo más potente del catálogo.** Si no se fija `NVIDIA_MODEL` / `OPENROUTER_MODEL` (ni se pasa `model` en la llamada), el servidor consulta el catálogo del proveedor y elige automáticamente el modelo más grande —por parámetros en su nombre y, si no hay esa pista, por contexto o precio—. El ahorro de tokens de Claude no viene de usar un modelo débil, sino de que Claude no gasta su propio contexto leyendo o redactando lo voluminoso.
- **Gemini es la excepción: SIEMPRE el modelo gratuito fijo, nunca autodetección.** La suscripción paga de Gemini (Google One / Gemini Advanced) no da créditos de API — la API se factura aparte con una key de Google AI Studio. Para no arriesgar un cobro sin que nadie lo pida, Gemini nunca elige "el más potente" del catálogo: usa siempre `GEMINI_MODEL` (por defecto el flash gratuito). Pasar a un modelo Pro de Gemini es una decisión explícita del desarrollador, fijando esa variable o `model` en la llamada, no algo que Claude decida solo.
- **Sí delegar:** resumir o buscar algo en archivos/logs largos que solo hay que entender (no editar); primera pasada de listas repetitivas (textos del manual, traducciones, datos de prueba, fixtures, casos de prueba de funciones puras); borradores de documentación.
- **Pasar rutas en `files`, nunca pegar el contenido en `task`:** el servidor lee los archivos y así no entran al contexto de Claude. Pedir respuesta breve y en formato exacto (lista, JSON, diff).
- **Nunca delegar:** lógica tributaria (IVA, F29, DTE, CAF/TED, PMP), auth/permisos/multi-tenant, migraciones y esquema Prisma, ni la decisión final de un cambio. El servidor ya bloquea `.env*`, llaves y certificados; tampoco mandar datos reales de clientes.
- **El resultado es un borrador:** revisarlo y verificarlo (tipos, tests) antes de aplicarlo. Si la tarea es chica o hay que editar el archivo de todas formas, hacerla directamente: delegar solo ahorra cuando evita leer mucho.


<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
