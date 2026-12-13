# Aether para supermercados, minimarkets y almacenes

Diagnóstico de los módulos que sirven para operar un supermercado, las brechas que hoy impiden operarlo solo con Aether, las aplicaciones que conviene crear y la hoja de ruta. Fecha: 2026-11-17. Actualizado: 2026-12-09 (pago con varios medios, fiado en caja, club de clientes, Directorio IA y caja sin conexión; ver §6).

> Regla de este documento: lo que está en «Hoy» existe en el código; lo que está en «Brechas» y «Apps recomendadas» **no existe todavía** y por eso no aparece en el manual ni lo ofrece el asistente.

---

## 1. Resumen

Aether ya cubre la mayor parte de la operación de una tienda de autoservicio: varias cajas con cajeros identificados, catálogo con códigos de barras y empaques, inventario por bodega con lotes y vencimientos (FEFO), mermas con responsable, bodega móvil en el celular, reposición predictiva, métricas de retail, compras, tesorería, remuneraciones y contabilidad.

Lo que sigue faltando para operar un supermercado **solo** con Aether, y que el dueño del producto decidió **no abordar por ahora**: el **envío de boletas al SII** (Aether timbra la boleta con el CAF pero no la despacha; las facturas, guías y notas sí se firman y envían) y la **integración con el terminal de pagos** (el cajero cobra en el terminal y confirma en la caja). Un supermercado que necesite boletas válidas ante el SII hoy debe emitirlas con un sistema certificado aparte. Lo de mayor impacto comercial que queda son las **promociones en caja** y el **canje de puntos**, que esperan la decisión del contador (cambian el total, el IVA y el asiento).

En esta entrega se agregó la pieza que faltaba en la caja de un supermercado: **leer las etiquetas de la balanza** (fiambrería, carnicería, verdulería) — ver §6.

---

## 2. Qué sirve hoy, por área de operación

