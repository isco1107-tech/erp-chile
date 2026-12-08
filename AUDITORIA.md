# Auditoría de Aether: foco en supermercados, minimarkets y almacenes (diciembre 2026)

> Fecha: 8 de diciembre de 2026 · Rama: `ccr-f7df31ab-51veal` · Alcance: todo el repositorio, solo lectura (no se modificó código ni datos ni se consultó la base de producción).
> **Nicho objetivo:** supermercados de barrio y cadenas regionales pequeñas, minimarkets y almacenes de Chile. La academia, los certámenes y los socios quedan fuera del foco comercial; sus riesgos aparecen solo cuando afectan a la plataforma.

## Cómo leer este informe

- **[V] Verificado:** lo vi en el código o lo ejecuté (con archivo y línea cuando aplica).
- **[S] Supuesto:** inferido de la estructura, de nombres, de comentarios o de la documentación interna, sin probarlo.
- **[NC] No comprobado:** no se puede comprobar desde aquí (requiere base, hardware, SII o una opinión legal).

Lo que se ejecutó **[V]**:

| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | 0 errores |
| `jest` (329 suites) | 300 pasan · 29 omitidas (necesitan Postgres) · 5.205 pruebas en verde, 0 fallas |
| `eslint .` | 0 errores, 20 advertencias |
| `npm audit --omit=dev` | 1 crítico (solo Windows), 7 altos, 17 moderados |
| `any` / `@ts-ignore` en `src/` | 0 |
| Secretos versionados | Ninguno (solo `.env.example`) |

**No se ejecutó:**
- las pruebas e2e;
- las 29 suites que usan base de datos;
- el build;
- **ninguna prueba con hardware real**: lector, impresora térmica, cajón, balanza ni terminal de pago. El propio repo declara que nada de eso se probó físicamente (`.claude/rules/pos.md`, ADR 0012 y 0016).

---

## 1. Resumen ejecutivo

**Aether ya tiene más retail del que tiene la mayoría de los POS chilenos para pymes** [V]:
- **Caja:** varias cajas con turno por cajero, arqueo y cajón auditado, lectura de etiquetas de balanza (EAN-13 de peso o precio variable).
- **Catálogo y existencias:** empaques (six-pack, caja x12), lotes y vencimientos con FEFO, mermas con responsable, bodega móvil en el celular.
- **Análisis:** reposición predictiva y métricas de retail (stock muerto, mapa de calor de precios, canasta cruzada).
- **Terceros:** consignación de concesionarios (panadería, flores) y portal del proveedor.
- **Administración:** compras, tesorería, contabilidad y remuneraciones.

Para un almacén, eso es más que suficiente. Para un supermercado, es una base excelente.

**Hoy un supermercado no puede operar solo con Aether.** Lo bloquean cuatro brechas, todas verificadas en el código:

1. **La boleta electrónica no se envía al SII.** El sistema timbra la boleta, pero el envío excluye a propósito los códigos 39 y 41 (`src/lib/chile/dte/submission.ts:20-23`). Las facturas sí se firman y se envían. Un supermercado emite cientos o miles de boletas al día: sin esto no hay producto.
2. **La caja no se conecta al terminal de pago.** El cajero cobra en el terminal y confirma a mano (`.claude/rules/pos.md`). Esto trae errores de monto, deja la venta sin código de autorización y complica la conciliación de abonos.
3. **La caja no vende sin internet.** Cada venta se confirma en el servidor (ADR 0011, `PosTerminal.tsx:186-188`). Un corte detiene todas las cajas a la vez. El servidor corre en EE. UU. (`vercel.json`, región `cle1`), así que cada venta además viaja fuera de Chile [V]. La latencia real no la medí [NC].
4. **Una venta acepta un solo medio de pago.** El esquema exige un único `paymentMethod` (`src/modules/pos/schema.ts:72`). No se puede pagar «$10.000 en efectivo y el resto con débito», algo cotidiano en caja.

Siguen dos brechas comerciales que pesan en la decisión de compra:
- **No hay promociones** (2x1, segunda unidad, precio por horario, combos).
- **No hay fidelización ni cupones.**

No encontré nada de esto en `pos`, `sales` ni en el esquema [V].

