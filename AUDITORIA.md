# Auditoría de Aether — diciembre 2026

> Fecha: 8 de diciembre de 2026 · Rama: `ccr-f7df31ab-51veal` · Alcance: todo el repositorio, solo lectura (no se modificó código ni datos; tampoco se consultó la base de producción).

## Cómo leer este informe

Cada afirmación lleva una marca:

- **[V] Verificado:** lo vi en el código o lo ejecuté en esta auditoría (con archivo y línea cuando aplica).
- **[S] Supuesto:** inferido de la estructura, de nombres de archivo, de comentarios o de la documentación, sin leer cada línea ni probarlo en pantalla.
- **[NC] No comprobado:** no pude comprobarlo desde aquí (requiere la base, el navegador, el SII o una opinión legal).

Lo que se ejecutó **[V]**:

| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | 0 errores |
| `jest` (329 suites) | 300 pasan · 29 omitidas (necesitan Postgres) · 5.205 pruebas en verde, 0 fallas |
| `eslint .` | 0 errores, 20 advertencias |
| `npm audit --omit=dev` | 25 avisos: 1 crítico, 7 altos, 17 moderados (detalle en Riesgos) |
| Uso de `any` / `@ts-ignore` en `src/` | 0 |
| `console.error` fuera de observabilidad | 2 (límites de error del cliente; aceptable) |
| Archivos de secretos versionados | Ninguno (solo `.env.example`) |

**No se ejecutó:** las pruebas e2e (Playwright), `prisma validate` contra la base, el build, ni las 29 suites que usan base de datos. Las notas de UX y móvil salen del código y de las pruebas de responsividad que existen, **no de usar la app en un teléfono** [NC].

---

## 1. Resumen ejecutivo

**Aether es mucho más grande y más sólido de lo que suele ser un producto antes de su lanzamiento.** Tiene 61 módulos, unas 300.000 líneas de TypeScript, 199 modelos de datos y 149 migraciones [V]. Las bases están bien resueltas: aislamiento por empresa, permisos por acción, un solo dispositivo por usuario, observabilidad, idempotencia en ventas, PMP con bloqueo de fila, CAF/TED y envío de facturas al SII.

**El problema no es la falta de funciones, sino tres cosas:**

1. **Datos de postulantes, incluidas menores de edad, en almacenamiento público.** Fotos y borradores de contratos de candidatas se suben a un bucket público [V]. El consentimiento del apoderado es solo un nombre y un RUT que escribe la propia menor [V], y en la misma ficha se guardan condiciones médicas, que son datos sensibles [V]. Es el riesgo legal y reputacional más alto. Toca justo al nicho donde Aether quiere diferenciarse.
2. **Brechas tributarias y de cobro que el nicho nota el primer día.** Las **boletas electrónicas no se envían al SII** [V], y una academia, un evento o una tienda emite sobre todo boletas. **Entradas y votos del público se confirman a mano, sin pasarela** [V]. Las **mensualidades no tienen cargo automático a tarjeta** [V].
3. **Amplitud sin foco.** Con 61 módulos, el riesgo es la mantención y un mensaje comercial confuso («ERP + certámenes + academia + tienda + POS + IA…»). Varios módulos centrales para el nicho (DTE, Academia, Socios y Cobros, Tienda) **todavía no tienen precio** en el tarifario [V] (`src/lib/pricing/catalog.ts:147`).

**Recomendación central:** lanzar con **un nicho declarado**: productoras de certámenes y eventos, academias (baile, modelaje, artes) y organizaciones con socios en Chile. Antes del lanzamiento hay que cerrar los riesgos críticos (privacidad de menores, boletas al SII, pago en línea de entradas y votos). Ninguno exige rediseñar: son cambios acotados sobre piezas que ya existen (`putPrivate`, cliente Khipu, núcleo DTE).