| Área | Pantallas / módulos | Para qué en un supermercado | Límites a tener presentes |
|---|---|---|---|
| **Cajas** | Punto de Venta (`hasPos`), app Aether POS, Exportar datos | Varias cajas a la vez, cada cajero con su turno y fondo; RUT al primer producto (Enter = consumidor final); cobro por teclado; vuelto a la vista; ventas en espera; cajón e impresora ESC/POS; arqueo y supervisión de turnos; etiquetas de balanza; boletas del período a Excel; **pago con varios medios, fiado con límite por cliente y cobro de deudas en caja (nuevo)**; **venta sin conexión con comprobante provisorio, registrada sola al volver (nuevo, ADR 0022)** | Sin conexión no se fía, no se cobran deudas ni se recarga la pantalla, y una venta cuyo precio cambió queda por revisar; las boletas no se envían al SII; no se conecta al terminal de pagos; ningún cajón, impresora ni corte de red real fue probado (ADR 0012 y 0022) |
| **Catálogo y góndola** | Catálogo de Productos, Empaques, Etiquetas, Importación Masiva | Miles de productos con EAN, packs (six-pack, caja x12) que suman sus unidades, etiquetas de góndola con precio con IVA y **«por kilo» en lo que se vende a granel (nuevo)**, importación con **código de barras y PLU (nuevo)** | El precio programado no tiene fecha de término (una oferta temporal se programa como dos cambios); la lista de precios por cliente no se aplica en la caja |
| **Bodega y sala** | Inventario (Multibodega), Traslados, Toma de inventario, Movimientos de bodega, Bodega móvil | Sala de ventas y bodega de reserva como bodegas distintas; traslados; conteos con lector por sección; registro por bodega con operario, motivo y foto; el bodeguero registra llegadas, mermas y traslados desde el celular | Máximo 5 bodegas por empresa (`MAX_WAREHOUSES`) |
| **Perecibles** | Lotes y vencimientos, Trazabilidad, Retiro de lote, Mermas y responsables | FEFO automático, aviso de lotes por vencer en la campanita, mermas con motivo y foto, quién responde por cada pérdida (tienda, proveedor o seller), genealogía de un lote para un retiro del mercado | — |
| **Abastecimiento** | Solicitudes y Órdenes de compra, DTE recibidos, Archivo de facturas, Portal del proveedor, Reposición predictiva | Pedir con aprobación, recibir por entregas, cargar el XML del proveedor, que el distribuidor vea su stock y ventas (sin costos ni clientes), cuánto pedir y cuándo según ritmo, día de la semana, días de pago y tiempo de entrega | La llegada por Bodega móvil no se ata a la orden de compra |
| **Análisis comercial** | Retail en vivo, Stock muerto, Mapa de calor, Canasta cruzada, Radiografía 360, Data Analytics / Data Science, Agentes | Sell-through y días de inventario por bodega cada minuto, lo que no rota y su plata detenida, reacción de la venta a cada cambio de precio, pares que se compran juntos (lift) | Sin motor de combos: la canasta sugiere, la promoción se arma a mano. Las boletas a consumidor final no cuentan como cliente en RFM |
| **Clientes** | Fidelización, **Club de clientes (nuevo)**, Tienda en línea, Conexión con Hermes | Canal de origen, encuestas CSAT/NPS, clientes inactivos por RUT; **socios por RUT que suman puntos en la caja, permiso de ofertas con el texto aceptado y campañas por correo con baja en un clic (Brevo propio de la empresa)**; venta por internet con retiro en tienda o despacho, con stock reservado y la venta emitida por el mismo camino que la caja | Sin canje de puntos, promociones ni cupones (esperan al contador); los puntos solo se suman en la caja; las campañas no miden aperturas ni clics |
| **Concesiones** | Consignación, Seller Center | Panadería, flores o productos de terceros que son del concesionario hasta venderse, con liquidación de lo vendido menos la comisión y su portal | La liquidación no genera asientos ni documento tributario (ADR 0009) |
| **Personas y calidad** | Remuneraciones, Vacaciones & Permisos, Tareas y delegación, Calidad y procedimientos | Liquidaciones con parámetros de Previred confirmados, tareas recurrentes (revisar vencimientos, limpieza de cámaras), procedimientos con acuse de lectura e inspecciones de recepción (p. ej. temperatura de la cadena de frío con los mínimos que fije la empresa) | Sin programación de turnos ni reloj control |
| **Finanzas** | Tesorería, Bancos y conciliación, Cheques, Nóminas de pago, F29, RCV, Contabilidad, Activo fijo, Rendición de gastos | Conciliar los abonos de ventas con tarjeta, pagar a proveedores en lote, F29 sobre documentos reales, mantención de refrigeradores y balanzas como activo fijo | Ver brecha 1 (las boletas no se envían al SII) |
| **Dueño** | App Aether Control, Data Analytics, **Directorio IA (nuevo, dentro de CRM)** | Ventas, cobros y operación casi en vivo desde el celular; el gerente general y las áreas con datos (finanzas, operaciones, logística, comercial) discuten un tema en rondas sobre antecedentes reales y dejan tareas por aprobar | El Directorio IA orienta: no ejecuta nada y tiene un cupo mensual de sesiones |

---

## 3. Brechas, por prioridad

### P0 — Fuera del plan por decisión del dueño (no prometer)

1. **Envío de boletas al SII.** Facturas, guías y notas ya se firman (XML-DSig) y se envían con consulta por Track ID; las **boletas** (39, 41) se timbran con el CAF pero **no se envían** ni se hace su Consumo de Folios (CLAUDE.md §3). Mientras siga así, un supermercado necesita otro sistema para sus boletas ante el SII.
2. **Integración con el terminal de pagos.** El cajero cobra en el terminal y confirma en la caja (puede anotar el N° de operación). Integrarlo evitaría el error de monto y facilitaría conciliar los abonos.
3. ~~**Caja en contingencia sin conexión.**~~ **Hecho** (ADR 0022, propuesta para aprobación): la caja guarda la venta en el equipo con su clave idempotente, entrega un comprobante provisorio y la boleta se emite al registrarse; sin folios en el equipo. Falta probarlo con un corte real en el local y definir con el contador el respaldo tributario de una venta entregada sin boleta.