**El mercado:** según Sercotec, hay más de 146.000 almacenes de barrio en Chile, y un estudio citado por Mediabanco dice que solo el 19% usa software de inventario y ventas ([Mediabanco](https://www.mediabanco.com/?p=301802)) [cifras de terceros, sin fecha clara]. El espacio existe. **Lo que gana en ese segmento es una caja simple, rápida, legal y que no se cae**, no la amplitud del ERP.

**Recomendación central:** lanzar en dos escalones.
1. **«Almacén y minimarket»:** boleta al SII, caja sin conexión, pago mixto y terminal integrado. Es lo mínimo para competir con Bsale, Tuu o SumUp.
2. **«Supermercado»:** se suman promociones, cambios de precio programados, fidelización por RUT, reponedor y más bodegas o sucursales. Ahí Aether puede ser claramente superior, porque ya tiene la mitad difícil hecha: lotes, mermas, reposición predictiva, consignación y contabilidad.

**Corrección a mi entrega anterior:** el timbre PDF417 en el papel **ya no es obligatorio** (Res. Ex. SII N° 207 de diciembre de 2025, que lo deja opcional; [SII](https://www.sii.cl/normativa_legislacion/resoluciones/2025/reso207.pdf)). Que el ticket del POS no lo imprima no es una brecha legal [V del ticket, `src/lib/pos/ticket.ts`]. Sí sigue siendo obligatorio entregar la representación impresa o virtual de la boleta (Res. 53/2025, [SII](https://www.sii.cl/normativa_legislacion/resoluciones/2025/reso53.pdf)).

---

## 2. Inventario

### 2.1 Tecnología [V]

- **App:** Next.js 16 (App Router, Server Actions), React 19, TypeScript estricto, Tailwind v4, Zod.
- **Datos:** PostgreSQL en Neon con Prisma 7; 199 modelos y 149 migraciones idempotentes.
- **Infraestructura:** Vercel (`cle1`, EE. UU.), Vercel Blob, Cloudflare/Turnstile, Brevo.
- **Caja:** app web `/pos` más cliente de escritorio Tauri/Rust (`desktop-client/`, sin puente nativo de impresión). Hardware por Web Serial, WebUSB o impresora del sistema con ESC/POS (`src/lib/pos/hardware/`).
- **Pagos:** Webpay (tienda en línea y suscripción propia), Khipu (cuotas y academia). **Ninguno en la caja.**
- **SII:** CAF, folios con bloqueo, TED, firma XML-DSig, envío SOAP de facturas, RCV y DTE recibidos (`src/lib/chile/dte/`, `src/modules/dte/`).

### 2.2 Módulos relevantes para un supermercado

**Estado:** **Completo** = servicio, acciones con permisos, pantalla y pruebas, con el flujo cerrado. **Parcial** = le falta algo que el rubro da por hecho. No encontré módulos «solo interfaz» [V].

| Módulo | Función en el rubro | Datos principales | Estado | Evidencia |
|---|---|---|---|---|
| `pos` (+ `src/lib/pos`) | Multicaja, turno por cajero, RUT al primer producto, cobro por teclado, ventas en espera, cajón e impresora ESC/POS, etiquetas de balanza | `CashShift`, `PosTerminal`, `SalesDocument` | **Parcial:** sin terminal de pago, sin modo sin conexión, sin pago mixto, sin promociones, sin devolución en caja [S: no encontré devoluciones en `src/modules/pos` ni `src/components/pos`] | `pos.service.ts:128` (`createPosSale`), `schema.ts:72`, ADR 0011/0012/0016 |
| `dte` | Boleta (39/41) y factura (33/34), notas de crédito y débito | `DteCaf`, `DteCertificate`, `SalesDocument.sii*` | **Parcial:** facturas al SII sí, **boletas no** | `submission.ts:20-23`, `sii-submission.service.ts` |
| `inventory` | Catálogo con EAN, PLU de balanza, empaques, multibodega, lotes/FEFO, conteos, mermas con responsable, trazabilidad, retiro de lote | `Product`, `Stock`, `InventoryMovement`, `ShrinkageLiability` | Completo | 7.936 líneas, 31 pruebas; `src/lib/inventory/pmp.ts` |
| `warehouse-mobile` | Bodega en el celular (PWA): llegadas, mermas y traslados con foto, idempotente | `BodegaOp*` | Completo; la llegada no se ata a la orden de compra | ADR 0004/0005 |
| `retail` | Retail en vivo, stock muerto, mapa de calor, canasta cruzada, reposición predictiva | — (derivado) | Completo (sugiere; no crea promociones) | `.claude/rules/retail.md` |
| `purchases` | Solicitudes, OC, recepción por entregas, factura de proveedor | `PurchaseDocument` | Completo | 3.358 líneas |
| `dte` recibidos + `invoice-archive` | XML del proveedor, RCV, archivo privado | `ReceivedDte*`, `InvoiceArchive` | Completo | `received.service.ts`, `rcv.service.ts` |
| Portal del proveedor + consignación + Seller Center | El distribuidor ve su stock y ventas; concesionarios con liquidación | `Consignor*` | Completo (la liquidación no genera asiento ni DTE, por diseño) | ADR 0009/0010 |
| `treasury` | Bancos, cartolas, conciliación, cheques, pago a proveedores en lote, flujo de caja | `BankAccount`, `BankLine`, `Payment` | Completo (cartola por archivo, sin conexión bancaria) | `banks.service.ts` |
| `accounting` + F29 | Asientos automáticos, libros, EEFF, cierre, F29 sobre documentos reales | `JournalEntry`, `TaxPeriod` | Completo | `src/lib/chile/f29.ts` |
| `hr` | Liquidaciones, vacaciones, finiquitos | `Employee`, `PayrollPeriod` | **Parcial:** sin archivo Previred cargable, sin LRE y sin turnos | `payroll.service.ts:461-479` (solo resumen Excel) |
| `customer-care` | Clientes inactivos por RUT, encuestas NPS | `Survey*` | Completo (básico); **sin puntos ni cupones** | `.claude/rules/fidelizacion-calidad-tareas.md` |
| `ecommerce` | Tienda en línea con retiro o despacho y stock reservado contra la caja | `Store*` | Completo (sin precio en el tarifario) | ADR 0006–0008 |
| `quality`, `tasks` | Procedimientos (cadena de frío), tareas recurrentes (revisar vencimientos) | varios | Completo (básico) | — |
| `intelligence`, `analytics`, `control` | Radiografía 360, caja a 13 semanas, app del dueño | — | Completo | `src/lib/intelligence/` |
| `import` | Carga masiva con código de barras y PLU | — | Completo | `tests/import-product-codes.test.ts` |
| `reports` | Libro Excel del período | — | Parcial: carga todo en memoria (ver R7) | `dataset.service.ts:197-232` |

**Fuera del foco** (existen y funcionan, pero no venden supermercados):
- **Eventos:** `projects`, `candidates`, `judging`, `production`, `sponsorships`, `ticketing`, `public-voting`.
- **Formación y socios:** `academy`, `member-billing`.
- **Otros:** `manufacturing`, `service-desk`, `web-sites`, `org-chart`, `fixed-assets` y `budgets` (útiles pero secundarios).

En total hay 61 módulos [V].

---

## 3. Auditoría (notas de 1 a 5)

**Escala:** 5 = maduro · 4 = sólido con detalles · 3 = usable con brechas visibles · 2 = débil · 1 = ausente o riesgoso.

Las notas de UX y Rendimiento son estimaciones a partir del código, sin usar la app ni medir con hardware [S].

| Módulo (rubro) | Func. | UX (incl. móvil) | Código | Pruebas | Rend. | Seg. | Nota clave |
|---|:-:|:-:|:-:|:-:|:-:|:-:|---|
| **POS / caja** | **3** | 4 | 4 | 4 | **2** | 4 | Buen flujo de teclado; depende de internet y de un servidor en EE. UU.; un solo medio de pago |
| **DTE / boleta** | **2** | 3 | 5 | 5 | 4 | 5 | Núcleo excelente; **la boleta, que es el 95% del rubro, no se envía** |
| Inventario y perecibles | 5 | 4 | 4 | 5 | 4 | 4 | Lo mejor del producto para el rubro |
| Bodega móvil | 4 | **5** | 5 | 4 | 4 | 5 | Pensada para el teléfono; funciona con cola idempotente |
| Retail / reposición | 4 | 4 | 4 | 3 | 3 | 4 | Diferenciador real; falta cerrar el ciclo (sugerir traslado antes que compra) |
| Compras y proveedores | 4 | 4 | 4 | 4 | 4 | 4 | Falta recibir contra la OC desde el celular |
| Portal del proveedor / consignación | 4 | 4 | 4 | 4 | 4 | 5 | Raro en el segmento pyme |
| Tesorería | 4 | 4 | 4 | 3 | 4 | 4 | Sin abonos de tarjeta automáticos |
| Contabilidad / F29 | 4 | 3 | 4 | 5 | 3 | 4 | |
| Remuneraciones | 3 | 3 | 4 | 3 | 4 | 4 | Sin Previred, LRE ni turnos |
| Fidelización | **2** | 3 | 4 | 3 | 4 | 3 | Solo inactivos y encuestas; sin puntos ni cupones |
| Tienda en línea | 4 | 4 | 4 | 4 | 4 | 4 | Sin precio en el tarifario |
| Reportes | 3 | 3 | 4 | 2 | **2** | 4 | No escala con miles de boletas |
| Auth / equipo / plataforma | 5 | 4 | 5 | 4 | 4 | 5 | Sesión única, TOTP, IP permitidas, sin superusuarios |
| Protección de datos | 4 | 3 | 4 | 4 | 4 | 4 | Portal de derechos, registro de actividades, incidentes |

### 3.1 Rendimiento de la caja (lo más sensible del rubro)

- **Catálogo:** se carga completo al abrir la caja para que el escáner responda al instante (`pos.service.ts:470-505`) [V]. Con 10–20 mil productos es manejable, pero conviene medir el peso de la respuesta y el tiempo de apertura [NC].
- **Ida y vuelta:** cada venta va al servidor y vuelve, dentro de una transacción con bloqueo de turno y de stock [V]. Con servidor en `cle1` (EE. UU.) y una base Neon de región desconocida para mí [NC], la latencia por venta puede ser de cientos de milisegundos. En hora punta, con varias cajas, los bloqueos sobre el mismo turno y las mismas filas de stock (pan, bebidas) pueden encolarse [S: no hay prueba de carga].
- **Reportes:** `buildReportDataset` trae todo el período con ítems y productos, sin límite [V]. Un supermercado con 1.000 boletas diarias acumula unas 30.000 boletas al mes con sus líneas. Puede exceder la memoria o el tiempo de una función serverless.

### 3.2 Seguridad (transversal) [V salvo indicación]

- **Bien resuelto:**
  - autenticación con bcrypt y JWT en cookie estricta;
  - `getAuthContext` relee la base y falla cerrado;
  - sesión única por usuario, TOTP de un uso y limitador de intentos en Postgres;
  - permisos por acción con `requireAuthWithPermission` y `requireAuth(roles)` retirado;
  - filtro por `companyId` en lo muestreado;
  - CAF y certificados cifrados con AES-256-GCM;
  - tipo de archivo detectado por firma binaria.
- **En la caja:** abrir el cajón sin venta exige motivo y queda en la bitácora, y los precios, el IVA y los descuentos los decide el servidor, nunca el navegador. Ambas cosas son fuertes contra el fraude interno, el principal riesgo de un supermercado.
- **No comprobado:** no revisé las ~600 acciones una por una; solo muestreo y búsqueda heurística [NC].
- **Dependencias:** `unzipper` (zip slip, vía `exceljs`, que se usa en importaciones de Excel), `ws` y `effect` (DoS/ReDoS). `cross-spawn` es crítico solo en Windows; la app de escritorio corre en Windows, pero no comprobé si la empaqueta [NC].

### 3.3 Ley 21.719 aplicada al rubro

**Vigencia:** la ley debía regir el 1 de diciembre de 2026. El Congreso despachó la postergación al **15 de octubre de 2027** y faltaba la publicación en el Diario Oficial [NC] ([TheNextSecurity](https://www.thenextsecurity.cl/insights/congreso-despacha-postergacion-ley-21719-octubre-2027/), [Datos Protegidos](https://tusdatosprotegidos.cl/blog/postergacion-ley-21719-octubre-2027)).

| # | Hallazgo | Evidencia | Recomendación |
|---|---|---|---|
| P1 | **La caja crea una ficha por cada RUT de persona y le asocia todas sus compras.** Esas compras se usan luego para «clientes inactivos» y análisis | `pos.service.ts:55-80` (`resolveCustomer` crea el `Contact`) | Es un historial de consumo de personas naturales: hay que informarlo (aviso en caja o en la boleta), declarar la finalidad en el registro de actividades y distinguir «pidió factura» de «se suma al club». La fidelización (brecha G6) debe nacer con consentimiento explícito. |
| P2 | Datos de trabajadores (liquidaciones, salud previsional) | `hr` | Ya están protegidos por el permiso de remuneraciones y por la búsqueda de datos personales [V]. Correcto. |
| P3 | Transferencia internacional: el servidor está en EE. UU. y los agentes de IA usan proveedores externos | `vercel.json`, `src/lib/privacy/subprocessors.ts` | Confirmar que la lista de subencargados y el aviso incluyan a los proveedores de IA [NC]. |
| P4 | Ya existe: portal de derechos, plazos, registro de actividades, incidentes y búsqueda de una persona | `src/modules/data-protection/` | Es un argumento de venta frente a POS que no lo tienen. |
| P5 | **Riesgo de plataforma fuera del rubro:** fotos y contratos de postulantes, incluidas menores, en bucket público; consentimiento del apoderado no verificable; salud sin cifrar | `photo-upload/route.ts:56`, `public/candidates/[token]/photo/route.ts:60`, `request-signature/route.ts:46`, `candidates/schema.ts:120-176` | Aunque el foco no sean los certámenes, el módulo existe y hay clientes. Una filtración afectaría la marca Aether completa. Corregirlo es barato (`putPrivate` ya existe). |

---

## 4. Riesgos críticos (ordenados para el rubro)

| # | Riesgo | Severidad | Evidencia | Mitigación |
|---|---|---|---|---|
| R1 | **Boletas no se envían al SII** | **Crítica** | `submission.ts:20-23` | El SII usa una API REST propia para boletas, con token propio y diagnóstico por track id ([instructivo SII](https://www.sii.cl/factura_electronica/factura_mercado/Instructivo_Emision_Boleta_Elect.pdf)). Revisar si sigue vigente el Resumen de Ventas Diarias, ex RCOF ([FAQ SII](https://www.sii.cl/preguntas_frecuentes/bol_electr_vtas_serv/001_380_7807.htm)) [NC]. Reutilizar firma, certificado y reserva contra envíos dobles, que ya existen para facturas. |
| R2 | **Empresas sin CAF emiten comprobantes sin validez** | **Alta** | CLAUDE.md §3; el ticket ya imprime «Sin validez tributaria: no es boleta» (`src/lib/pos/ticket.ts`) | Bien que el papel lo diga. Falta un aviso visible para el **dueño** en la configuración y al abrir caja. |
| R3 | **Caja detenida sin internet** | **Alta** | ADR 0011, `PosTerminal.tsx:186-188` | Modo contingencia con un ADR propio: folios reservados por caja, cola local idempotente (el patrón `clientOpId` de bodega móvil ya existe), stock que se concilia después y tope de tiempo y de monto. |
| R4 | **Sin terminal de pago integrado** | **Alta** | `.claude/rules/pos.md` | Transbank tiene «POS Integrado» por puerto serial o USB, con SDKs y manuales públicos ([Transbank Developers](https://transbankdevelopers.cl/producto/posintegrado)). Defontana ya integra Transbank y Getnet ([Defontana: Transbank](https://intercom.help/defontanaerp/es/articles/9212057-integracion-con-transbank), [Getnet](https://intercom.help/defontanaerp/es/articles/13789703-integracion-con-getnet)). Hacerlo en la app Tauri (acceso nativo al puerto), que es justo para lo que existe. |
| R5 | **Un solo medio de pago por venta** | **Alta (operativa)** | `src/modules/pos/schema.ts:72` | Varios pagos por venta, con el arqueo por medio de pago. Cambio de esquema aditivo. |
| R6 | La base de desarrollo es la de producción | Media-alta | CLAUDE.md §5 | Ramas de Neon por desarrollador. Con datos de ventas reales de supermercados, el riesgo crece. |
| R7 | Reportes sin límite | Media | `dataset.service.ts:197-232` | Agregar en SQL o generar en segundo plano. |
| R8 | Flujo `auto-fix` de CI con escritura que interpola el título del issue en el prompt | Media-alta | `.github/workflows/auto-fix.yml` | Pasar el título por variable de entorno, quitar `git push` directo y proteger `main`. |
| R9 | Documentación interna desactualizada | Media | CLAUDE.md §3 y `docs/supermercado.md` §3 dicen que no hay firma ni envío al SII, pero sí lo hay para facturas | Actualizar ambos: hoy confunden a quien planifique. |
| R10 | Datos de postulantes (P5) | Alta (marca) | §3.3 | Ver P5. |
| R11 | Hardware nunca probado (cajón, impresora, balanza) | Media | ADR 0012/0016 | Piloto con el equipo de un cliente real antes de vender: «Probar el cajón», «Imprimir hoja de prueba» y «Probar una etiqueta» ya existen. |

---

## 5. Brechas frente a la competencia del rubro

**Competidores:** SAP Business One, Odoo POS (con módulos chilenos), Defontana (con POS e integraciones de pago), Bsale (POS y facturación para pymes en Chile) y los POS de las adquirentes (Tuu de Haulmer, SumUp), que regalan el software con la máquina de pago.

**Limitación:** precios no públicos o contradictorios; las capacidades salen de la documentación del propio proveedor.

| Área | SAP B1 | Odoo | Defontana | Bsale / POS de adquirentes | Aether hoy [V] | Brecha |
|---|---|---|---|---|---|---|
| **Boleta electrónica al SII** | Vía partner ([Simplo](https://simplo.cl/herramientas/facturacion-electronica/emitir-desde/sap-business-one/)) | Módulos de pago o comunitarios para boleta en POS ([l10n_cl_sii_boleta_pos](https://apps.odoo.com/apps/modules/19.0/l10n_cl_sii_boleta_pos), [l10n_cl_dte_point_of_sale](https://apps.odoo.com/apps/modules/17.0/l10n_cl_dte_point_of_sale)) | Sí ([guía](https://www.guiadesoftware.com/software/defontana)) | Bsale: facturación certificada ([Capterra](https://www.capterra.com/p/196368/Bsale/)); Tuu: boleta incluida ([Lofwork](https://www.lofwork.cl/maquinas-pos-en-chile/)) | Timbra; **no envía boletas** | **R1** |
| **Terminal de pago integrado** | Vía partner [S] | Módulo `pos_transbank` ([Odoo Apps](https://apps.odoo.com/apps/modules/18.0/pos_transbank)) | Transbank y Getnet | Tuu y SumUp: el POS *es* la máquina ([SumUp](https://www.sumup.com/es-cl/recibir-pagos/pos-punto-de-venta/)) | No | **R4** |
| **Venta sin conexión** | Depende [S] | Sí, sincroniza al volver ([Odoo POS](https://ODOO.com/app/point-of-sale-features)) | [NC] | Sovos ePOS declara modo offline para documentos ([Sovos](https://sovos.com/es/iva/modulos-chile/punto-venta-electronico-epos-chile/)) | No | **R3** |
| **Pago mixto** | Sí [S] | Sí [S] | [NC] | [NC] | No | **R5** |
| **Promociones y cupones** | Sí [S] | Promociones, cupones, tarjetas de regalo y lealtad en el POS ([Odoo docs](https://www.odoo.com/documentation/19.0/applications/sales/point_of_sale/extra/pricing.html)) | [NC] | [NC] | No | G4 |
| **Fidelización** | Add-ons [S] | Puntos por producto o monto ([Odoo](https://ODOO.com/app/point-of-sale-features)) | [NC] | [NC] | Solo inactivos y NPS | G6 |
| **Balanza** | Add-ons [S] | IoT Box, Mettler-Toledo ([Odoo hardware](https://www.odoo.com/app/point-of-sale-hardware)) | [NC] | [NC] | Lee la etiqueta EAN de la balanza (no la conecta) | Exportar el maestro de PLU a la balanza (G8) |
| **Perecibles (lotes, FEFO, mermas con responsable)** | Lotes sí [S] | Lotes y vencimientos [S] | [NC] | Básico [S] | **Sí, completo** | — **Ventaja** |
| **Reposición predictiva y métricas de retail** | MRP [S] | Reglas de reabastecimiento [S] | [NC] | No [S] | **Sí** | — **Ventaja** |
| **Concesionarios y portal del proveedor** | No [S] | No nativo [S] | No [S] | No [S] | **Sí** | — **Ventaja** |
| **Contabilidad, F29 y remuneraciones integradas** | Sí | Sí | Sí | Bsale: no es ERP contable [S] | Sí (sin Previred ni LRE) | Previred/LRE (G11) |
| **Sucursales** | Sí | Sí | En planes altos | Bsale: múltiples sucursales ([Capterra](https://www.capterra.com/p/196368/Bsale/)) | Hasta **5 bodegas** (`src/lib/pricing/presets.ts:37`) | G9 |
| **Precio** | USD 1.350–3.200 por usuario más implementación de USD 30–100 mil ([The CFO Club](https://thecfoclub.com/es/tools/precios-sap-business-one/), [Guía de Software](https://www.guiadesoftware.com/blog/mejor-erp-pymes-chile)) [no oficial] | Standard ≈ USD 31 por usuario al mes ([odoo.com](https://www.odoo.com/pricing-plan)) + módulo de boleta ≈ USD 415 + partner | UF 0,5 o $29.000 por usuario al mes según la fuente ([Guía de Software](https://www.guiadesoftware.com/software/defontana)) | Tuu: software incluido con la máquina; cobra por comisión | Plan «Comercio» $32.990 + IVA al mes con POS, compras y 3 usuarios (`src/lib/pricing/catalog.ts`) [V]; **DTE sin precio** (`UNPRICED_FEATURES`) | Definir el precio con boleta incluida |

### Funcionalidades faltantes, por prioridad

**P0: sin esto no se vende a un supermercado**
- **G1** Envío de boletas al SII (R1).
- **G2** Terminal de pago integrado: Transbank primero, Getnet después (R4).
- **G3** Venta sin conexión con contingencia (R3).
- **G3b** Pago mixto (R5).

**P1: decide la compra en supermercados**
- **G4** Promociones en caja: 2x1, segunda unidad, % por categoría o marca, por horario o medio de pago, combos. Calculadas en el servidor y con el IVA repartido por `calc.ts`.
- **G5** Cambios de precio programados, cola de etiquetas de góndola por imprimir e historial de precios de lista.
- **G6** Fidelización por RUT con consentimiento: puntos, canje y cupones.
- **G7** Devoluciones y cambios en caja, con nota de crédito ligada a la boleta [S: no hay flujo en el POS].
- **G8** Exportar el maestro de PLU y precios a la balanza.
- **G9** Más de 5 bodegas y el concepto de **sucursal**: sala y reserva por local.
- **G10** Recepción contra orden de compra desde bodega móvil.

**P2: operación**
- **G11** Archivo Previred y LRE [NC: confirmar obligatoriedad según tamaño].
- **G12** Turnos del personal (el reloj control se integra, no se construye).
- **G13** Arqueo por denominación y retiros a bóveda.
- **G14** Envases retornables.
- **G15** Precio mayorista para almaceneros con RUT en caja (las listas de precio existen, `PriceList`, pero no se aplican en el POS según `docs/supermercado.md`) [S].

---

## 6. Diferenciación: dónde Aether puede ganar en supermercados

No hay que pelear con SAP. El rival real del almacén es **Tuu o SumUp** (software gratis con la máquina). El del supermercado regional es **Odoo con partner, o Defontana**. Aether puede ganar así:

1. **«La caja que además administra el negocio».** Tuu y SumUp cobran, pero no manejan lotes, mermas, proveedores, contabilidad ni F29. Odoo lo hace, pero requiere partner, módulos chilenos de terceros y configuración. Aether trae todo integrado y en español chileno. El mensaje: **«del escáner al F29 sin contador intermedio»** [S: hipótesis de posicionamiento].
2. **Perecibles y mermas como argumento de plata.** FEFO, aviso de vencimientos, merma con responsable (tienda, proveedor o concesionario), stock muerto y reposición predictiva ya existen [V]. En un supermercado, la merma es margen. Un **informe mensual «cuánto perdiste y por qué»** en la app del dueño convierte estas funciones en una razón de compra.
3. **El proveedor y el concesionario trabajan dentro del sistema.** El portal del proveedor y la consignación (panadería, flores, mascotas) son raros en el segmento [S]. Pueden reducir quiebres y conversaciones por WhatsApp.
4. **Automatización con criterio.** El motor de flujos ya tiene disparadores como «stock bajo mínimo» y «folios por agotarse» [V: `WORKFLOW_TRIGGER_DEFINITIONS`]. Sumar:
   - lote por vencer → sugerir promoción de liquidación (une G4 con lotes);
   - quiebre de góndola → traslado desde la reserva antes que comprar;
   - abonos de tarjeta → conciliación automática.
5. **Integración con Chile:** SII completo (facturas, boletas, RCV, F29), Transbank y Getnet, Previred, y la Ley 21.719 resuelta (portal de derechos y aviso en caja). Ningún POS de adquirente ofrece la parte legal de datos [S].
6. **Precio:** dos planes con boleta incluida y sin costo de implementación:
   - **Almacén:** 1 caja, sin contabilidad, para competir con Tuu en simplicidad;
   - **Supermercado:** varias cajas, sucursales, retail, contabilidad.

   Ofrecer la importación del catálogo (que ya existe) como «te migramos en un día».

**Qué no hacer ahora:** autoservicio (self-checkout), comercio electrónico avanzado, multimoneda, manufactura, y certámenes o academia en el mensaje comercial. Siguen disponibles, pero no se venden en este segmento.

---

## 7. Mejoras recomendadas (además de lo crítico)

- **Prueba de carga de la caja:** 5–10 cajas en paralelo vendiendo los mismos productos (pan, bebidas). Medir latencia y bloqueos, y decidir si conviene mover la región de Vercel y Neon más cerca de Chile (São Paulo) [NC: no conozco la región de Neon].
- **Apps nuevas que propone `docs/supermercado.md`**, que comparto: **Reponedor** (quiebre de góndola) y **Verificador de precios** (kiosko). Ambas reutilizan bodega móvil y el catálogo.
- **App del dueño:** ventas por caja y hora, cajas abiertas, quiebres y mermas del día.
- **Pruebas automáticas** que exijan guarda de permisos en toda acción `'use server'` y `companyId` en toda consulta de modelos con empresa.
- **Precio** para DTE y Tienda (hoy en `UNPRICED_FEATURES`).
- **Restauración ante desastre** documentada y ensayada con Neon. La exportación JSON no restaura.
- **Actualizar** `docs/supermercado.md` y CLAUDE.md §3 con el estado real del DTE.

---

## 8. Hoja de ruta priorizada (supermercados)

**Impacto:** A = alto, M = medio. **Esfuerzo:** S ≈ días, M ≈ 1–3 semanas, L ≈ 1–2 meses (estimación sin conocer al equipo).

### Ahora (próximas 4–6 semanas)

| # | Tarea | Impacto | Esfuerzo |
|---|---|:-:|:-:|
| 1 | **Envío de boletas al SII** (API REST de boletas + estado + RVD si aplica), con un piloto en certificación (`maullin`) | A | L |
| 2 | **Pago mixto** en la caja y en el arqueo | A | S–M |
| 3 | Aviso claro al dueño sin CAF + actualización de CLAUDE.md y `docs/supermercado.md` | M | S |
| 4 | Piloto de hardware con un cliente real (cajón, impresora, lector, balanza) | A | S |
| 5 | Aviso de privacidad en caja y finalidad declarada para el RUT de personas (P1) | M | S |
| 6 | Fotos y contratos de postulantes a bucket privado (P5, riesgo de marca) y endurecer `auto-fix.yml` | M | S |
| 7 | Precio del plan con boleta incluida | A | S |

### En 3 meses

| # | Tarea | Impacto | Esfuerzo |
|---|---|:-:|:-:|
| 8 | **Terminal de pago integrado Transbank** en la app de escritorio (luego Getnet) | A | M–L |
| 9 | **Promociones en caja** (G4) | A | M |
| 10 | **Cambios de precio programados + cola de etiquetas** (G5) | A | M |
| 11 | **Devoluciones en caja con nota de crédito** (G7) | A | M |
| 12 | Prueba de carga de cajas y decisión de región | A | S–M |
| 13 | Reportes en SQL o en segundo plano (R7) | M | M |
| 14 | Ramas de Neon para desarrollo (R6) | M | S |
| 15 | App **Reponedor** | M | M |

### Después

| # | Tarea | Impacto | Esfuerzo |
|---|---|:-:|:-:|
| 16 | **Caja sin conexión** con contingencia (ADR propio) (R3) | A | L |
| 17 | Fidelización por RUT con consentimiento (G6) | A | M–L |
| 18 | Sucursales y más de 5 bodegas (G9) | M | M |
| 19 | Exportar PLU a la balanza (G8); recepción contra OC en bodega móvil (G10) | M | M |
| 20 | Previred, LRE y turnos (G11, G12) | M | M–L |
| 21 | Verificador de precios (kiosko), envases retornables, arqueo por denominación | M | M |

> Sobre el orden de 1, 8 y 16: la boleta es la condición legal, el terminal es la queja diaria del cajero y la caja sin conexión es el miedo del dueño. Si el primer cliente es un almacén con internet estable, el terminal puede ir antes que la contingencia. Si es un supermercado en una zona con cortes, la contingencia sube.

---

## 9. Lo que no pude comprobar

- El comportamiento con hardware real (lector, impresora, cajón, balanza, terminal de pago) y la latencia real de una venta.
- Las pruebas e2e y las 29 suites con base de datos.
- Que **todas** las acciones tengan guarda y **todas** las consultas filtren por `companyId` (solo muestreo).
- Si el Resumen de Ventas Diarias de boletas sigue siendo obligatorio, y los requisitos exactos de la representación impresa (Manual de muestras impresas del SII).
- La región de la base Neon, la protección de ramas en GitHub y la política de respaldos.
- La publicación oficial de la postergación de la Ley 21.719.
- Precios actuales de Bsale, Defontana y SAP B1 (no públicos o contradictorios) y las capacidades offline o de promociones de Defontana y Bsale.
- Si el POS de Aether permite devoluciones por otra vía que no encontré (marcado [S] en G7).