**Plazo legal:** la Ley 21.719 debía regir el 1 de diciembre de 2026. El Congreso despachó en noviembre su postergación al **15 de octubre de 2027**, pero las fuentes indican que faltaba publicarla en el Diario Oficial [NC: confirmar en BCN] ([NIVEL4](https://blog.nivel4.com/datos-personales/postergacion-ley-datos-personales-octubre-2027), [TheNextSecurity](https://www.thenextsecurity.cl/insights/congreso-despacha-postergacion-ley-21719-octubre-2027/), [Datos Protegidos](https://tusdatosprotegidos.cl/blog/postergacion-ley-21719-octubre-2027)). En cualquier caso, la Ley 19.628 vigente ya exige consentimiento y protege los datos sensibles. Además, exponer fotos de menores es un problema reputacional con o sin ley nueva.

---

## 2. Inventario

### 2.1 Tecnología común [V]

- **App:** Next.js 16 (App Router, Server Actions, `src/proxy.ts`), React 19, TypeScript estricto, Tailwind v4, shadcn/ui, Zod.
- **Datos:** PostgreSQL en Neon con Prisma 7 (`@prisma/adapter-pg`), 199 modelos en `prisma/schema.prisma` (7.756 líneas), migraciones idempotentes exigidas por prueba (`tests/migrations-idempotent.test.ts`).
- **Infraestructura:** Vercel (región `cle1`, EE. UU., `vercel.json`), Vercel Blob (público y privado), Cloudflare/Turnstile, Brevo para correo (`src/lib/privacy/subprocessors.ts`).
- **Integraciones:** SII (SOAP `maullin`/`palena`, `src/lib/chile/dte/sii-client.ts`), Khipu (`src/lib/payments/khipu.ts`), Webpay (`src/lib/payments/webpay.ts`), ZapSign (firma), Google Places, Gemini/OpenAI-compatibles (agentes), servidor MCP propio (`src/modules/mcp/`), cliente de escritorio en Rust/Tauri (`desktop-client/`).
- **Calidad:** CI en GitHub Actions (`.github/workflows/ci.yml`): validate, typecheck, lint, test y luego migraciones sobre una base de CI, seed, build y e2e.

### 2.2 Módulos

**Estado:** **Completo** = servicio, acciones con permisos, pantalla y pruebas, con el flujo principal cerrado. **Parcial** = funciona, pero le falta una pieza que el usuario espera. **Solo interfaz** = pantalla sin lógica real detrás. **No encontré ningún módulo «solo interfaz»** [V]: todos tienen servicios con Prisma detrás.

La columna «Pruebas» cuenta los archivos de `tests/` que importan el módulo [V], así que subestima las pruebas de lógica pura que viven en `src/lib/`.

#### Núcleo ERP

| Módulo | Función | Modelo de datos principal | Estado | Evidencia |
|---|---|---|---|---|
| `auth` (+ `src/lib/auth`) | Sesión JWT en cookie, RBAC, roles a medida, TOTP, lista de IP, sesión única | `User`, `UserSession`, `CustomRole`, `Invitation`, `AuditLog` | Completo | `src/lib/auth/guards.ts`, `sessions.ts`; `tests/single-active-session.test.ts` |
| `contacts` | Clientes y proveedores, RUT/tax-id | `Contact` | Completo | `src/modules/contacts/` (9 archivos, 9 pruebas) |
| `inventory` | Catálogo, multibodega, Kardex PMP, lotes, conteos, mermas, trazabilidad, consignación | `Product`, `Stock`, `InventoryMovement`, `ShrinkageLiability`… | Completo | 7.936 líneas, 31 pruebas; `src/lib/inventory/pmp.ts` |
| `sales` | Documentos de venta, cotizaciones, IVA por resto mayor, anulación, comisiones | `SalesDocument`, `SalesDocumentItem` | Completo | `src/modules/sales/calc.ts`, 21 pruebas |
| `purchases` | Solicitudes, OC, recepción, facturas de proveedor | `PurchaseDocument`, `PurchaseRequest` | Completo | 3.358 líneas, 7 pruebas |
| `pos` | POS multicaja, turnos, arqueo, balanza | `CashShift`, `PosTerminal` | Completo (hardware no probado, lo dice la propia regla) | `.claude/rules/pos.md`, 8 pruebas |
| `treasury` | CxC, CxP, bancos, cartolas, conciliación, cheques, flujo de caja, lotes de pago | `Payment`, `BankAccount`, `BankLine`, `Cheque` | Completo | `src/modules/treasury/services/banks.service.ts` |
| `accounting` | Plan de cuentas, asientos automáticos, libros, balance 8 columnas, EEFF, cierre | `JournalEntry`, `Account`, `AccountingPeriod` | Completo | `financial-statements.service.ts`, `period-closing.service.ts`, 31 pruebas |
| `reports` | Libro Excel (F29 estimado, márgenes, Kardex), reporte semanal | — (lee documentos) | Parcial: sin paginación ni límites (ver Rendimiento) | `src/modules/reports/services/dataset.service.ts:197-232` |
| `import` | Importación Excel/CSV | — | Completo | 2.554 líneas, `exceljs` + `papaparse` |
| `budgets` | Presupuesto vs. real | `Budget*` | Completo | `vs-actual.ts` |
| `crm` | Embudo de oportunidades | `Opportunity*` | Parcial: embudo básico, sin automatización de seguimiento ni correo integrado [S] | 1.804 líneas |
| `fixed-assets` | Depreciación lineal/acelerada, asiento mensual | `FixedAsset` | Completo (básico) | 488 líneas, 2 pruebas |
| `expenses` | Rendición de gastos con aprobación | `ExpenseReport` | Completo (básico) | `/dashboard/expenses` |
| `dte` | CAF, folios, TED, firma XML-DSig, **envío de facturas al SII**, RCV, DTE recibidos | `DteCaf`, `DteCertificate`, `SalesDocument.sii*` | **Parcial: boletas (39/41) no se envían al SII** | `src/lib/chile/dte/submission.ts:20-23` |
| `fees` | Boletas de honorarios | `FeeDocument` | Parcial (sin pruebas, sin emisión en SII) [S] | 323 líneas, 0 pruebas |
| `promissory-notes` | Pagarés | `PromissoryNote` | Completo | 2 pruebas |
| `payment-plans` | Cuotas, mora, pago en línea Khipu (`/pagar/[token]`) | `PaymentPlan`, `PaymentPlanInstallment` | Completo | `.claude/rules/pagos-de-cuotas.md` |
| `invoice-archive` | Archivo privado de facturas | `InvoiceArchive` | Completo | `tests/invoice-archive-private-file.test.ts` |
| `documents` | Plantillas de contrato y carta de auspicio | `DocumentTemplate` | Soporte (100 líneas, una plantilla por tipo, sin versiones) | `src/modules/documents/services/` |
| `hr` | Trabajadores, liquidaciones (cálculo puro), vacaciones, finiquitos, préstamos, portal del trabajador | `Employee`, `PayrollPeriod`, `Payslip` | **Parcial: sin archivo Previred cargable ni Libro de Remuneraciones Electrónico** [V: solo hay un resumen Excel, `payroll.service.ts:461-479`] | `src/lib/chile/payroll.ts` |
| `manufacturing` | Recetas y órdenes de producción | `Bom*`, `ProductionOrder` | Parcial (básico) [S] | 616 líneas |
| `service-desk` | Órdenes de servicio técnico con aprobación del cliente | `ServiceOrder` | Completo (básico) | 773 líneas, 1 prueba |
| `retail` | Stock muerto, mapa de calor, canasta, reposición | — (derivado) | Completo | `.claude/rules/retail.md` |
| `warehouse-mobile` | PWA de bodega, API idempotente, foto, IA con cupo | `BodegaOp*` | Completo | ADR 0004/0005, 5 pruebas + e2e |
| `ecommerce` | Tienda en línea, pedidos, Webpay | `Store*`, `StoreOrder` | Completo (sin precio en el tarifario) | 4.128 líneas, 9 pruebas + 7 e2e |
| `web-sites` | Constructor de sitios con HTML aislado | `WebSite`, `WebSiteMessage` | Completo | ADR 0003 |
| `currency` | Multimoneda, tipos de cambio | `ExchangeRate` | Completo | 5 pruebas |
| `intelligence` | Radiografía 360, caja a 13 semanas | — (funciones puras) | Completo | `tests/intelligence-core.test.ts` |
| `hermes`, `control` | Conexión con Hermes; tablero de control | `HermesLink` | Completo (acotado) | 1-2 pruebas c/u |

#### Certámenes, eventos, academias y socios (el nicho)

| Módulo | Función | Modelo de datos principal | Estado | Evidencia |
|---|---|---|---|---|
| `projects` | Certamen como proyecto: centro de mando, micrositio con editor visual, afiches, dominio propio | `Project`, `PosterDesign`, `PastWinner` | Completo | 14 pruebas, `.claude/rules/certamenes.md` |
| `candidates` | Postulación pública, ficha, documentos, contratos con ZapSign, purga por retención | `Candidate`, `CandidateDocument` | Completo en funciones · **crítico en privacidad** | `prisma/schema.prisma` (modelo `Candidate`), `src/app/api/candidates/*` |
| `judging` | Jurado por enlace, rondas, ponderaciones, escrutinio Excel y acta PDF | `CompetitionRound`, `ScoreSheet` | Completo | `rounds.service.ts`, `scrutiny-pdf.service.ts` |
| `production` | Escaleta en vivo, vestuario, acreditación | `StageTimelineItem`, `WardrobeItem` | Completo [S] | 1.512 líneas, pocas pruebas |
| `sponsorships` | Tarifario, contratos con entregables, carta de compromiso, pagos | `SponsorshipPackage`, `SponsorshipContract` | Completo | `packages.service.ts`, `sponsorships.service.ts` |
| `ticketing` | Tipos de entrada, venta pública, check-in por QR | `TicketType`, `TicketSale` | **Parcial: el pago se confirma a mano** | `ticketing.service.ts:259-335` (`paymentStatus: 'UNPAID'` → `confirmTicketPayment`) |
| `public-voting` | Votos pagados del público, ranking | `VoteOrder` | **Parcial: el pago se confirma a mano** | `public-voting.service.ts:108,183` |
| `org-chart` | Organigrama de staff | `OrgChartNode` | Completo (básico), 0 pruebas | 662 líneas |
| `academy` | Cursos, grupos, matrícula, asistencia por QR, materiales, sitio público, pagos Khipu | `Academy*` | Completo (sin precio en el tarifario) | 3.513 líneas, 7 pruebas + e2e |
| `member-billing` | Socios, mensualidades, cuotas, recordatorios, recibos | `MemberPerson`, `MemberCharge`, `BillingReminder` | **Parcial: sin cargo automático ni pago en línea** | `src/modules/member-billing/` no referencia Khipu ni Webpay [V] |
| `customer-care`, `quality`, `tasks` | Encuestas NPS, calidad, tareas y delegación | varios | Completo (básico) | `.claude/rules/fidelizacion-calidad-tareas.md` |

#### Plataforma y transversales

| Módulo | Función | Estado | Evidencia |
|---|---|---|---|
| `platform` | Aplica órdenes firmadas de la Supersuite (crear, suspender, reiniciar, borrar) | Completo | `src/lib/supersuite/ordenes.ts`, 8 pruebas |
| `roles` | Roles a medida | Completo | `roles.actions.ts` |
| `backup` | Exportación JSON completa por empresa (derivada del DMMF) | Completo; **no restaura** (por diseño) | `src/modules/backup/` |
| `data-protection` | Solicitudes ARCO+ con plazos, portal público `/derechos/[token]`, búsqueda de una persona, registro de actividades, incidentes | Completo | `requests.service.ts`, `personal-data.service.ts`, modelos `DataSubjectRequest`, `PrivacyIncident` |
| `exports` | Exportar datos con bitácora y Excel sin fórmulas | Completo | ADR 0013 |
| `messaging` | Mensajería interna cifrada | Completo | 2 pruebas |
| `alerts`, `automation`, `webhooks`, `calendar` | Alertas, motor de flujos, n8n, calendario | Completo (alerts: 0 pruebas) | `src/lib/workflows/` |
| `agents`, `agent-actions`, `personal-ai`, `mcp` | Equipo ejecutivo con IA, acciones con confirmación, conector MCP con OAuth | Completo | ADR 0020/0021 |
| `analytics` | Analítica y «Data Science» | Completo (acotado) | `src/modules/analytics/service.ts` |
| `manual`, `workspace` | Manual, tutorial y asistente; menú configurable | Completo | `tests/manual-coverage.test.ts` |

---

## 3. Auditoría por módulo (notas de 1 a 5)

**Escala:** 5 = nivel de producto maduro · 4 = sólido, con detalles · 3 = usable con brechas visibles · 2 = débil · 1 = ausente o riesgoso.

**Base de las notas:** Funcionalidad, Código, Pruebas y Seguridad salen de leer servicios y acciones por muestreo y de contar pruebas [V/S]. UX y Rendimiento son estimaciones a partir del código, sin uso real [S]. No son una certificación: sirven para priorizar.

| Módulo | Func. | UX (incl. móvil) | Código | Pruebas | Rend. | Seg. | Nota clave |
|---|:-:|:-:|:-:|:-:|:-:|:-:|---|
| auth / equipo | 5 | 4 | 5 | 4 | 4 | 5 | Sesión única, TOTP de un uso, limitador en Postgres, falla cerrado |
| contacts | 4 | 4 | 4 | 4 | 4 | 4 | |
| inventory | 5 | 4 | 4 | 5 | 4 | 4 | Lo más maduro del ERP |
| sales | 4 | 4 | 5 | 5 | 4 | 4 | IVA por resto mayor, idempotencia |
| purchases | 4 | 4 | 4 | 4 | 4 | 4 | |
| pos | 4 | 4 | 4 | 4 | 4 | 4 | Hardware sin probar (declarado) |
| treasury | 4 | 4 | 4 | 3 | 4 | 4 | Sin conexión bancaria directa (cartola por archivo) |
| accounting | 4 | 3 | 4 | 5 | 3 | 4 | |
| reports | 3 | 3 | 4 | 2 | **2** | 4 | Carga todo el período en memoria |
| import | 4 | 3 | 4 | 3 | 3 | 3 | `exceljs` arrastra `unzipper` vulnerable |
| budgets | 3 | 3 | 4 | 3 | 4 | 4 | |
| crm | 3 | 3 | 4 | 3 | 4 | 4 | |
| fixed-assets | 3 | 3 | 4 | 3 | 4 | 4 | |
| expenses | 3 | 3 | 4 | 3 | 4 | 4 | |
| **dte** | **3** | 3 | 5 | 5 | 4 | 5 | Facturas sí; **boletas no van al SII** |
| fees | 3 | 3 | 3 | 1 | 4 | 4 | Sin pruebas |
| promissory-notes | 3 | 3 | 4 | 3 | 4 | 4 | |
| payment-plans | 4 | 4 | 4 | 3 | 4 | 4 | Khipu bien resuelto (consulta antes de marcar pagado) |
| invoice-archive | 3 | 3 | 4 | 3 | 4 | 5 | Bucket privado |
| documents | 2 | 3 | 4 | 1 | 4 | 4 | Una plantilla por tipo, sin versiones ni variables ricas |
| **hr** | **3** | 3 | 4 | 3 | 4 | 4 | Sin archivo Previred ni LRE |
| manufacturing | 3 | 3 | 4 | 3 | 4 | 4 | |
| service-desk | 3 | 3 | 4 | 2 | 4 | 4 | |
| retail | 4 | 4 | 4 | 3 | 3 | 4 | |
| warehouse-mobile | 4 | **5** | 5 | 4 | 4 | 5 | PWA pensada para el teléfono |
| ecommerce | 4 | 4 | 4 | 4 | 4 | 4 | Sin precio |
| web-sites | 4 | 4 | 4 | 4 | 4 | 5 | HTML aislado con CSP sin scripts |
| currency | 4 | 4 | 4 | 4 | 4 | 4 | |
| intelligence | 4 | 4 | 4 | 3 | 3 | 4 | |
| projects | 5 | 4 | 4 | 5 | 4 | 4 | Micrositio con verificación responsiva en 13 anchos |
| **candidates** | 4 | 4 | 4 | 4 | 4 | **2** | Fotos y contratos en bucket público; consentimiento de menores débil |
| judging | 4 | 4 | 4 | 2 | 4 | 4 | Jurado por enlace con token |
| production | 4 | 4 | 3 | 2 | 4 | 4 | |
| sponsorships | 4 | 4 | 4 | 3 | 4 | 4 | |
| **ticketing** | **3** | 3 | 4 | 2 | 4 | 3 | Sin pasarela: alguien concilia a mano |
| **public-voting** | **3** | 3 | 4 | 2 | 4 | 3 | Ídem; el ranking depende de una confirmación humana |
| org-chart | 3 | 3 | 4 | 1 | 4 | 4 | |
| academy | 4 | 4 | 4 | 4 | 4 | 4 | Sin precio |
| **member-billing** | **3** | 4 | 4 | 3 | 4 | 4 | Sin cargo automático ni enlace de pago |
| customer-care / quality / tasks | 3 | 3 | 4 | 3 | 4 | 4 | |
| platform / roles | 4 | — | 5 | 4 | 4 | 5 | Sin superusuarios: buen diseño |
| backup | 3 | 3 | 4 | 3 | 3 | 4 | Exporta, no restaura |
| data-protection | 4 | 3 | 4 | 4 | 4 | 4 | Mejor que muchos competidores grandes |
| exports | 4 | 4 | 4 | 3 | 3 | 5 | |
| messaging | 3 | 3 | 4 | 3 | 4 | 4 | |
| automation / webhooks | 4 | 3 | 4 | 3 | 4 | 4 | Webhook saliente con bloqueo SSRF |
| agents / mcp / personal-ai | 4 | 4 | 4 | 4 | 3 | 3 | Envía datos de negocio a proveedores de IA externos |
| manual / workspace | 4 | 4 | 4 | 4 | 4 | 4 | |

### 3.1 Seguridad (transversal)

- **Autenticación [V]:** bcrypt, JWT con `jose` y cookie `httpOnly`/`sameSite=strict`. `getAuthContext` relee la base en cada request y falla cerrado. Sesión única con índice parcial en la base. TOTP de un solo uso. Lista de IP permitidas. Limitador de intentos compartido en Postgres.
- **Roles [V]:** las acciones revisadas usan `requireAuthWithPermission`, directamente o a través de un `guard()` local (p. ej. `member-billing.actions.ts:24`, `store.actions.ts:36`, `cheques.actions.ts`). La función heredada `requireAuth(roles)` ya no se llama en ninguna parte. Busqué acciones con menos guardas que exportaciones y revisé las sospechosas: todas eran falsos positivos por envoltorios. **No pude revisar las ~600 acciones una por una [NC].** Recomiendo una prueba automática que lo exija (ver hoja de ruta).
- **Multi-tenant [V/S]:** las consultas muestreadas filtran por `companyId` y usan `updateMany`/`deleteMany`. No encontré fugas en el muestreo, lo que no equivale a demostrar que no existan.
- **Secretos [V]:** ninguno versionado. `scripts/check-secrets.mjs` corta el build con un `JWT_SECRET` corto. Credenciales de CAF y certificados cifradas con AES-256-GCM y llaves por módulo (`src/lib/security/keyring.ts`).
- **Validaciones [V]:** Zod en acciones y rutas. El tipo de archivo se detecta por la firma binaria (`sniffAllowedUpload`).
- **Respaldos [V/NC]:** existe la exportación por empresa. **No vi un procedimiento documentado de restauración ante desastre** a nivel de base: Neon trae restauración en el tiempo según el plan [NC]. La base local de desarrollo es la de producción (CLAUDE.md §5): ver Riesgos.
- **Dependencias [V]:** `npm audit` reporta `unzipper` (zip slip, alto, vía `exceljs`), `ws` (DoS, alto), `effect`/`brace-expansion` (alto, ReDoS/DoS) y `cross-spawn` (crítico, pero solo en Windows: no afecta a Vercel).

### 3.2 Cumplimiento de la Ley 21.719 (y la 19.628 vigente)

**Lo que ya está bien [V]:**
- Módulo de protección de datos con:
  - solicitudes de derechos y plazos calculados en el servidor (`src/lib/privacy/deadlines.ts`);
  - portal público por token (`/derechos/[token]`);
  - búsqueda de todos los datos de una persona: candidatas, contactos, trabajadores, entradas y votos (`personal-data.service.ts`);
  - registro de actividades de tratamiento (`src/lib/privacy/processing-activities.ts`);
  - incidentes (`PrivacyIncident`) y lista de subencargados (`subprocessors.ts`).
- Consentimiento con constancia: `privacyConsentAt` y `privacyPolicyVersion` en `Candidate`.
- Purga mensual de postulaciones rechazadas (`/api/candidates/purge-retention/cron`, 12 meses por defecto).
- Permiso separado `candidates:sensitive` para ver salud y otros datos delicados.
- El micrositio arma la ficha campo por campo: no expone RUT, edad ni contacto.
- Avisos `/aether/privacidad`, `/aether/encargado` y `/aviso-privacidad`.

**Brechas [V salvo indicación]:**

| # | Brecha | Evidencia | Por qué importa |
|---|---|---|---|
| P1 | **Fotos de candidatas en bucket público**, también las que sube la postulante desde el formulario | `src/app/api/candidates/photo-upload/route.ts:56`, `src/app/api/public/candidates/[token]/photo/route.ts:60` (`access: 'public'`) | La URL es difícil de adivinar, pero cualquiera que la obtenga la ve para siempre, aunque la postulación se rechace o se borre. Muchas fotos de certámenes son de cuerpo entero, a veces de menores. |
| P2 | **Borrador del contrato de imagen en bucket público** | `src/app/api/candidates/contract/request-signature/route.ts:46`. El propio comentario reconoce el pendiente (hallazgo A-5/SEG-04 de 2026-09-27) | El contrato trae nombre, RUT, domicilio y datos del apoderado. |
| P3 | **Consentimiento de menores no verificable:** el apoderado es un nombre y un RUT que escribe la propia postulante. El formulario estándar pide solo la edad declarada, no la fecha de nacimiento | `src/modules/candidates/schema.ts:120-176`; modelo `Candidate` (`declaredAge`, `guardianName`, `guardianRut`, `privacyGuardianProvided`) | El art. 16 quáter exige que el consentimiento de un menor de 14 años, y el de datos sensibles hasta los 16, lo den sus padres o representantes ([análisis Lawwwing](https://lawwwing.com/chile-vs-rgpd-similitudes-diferencias/), [Ecija](https://www.ecija.com/actualidad-insights/ninos-y-adolescentes-frente-a-las-plataformas-digitales-hacia-una-mayor-regulacion-de-algoritmos-redes-sociales-y-datos-personales/), [DOE](https://actualidadjuridica.doe.cl/con-permiso-de-los-padres-la-estrecha-base-de-licitud-para-tratar-datos-de-ninos-y-ninas-en-la-nueva-ley-de-proteccion-de-datos-personales/)). La ley no fija un método de verificación, pero «la menor escribe el RUT de su mamá» difícilmente prueba nada. [NC: requiere opinión legal; las fuentes difieren en los umbrales 14/16] |
| P4 | **Datos sensibles (salud) sin consentimiento separado y en texto plano** | `Candidate.condicionesMedicas` (texto libre, sin cifrar); un solo `aceptaTratamientoDatos` | Los datos de salud son sensibles: necesitan consentimiento expreso y específico, y en menores, el de su representante. El permiso `candidates:sensitive` protege la pantalla, pero no la base ni el respaldo. |
| P5 | **Medidas corporales** (cintura, caderas, estatura) de postulantes, incluidas menores | Campos `waistCm`, `hipsCm`, `heightCm` | No son «sensibles» en la letra de la ley [S], pero pedírselas a menores es delicado. Conviene que el organizador pueda no pedirlas a menores y que se justifique la finalidad. |
| P6 | **Transferencia internacional:** la app corre en EE. UU. (`cle1`) y los agentes de IA envían datos de negocio a Google y otros | `vercel.json`, `src/modules/agents/` | La lista de subencargados existe. Falta comprobar que mencione a los proveedores de IA y que los avisos expliquen la transferencia [NC]. |
| P7 | **La exportación de respaldo incluye toda la ficha de candidatas** (salud, apoderado) | `src/modules/backup/` excluye solo credenciales | Es correcto para la portabilidad, pero el archivo descargado necesita advertencias y bitácora. La bitácora existe en `exports`; no comprobé que exista para `backup` [NC]. |

---

## 4. Riesgos críticos (ordenados)

| # | Riesgo | Severidad | Evidencia | Mitigación |
|---|---|---|---|---|
| R1 | Fotos y contratos de postulantes (incl. menores) en almacenamiento público | **Crítica** | P1, P2 | Subirlos con `putPrivate` y servirlos por una ruta autenticada (ya existe el patrón en `document-upload` y `contract/route.ts`). Copiar al bucket público solo la foto que el equipo marque para el micrositio. Migrar y borrar los blobs antiguos. |
| R2 | Consentimiento de menores y datos de salud | **Crítica (legal)** | P3, P4 | Pedir fecha de nacimiento siempre. Si es menor: enviar un correo de consentimiento al apoderado con enlace y registro de quién, cuándo e IP, y no guardar salud ni medidas hasta que se confirme. Agregar un consentimiento separado para salud. Cifrar `condicionesMedicas` con el keyring. |
| R3 | Boletas electrónicas no se envían al SII | **Alta (tributaria)** | `src/lib/chile/dte/submission.ts:20-23` | El SII tiene una API REST propia para boletas, con su propio token y un diagnóstico por track id ([SII, instructivo de boleta](https://www.sii.cl/factura_electronica/factura_mercado/Instructivo_Emision_Boleta_Elect.pdf)). Además existe el Resumen de Ventas Diarias, ex RCOF ([SII FAQ](https://www.sii.cl/preguntas_frecuentes/bol_electr_vtas_serv/001_380_7807.htm)). [NC: confirmar con el SII si el RVD sigue siendo obligatorio hoy.] Mientras no esté, el POS, la tienda, la academia y las entradas no pueden ofrecerse como «boleta electrónica válida». |
| R4 | Empresas sin CAF emiten documentos sin validez tributaria (por diseño) | **Alta (comercial)** | CLAUDE.md §3, `cafId: null` | Un cliente nuevo puede creer que está cumpliendo. Mostrar un aviso permanente y bloqueante en la emisión («este documento no es válido ante el SII») mientras no haya CAF. |
| R5 | Entradas y votos pagados sin pasarela | **Alta (fraude y operación)** | `ticketing.service.ts:259-335`, `public-voting.service.ts:108-183` | Reusar Khipu (ya integrado, con la regla de «consultar antes de marcar pagado») o Webpay. En votación pagada, un error manual cambia el resultado: riesgo reputacional. |
| R6 | Flujo `auto-fix` de CI con permisos de escritura que lee texto originado en producción | **Media-alta** | `.github/workflows/auto-fix.yml`: el título del issue entra directo al prompt (`${{ github.event.issue.title }}`), con `contents: write`, `Bash(git:*)` y `gh api` | El mensaje de error puede llevar texto que escribió un visitante, lo que abre la puerta a inyección de instrucciones. Pasar el título por una variable de entorno y no interpolado. Quitar `git push` directo (dejar que la acción cree el PR). Proteger `main` con revisión obligatoria [NC: no vi la configuración de protección]. Detalle menor: autoriza `npx vitest`, pero el repo usa Jest. |
| R7 | La base de desarrollo local es la de producción | **Media-alta** | CLAUDE.md §5 | Usar ramas de Neon (una por desarrollador o por PR). Es barato y elimina el riesgo de que una migración o un script de prueba toque datos reales. |
| R8 | Reportes que cargan todo el período en memoria | **Media** | `dataset.service.ts:197-232` (`findMany` sin `take`, con `include` de ítems y productos) | Un cliente con POS (miles de boletas al mes) puede agotar la memoria o el tiempo de la función. Agregar en SQL o generar el archivo en segundo plano. |
| R9 | Dependencias vulnerables | **Media** | `npm audit`: `unzipper` (vía `exceljs`), `ws`, `effect` | Actualizar o fijar versiones con `overrides`, y verificar si la importación de Excel usa la ruta vulnerable de `unzipper` [NC]. |
| R10 | Documentación interna desactualizada | **Media** | CLAUDE.md §3 dice que no hay firma XML-DSig ni envío al SII, pero existen `signature.ts`, `sii-client.ts`, `sii-submission.service.ts` y `tests/dte-sii-submission.test.ts` | Los agentes y personas que se guían por CLAUDE.md tomarán malas decisiones (p. ej. reimplementar algo que existe). Actualizar la sección. |
| R11 | Amplitud vs. equipo | **Media (estratégica)** | 61 módulos, ~300 mil líneas, 64 commits en la historia visible | Cada módulo es superficie de soporte, manual y seguridad. Congelar los módulos que no sirvan al nicho de lanzamiento (ver §6). |

---

## 5. Brechas frente a la competencia

**Competidores considerados:** SAP Business One, Odoo (con localización chilena), Defontana y software especializado (Pageant Planet y LiveJudge en certámenes; Kydemy, Jackrabbit y Mindbody en academias).

**Limitación:** las fuentes son documentación pública y reseñas de terceros. Los precios de SAP y Defontana no son públicos y las fuentes se contradicen.

| Área | SAP B1 | Odoo | Defontana | Especializado | Aether hoy [V] | Brecha |
|---|---|---|---|---|---|---|
| **Facturación SII e IVA** | Depende de la localización o del partner ([Simplo](https://simplo.cl/herramientas/facturacion-electronica/emitir-desde/sap-business-one/)) | `l10n_cl_edi`: factura, guías, exportación, cesión a factoring (AEC), correo DTE para reclamos ([Odoo docs](https://www.odoo.com/documentation/19.0/applications/finance/fiscal_localizations/chile.html)) | Factura certificada SII, entrega certificado digital ([guía](https://www.guiadesoftware.com/software/defontana)) | No aplica | Facturas 33/34/56/61 con firma, envío y RCV; F29 calculado | **Boletas al SII**, cesión/factoring (AEC), proceso de certificación guiado |
| **Finanzas y flujo de caja** | Fuerte | Fuerte | Fuerte | No | CxC/CxP, conciliación, caja a 13 semanas, presupuestos, EEFF | Conexión bancaria directa (open banking); el flujo de caja proyectado ya supera a Defontana en claridad [S] |
| **Contratos** | Básico | Firma (Odoo Sign) | Limitado [S] | Pageant Planet: tareas y papeles de concursantes ([Pageant Planet](https://help.pageantplanet.com/hc/en-us/articles/4407882533787-How-to-Create-To-Dos-for-Your-Contestants)) | Contrato de imagen y carta de auspicio con ZapSign; checklist de firmas | Plantillas con versiones, variables y vencimientos/renovaciones (proveedores, venues, staff) |
| **CRM y postulantes** | CRM básico | CRM + Recruitment | CRM en planes altos | LiveJudge/Pageant Planet: registro, autoinscripción, mensajería ([LiveJudge](https://livejudge.zendesk.com/hc/en-us/articles/47489582462739-What-We-Do)) | Postulación pública con folio, ficha ampliada, estados, embudo comercial | Comunicación masiva segmentada a postulantes (correo y WhatsApp) con plantillas; consentimiento verificable de apoderados |
| **Auspicios** | No | Patrocinadores Oro/Plata/Bronce, stands, venta de paquetes por eCommerce ([Odoo Events](https://www.odoo.com/documentation/master/applications/marketing/events/event_sponsors.html)) | No | Débil en general (Pageant Planet: niveles de publicidad) | Tarifario, contratos con entregables, carta, pagos, micrositio | **Aether ya es superior**; falta el informe de exposición al sponsor (evidencias de entregables) para renovar |
| **Eventos y galas** | No | Entradas, credenciales, check-in ([Odoo Events](https://www.odoo.com/documentation/18.0/applications/marketing/events/create_events.html)) | No | Pageant Planet: jurado electrónico, entradas, voto del público ([Pageant Planet](https://help.pageantplanet.com/hc/en-us/articles/17607055754395-What-is-Pageant-Management-Software)) | Jurado por enlace, rondas, escrutinio con acta, escaleta en vivo, vestuario, acreditación, afiches, micrositio | **Pago en línea de entradas y votos**; asientos numerados [S]; antifraude en votación |
| **Cobros recurrentes** | No | Suscripciones (cobro con tarjeta guardada) | No [S] | Kydemy/Jackrabbit: pagos recurrentes con Stripe/PayPal, sin pasarelas chilenas ([Capterra](https://www.capterra.es/software/182724/kydemy)) | Mensualidades, cuotas, recordatorios únicos, recibos; Khipu en cuotas y academia | **Cargo automático a tarjeta** (Flow Suscripciones o Webpay Oneclick) ([Flow](https://web.flow.cl/manual-suscripciones-flowpagos.pdf)) y enlace de pago en Socios |
| **Inventario** | Fuerte | Fuerte | Multibodega en planes altos | No | PMP, multibodega, lotes, mermas, bodega móvil, consignación | Prácticamente nada para el nicho |
| **Personas y accesos** | Fuerte | Fuerte | RRHH y remuneraciones | No | Liquidaciones, vacaciones, finiquitos, portal; RBAC y sesión única | **Archivo Previred** y **Libro de Remuneraciones Electrónico** (DT) [NC: confirmar umbral de obligatoriedad]; SSO de Google/Microsoft |
| **Reportes** | Fuerte (Crystal) | Fuerte | Medio (reseñas bajas en Capterra: [Capterra](https://www.capterra.es/software/196372/defontana-erp)) | Resultados de jurado en vivo | Libro Excel, Radiografía 360, analítica | Reportes por certamen o curso listos para el directorio; rendimiento con volumen |
| **Precio** | Licencia ~USD 1.350–3.200 por usuario más implementación de USD 30–100 mil ([The CFO Club](https://thecfoclub.com/es/tools/precios-sap-business-one/), [Guía de Software](https://www.guiadesoftware.com/blog/mejor-erp-pymes-chile)) [no oficial] | Standard ≈ USD 31 por usuario al mes; Custom ≈ USD 61–76 ([odoo.com](https://www.odoo.com/pricing-plan)) [cifras en conflicto] | Desde UF 0,5 al mes según una fuente, o $29.000 por usuario según otra ([Guía de Software](https://www.guiadesoftware.com/software/defontana)) | USD por concurso o por mes [S] | Plan Eventos $119.990 + IVA al mes con usuarios incluidos [V] | Competitivo frente a Odoo con 4 o más usuarios. **Falta poner precio a DTE, Academia y Socios** |

### Módulos faltantes (para el nicho)

1. **Envío de boletas al SII** (y el Resumen de Ventas Diarias si sigue vigente).
2. **Pasarela en entradas y votación** (Khipu/Webpay ya existen en el código).
3. **Cargo automático de mensualidades** (Webpay Oneclick o Flow Suscripciones) y enlace de pago en Socios.
4. **Consentimiento parental verificable** (correo o firma del apoderado) como pieza reutilizable para certámenes, academias y socios menores.
5. **Comunicación masiva** a postulantes, alumnos y socios (correo + WhatsApp Business) con plantillas y bajas.
6. **Informe al auspiciador** (entregables cumplidos con evidencia, alcance del micrositio y de la votación) para renovar auspicios.
7. **Previred y LRE** en Remuneraciones, si el nicho contrata staff con contrato.
8. **Gestión de contratos general** (vencimientos, renovaciones, versiones), más allá de candidatas y sponsors.
9. **Asientos numerados o aforo por sector** en entradas [S: no vi modelo de asientos].

---

## 6. Diferenciación: dónde Aether puede ganar

No conviene competir con SAP u Odoo en amplitud. **Aether puede ser el único sistema chileno que lleva un certamen, una academia o una organización de socios de punta a punta, con la plata y el SII incluidos.** Ninguno de los competidores revisados cubre todo esto a la vez [V en lo propio, S en lo ajeno]:

1. **Un solo flujo para el nicho:** convocatoria → postulación → contrato firmado → jurado → gala en vivo → votación pagada → auspicios cobrados → boleta o factura → contabilidad. Odoo tiene eventos y sponsors, pero no jurado, escaleta ni postulación con apoderado. Pageant Planet tiene jurado, pero no SII ni contabilidad chilena.
2. **Chile de verdad:** RUT, SII (facturas y, pronto, boletas), F29 calculado, Khipu, Webpay, UF, Previred y una Ley 21.719 resuelta como producto. Este último punto es un argumento comercial fuerte: «postulaciones de menores con consentimiento del apoderado y portal de derechos, listo para la ley nueva».
3. **Simplicidad por diseño:** módulos por interruptor y menú configurable (ya existe). Propuesta: **plantillas de arranque por rubro** («Certamen», «Academia de baile», «Club o asociación») que enciendan solo los módulos y menús necesarios y precarguen plantillas de contrato, rondas y tarifas.
4. **Automatización con criterio:** motor de flujos, agentes y MCP ya existen. Propuestas de alto valor y bajo costo, sobre el motor actual:
   - recordatorio automático al apoderado que no confirmó;
   - aviso al sponsor cuando se cumple un entregable;
   - cobro de la mensualidad y boleta automática al pagar;
   - resumen de la gala para el directorio.
5. **Precio claro y en pesos:** planes por rubro (no por módulo) y con usuarios incluidos, frente a licencias en dólares más implementación. Sugerencia: un plan **«Certamen»** de temporada (cobro por edición o por meses activos), porque un certamen opera intensamente 3–4 meses al año [S: hipótesis de negocio a validar con clientes].

**Qué no hacer:** no invertir ahora en manufactura, retail avanzado, multimoneda ni comercio electrónico para el lanzamiento del nicho. Están bien hechos, pero no deciden la venta. Pueden seguir disponibles sin ser el mensaje.

---

## 7. Mejoras recomendadas (además de lo crítico)

- **Prueba de guardas automática:** un test que recorra todos los archivos `'use server'` y falle si una acción exportada no llama a un guard en su primera línea (directa o vía envoltorio declarado). Convierte la regla de CLAUDE.md en garantía.
- **Prueba de `companyId`:** una regla de lint o un test que detecte `prisma.<modelo>.findMany/update/delete` sin `companyId` en modelos con tenant.
- **Precios faltantes:** DTE, Academia, Socios y Cobros, y Tienda (`UNPRICED_FEATURES`).
- **Rendimiento:** paginar o agregar en SQL en `reports`, `intelligence` y `cash-forecast`. Medir con datos de volumen de un cliente con POS.
- **Pruebas donde faltan:** `fees`, `org-chart`, `alerts`, `documents`, `production`, `judging` (la lógica de escrutinio merece pruebas propias: decide ganadoras).
- **UX móvil [NC]:** existen la verificación responsiva de páginas públicas y `e2e/workspace-responsive.spec.ts`. Falta una revisión en teléfono real de los flujos del nicho: jurado votando en la gala, check-in de entradas, asistencia por QR y postulación.
- **Restauración:** documentar y ensayar una restauración desde Neon (tiempo objetivo, responsable). La exportación JSON no sirve para recuperarse.
- **CLAUDE.md:** actualizar §3 (DTE) y el número de módulos (dice 59; hay 61).

---

## 8. Hoja de ruta priorizada

**Impacto:** A = alto, M = medio. **Esfuerzo:** S ≈ días, M ≈ 1–3 semanas, L ≈ 1–2 meses (estimación sin conocer al equipo).

### Ahora (próximas 4 semanas): bloquear el lanzamiento hasta cerrar esto

| # | Tarea | Impacto | Esfuerzo |
|---|---|:-:|:-:|
| 1 | Fotos y contratos de postulantes a bucket privado + migración de los existentes (R1) | A | S–M |
| 2 | Fecha de nacimiento obligatoria + consentimiento del apoderado por correo con registro + consentimiento separado para salud + cifrado de `condicionesMedicas` (R2) | A | M |
| 3 | Pago en línea de entradas y votos con Khipu (reutilizar `src/lib/payments/khipu.ts` y su regla de consulta) (R5) | A | M |
| 4 | Aviso bloqueante de «documento sin validez» para empresas sin CAF (R4) | A | S |
| 5 | Endurecer `auto-fix.yml` (título vía variable de entorno, sin push directo, protección de `main`) (R6) | M | S |
| 6 | Actualizar dependencias vulnerables (R9) y CLAUDE.md §3 (R10) | M | S |
| 7 | Poner precio a DTE, Academia y Socios; definir los 3 planes por rubro | A | S |

### En 3 meses

| # | Tarea | Impacto | Esfuerzo |
|---|---|:-:|:-:|
| 8 | Envío de boletas al SII (API REST de boletas) + RVD si aplica (R3) | A | L |
| 9 | Cargo automático de mensualidades (Webpay Oneclick, ya usado en la suscripción propia según ADR 0019, o Flow) + boleta automática al pagar | A | M–L |
| 10 | Plantillas de arranque por rubro (certamen, academia, club) | A | M |
| 11 | Comunicación masiva a postulantes, alumnos y socios (correo; WhatsApp después) | A | M |
| 12 | Informe al auspiciador con evidencias de entregables | M | M |
| 13 | Ramas de Neon para desarrollo (R7) + ensayo de restauración | M | S |
| 14 | Pruebas automáticas de guardas y de `companyId` | M | S–M |
| 15 | Reportes paginados o en segundo plano (R8) | M | M |

### Después

| # | Tarea | Impacto | Esfuerzo |
|---|---|:-:|:-:|
| 16 | Archivo Previred y LRE en Remuneraciones | M | M–L |
| 17 | Gestión de contratos general (vencimientos, versiones) | M | M |
| 18 | Asientos numerados y aforo por sector en entradas | M | L |
| 19 | Open banking (conciliación automática) | M | L |
| 20 | Cesión de facturas (AEC) para productoras que hacen factoring | M | M |
| 21 | Antifraude en votación pagada (límites por medio de pago o dispositivo, auditoría pública del conteo) | M | M |

---

## 9. Lo que no pude comprobar

- El comportamiento real de las pantallas, sobre todo en móvil (no levanté la app).
- Las 29 suites de base de datos y las pruebas e2e (requieren Postgres y navegador con datos).
- Que **todas** las consultas filtren por `companyId` y que **todas** las acciones tengan guarda: solo hice muestreo y búsquedas heurísticas.
- Si la postergación de la Ley 21.719 ya se publicó en el Diario Oficial.
- Los umbrales exactos del art. 16 quáter (14/16 años): las fuentes difieren; se necesita opinión legal.
- Si el Resumen de Ventas Diarias de boletas sigue siendo obligatorio.
- Los precios actuales de SAP B1 y Defontana (no son públicos) y los de Odoo (las fuentes se contradicen).
- La configuración de protección de ramas en GitHub, las variables de entorno en Vercel y la política de respaldos de Neon.