### P1 — Alto impacto comercial

4. **Promociones en caja.** 2x1, segunda unidad a X%, % por categoría o marca, precio por horario o medio de pago, combos (los que ya sugiere Canasta cruzada). Deben calcularse en el servidor como descuento de línea, con el IVA repartido por `src/modules/sales/calc.ts`, nunca enviados por la caja.
5. **Cambios de precio programados.** Fecha de inicio y fin (hoy el Mapa de calor usa el precio cobrado). **Ya existe** (2026-12-12): el historial de precios de lista en la ficha del producto y la cola de etiquetas por reimprimir en Inventario → Etiquetas (`ProductPriceChange`). **Ya existe** (2026-12-13): programar el precio de lista desde un día (ficha del producto → «Programar cambio de precio», cron diario `/api/inventory/price-schedules/cron`). Falta la fecha de término automática de una oferta.
6. **Fidelización por RUT.** El club con puntos por compra en caja y campañas por correo ya existe; faltan **canje de puntos, cupones y promociones para socios**, que cambian el total, el IVA y el asiento y esperan la decisión del contador.
7. **Recepción contra orden de compra desde Bodega móvil**, con diferencias de cantidad y precio contra la orden (hoy la llegada por celular es una entrada sin orden).
8. **Exportar el maestro de PLU y precios a la balanza** (hoy se carga a mano y debe coincidir con el catálogo; ADR 0016).
9. **Más de 5 bodegas** para cadenas con varias sucursales (cada sucursal suele tener sala y reserva).
10. **Listas de precios en la caja** (precio mayorista para almaceneros con RUT).

### P2 — Mejoras de operación

11. Arqueo por denominación de billetes y monedas, y retiros a bóveda con sobre numerado.
12. Programación de turnos del personal. El reloj control debe ser un sistema certificado por la Dirección del Trabajo: integrarlo, no construirlo.
13. Envases retornables (depósito y devolución de botellas).
14. Lectura de etiquetas de balanza también en la toma de inventario y en Bodega móvil. **Ya existe en la toma de inventario** (2026-12-13, `src/lib/inventory/count-scan.ts`, mismo formato que la caja); falta en Bodega móvil.

---

## 4. Aplicaciones recomendadas

Cada app instalable es independiente (`src/lib/apps/registry.ts`): alcance propio que no se anida con otro, ícono propio y su tarjeta de instalación. Las de personal usan la sesión del panel y sus permisos; ninguna cachea HTML privado ni `/api/*`.

| # | App | Para quién | Qué hace | Reutiliza | Prioridad |
|---|---|---|---|---|---|
| 1 | **Reponedor (góndola)** | Reponedor y jefe de sala | Escanear en la góndola → precio, stock en sala y en bodega, días restantes; marcar quiebre; pedir traslado bodega → sala; reimprimir etiqueta; marcar lotes por vencer | Bodega móvil (`withBodegaAuth`, cola con `clientOpId`, idempotencia), Retail en vivo, Etiquetas, Lotes | **Alta**: el quiebre de góndola es la venta perdida más común |
| 2 | **Verificador de precios (kiosko)** | Clientes en la sala | Pantalla fija con lector: nombre, precio con IVA y «por kilo»; sin datos personales ni stock exacto | Catálogo (solo lectura), un token por kiosko como el portal del proveedor (SHA-256 en la base, límite por IP) | **Alta** y simple |
| 3 | **Picking de pedidos en línea** | Preparador de pedidos | Pedidos de la Tienda en línea por preparar, escanear lo que se saca, avisar faltantes, marcar listo para retiro o despacho | Tienda en línea (`store:fulfill`), reservas de stock | Media |
| 4 | **Club de clientes** | Clientes | Ver sus puntos, cupones y boletas por RUT | Los puntos ya existen (Club de clientes); el canje y los cupones, brecha 6 | Media |
| 5 | **Autoservicio (self-checkout)** | Clientes | Escanear y pagar solos | Requiere brechas 1, 2 y 4, y control anti-fraude | Baja (después) |

Mejoras a apps que ya existen:

- **Aether Control (dueño):** ventas por caja y por hora, cajas abiertas, quiebres de la sala y mermas del día.
- **Bodega móvil:** recepción contra orden de compra (brecha 7) y lectura de etiquetas de balanza (brecha 14).
- **Aether POS:** puente nativo de impresión (ADR 0012). La integración con el terminal de pagos (brecha 2) está fuera del plan por ahora.

---

## 5. Mejoras a módulos existentes (sin módulo nuevo)

- **Reposición predictiva:** sugerir primero el traslado desde la bodega de reserva cuando hay stock allí, y recién después la compra.
- **Retail en vivo:** recordar la bodega de la sala como pestaña por defecto.
- **Toma de inventario:** conteo cíclico sugerido (qué sección contar esta semana según mermas y diferencias anteriores).
- **Etiquetas:** formato grande de góndola y cola de etiquetas pendientes al cambiar un precio (ver brecha 5).
- **Fidelización:** segmentar clientes inactivos por categoría comprada para campañas.

---

## 6. Lo que se hizo en esta entrega

1. **Etiquetas de balanza en la caja** (ADR 0016, `src/lib/pos/scale-label.ts`): EAN-13 de peso o precio variable (prefijos 20–29), largo de PLU configurable, dígito verificador obligatorio, `N*etiqueta` para paquetes iguales, también en el paso del RUT. El precio sigue saliendo del catálogo en el servidor.
2. **PLU de balanza en la ficha del producto** (`Product.scaleCode`, único por empresa) y tarjeta **«Etiquetas de balanza»** en Configuración → Perfil de Empresa, con «Probar una etiqueta».
3. **Importación masiva de productos** con las columnas «Código de barras» y «PLU balanza» (duplicados en el archivo y contra el catálogo se marcan en la vista previa).
4. **Etiqueta de góndola con «por kilo / por litro / por metro»** para lo que se vende a granel.
5. **Manual y asistente:** guía «Supermercados, minimarkets y almacenes» (Referencia del manual y bloque propio en el asistente, filtrada por módulos contratados), temas de balanza en Punto de Venta y Catálogo, problemas frecuentes (etiqueta no reconocida, total distinto de la etiqueta, stock en bodega y no en la caja) y glosario (PLU, etiqueta de balanza, sell-through, días de inventario, merma, quiebre, stock muerto, lift).

La migración `20261125120000_scale_labels` es aditiva e idempotente (dos columnas nullable y un índice único sobre una columna nueva). Se aplica con el build de producción.

### Entrega de diciembre de 2026

1. **Pago con varios medios** en la caja (hasta 5 partes que suman exacto el total del servidor) y en el cobro de deudas; la boleta queda «MIXTO» con un cobro por parte.
2. **Fiado en caja** a clientes con límite de crédito, revisado en el servidor con el cliente bloqueado, y «Cobrar fiado» con varios medios; su efectivo entra al arqueo del turno.
3. **Club de clientes** (`hasLoyaltyClub`, dentro de Fidelización): socios por RUT, puntos en la misma transacción de la venta (y restados al anularla), permiso de ofertas con el texto aceptado, campañas por el Brevo propio con baja en un clic. Sin canje todavía.
4. **Directorio IA** (`hasAiBoard`, dentro de CRM): sesiones en rondas del gerente general y las áreas con datos, con acta y tareas por aprobar.
5. **Caja sin conexión** (ADR 0022, propuesta): ventas guardadas en el equipo, comprobante provisorio, registro automático sin duplicados al volver y revisión de las que el servidor no acepta.

---

## 7. Orden sugerido

1. Probar con el equipo real del primer cliente: etiquetas de balanza («Probar una etiqueta»), cajón e impresora, y un corte de red con el router desconectado (ADR 0022).
2. Decidir con el contador: canje de puntos, promociones y cupones (P1-4, P1-6) y el respaldo de las ventas entregadas sin boleta durante un corte.
3. Reponedor (app 1) y cambios de precio programados (P1-5).
4. Verificador de precios (app 2).
5. Directorio IA como módulo vendible para todas las empresas (precio en el tarifario).
