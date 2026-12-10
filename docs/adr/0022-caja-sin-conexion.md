# 0022 · Caja sin conexión (ventas guardadas en el equipo y registradas al volver)

Fecha: 2026-12-09. Estado: **propuesta, para aprobación del dueño del producto**. Complementa el 0011 (POS multicaja), el 0012 (operación del cajero) y cambia lo que decía el 0011 sobre «la caja requiere conexión para cada venta».

## Contexto

Hasta ahora cada venta de mostrador se confirmaba en el servidor (`createPosSale`) antes de entregar el vuelto. En un supermercado un corte de internet de diez minutos dejaba todas las cajas paradas con la fila esperando, o empujaba al cajero a cobrar «a mano» y anotar en un papel que después nadie cuadra. El cliente pidió que la caja siga vendiendo sin internet.

Lo que NO cambia: el servidor sigue siendo el único que decide precio, impuesto, stock, folio y asiento. Aether no envía boletas al SII (ver CLAUDE.md §3), así que no hay un «envío en contingencia» que resolver aquí; lo que sí hay es una venta que pasó por la caja antes de existir en el ERP.

## Decisiones

1. **Sin folios ni CAF en el equipo.** La caja nunca numera ni timbra: no hay rango de folios reservado por caja ni llave del CAF fuera del servidor. Una venta sin conexión recibe su boleta (folio, timbre si hay CAF, asiento, stock, puntos del club) **al registrarse**, con la misma `createPosSale` de siempre. Al cliente se le entrega un **comprobante provisorio** (`ticketHeading` con `provisional`: «COMPROBANTE PROVISORIO · Venta sin conexión: no es boleta»), en pantalla, en la impresora del sistema y en ESC/POS.
2. **La cola vive en el equipo** (`localStorage`, clave `aether-pos-offline:v1`, `src/lib/pos/offline-sales-store.ts`), una sola lista para todas las cajas y turnos del equipo, con la misma técnica que las ventas en espera. Lógica pura en `src/lib/pos/offline-sales.ts`. Tope de 200 ventas. Si el navegador no deja guardar (ventana privada), no se vende sin conexión: perder la pestaña perdería el registro de un cobro.
3. **La clave idempotente es la de la venta.** Cada venta guardada lleva como `id` la misma `idempotencyKey` con que se cobró y se registra con ella. Subirla dos veces (dos pestañas, una respuesta perdida, el cobro dudoso que sí había llegado) devuelve la boleta ya emitida; nunca otra. El reintento con la misma clave se reconoce ANTES de cualquier otra regla (por eso una venta ya registrada se reconoce aunque haya pasado el plazo).
4. **El servidor revisa lo que la caja no pudo**: el bloque `offline` (`capturedAt`, `expectedTotal`) exige la clave; la hora declarada se acota (no más de 5 minutos en el futuro ni más de 7 días atrás, `offlineCaptureProblem`); **si el total de hoy no es el que se cobró, se rechaza** (la boleta no puede decir otro monto que el que entró al cajón; una parte con tarjeta ya pasó por el terminal) y el resto de las reglas de siempre (stock, turno abierto, producto activo) se aplican igual. La boleta guarda la nota «Cobrada sin conexión el dd-mm-aaaa hh:mm y registrada al volver la conexión» y la bitácora `cobradaSinConexion`.
5. **El fiado nunca se cobra sin conexión** (su límite se revisa con el contacto bloqueado en el servidor): la caja no lo ofrece y el servidor lo rechaza igual. Tampoco el cobro de deudas ni la inscripción al club, que necesitan leer saldos del ERP. El canje de puntos no existe todavía.
6. **Cuándo se vende sin conexión**: cuando el navegador dice que no hay red, o cuando el servidor no respondió al catálogo o a un cobro (`unreachable`); en ese modo se prueba el catálogo cada 20 s. Un cobro sin respuesta sigue el camino de siempre («Confirmar el mismo cobro») y suma «Guardar como venta sin conexión», con la misma clave.
7. **Se registran solas al volver**, en orden de cobro, una a la vez. Sin respuesta, se detiene y espera. Un rechazo del servidor deja la venta **«por revisar»** con su motivo; nunca se borra sola (el dinero ya entró). Una persona decide: «Reintentar» (p. ej. tras ajustar el stock), «Registrar en este turno» (una venta de otro turno del equipo; su efectivo pasa a ese arqueo) o «Descartar», que pide confirmación, necesita conexión y queda en la bitácora del turno (`VENTA_SIN_CONEXION_DESCARTADA`, con clave, total, medio, hora y motivo).
8. **No se cierra un turno con ventas sin registrar** en ese equipo: su efectivo está en el cajón pero no en el esperado. «Caja y arqueo» lo avisa y bloquea «Cerrar caja».
9. **Stock**: el equipo descuenta lo vendido del catálogo que tiene a la vista para avisar «sobre stock», pero el saldo real se mueve al registrarse. Si otra caja vendió la última unidad mientras tanto y la empresa no permite stock negativo, la venta queda por revisar: hay que ajustar el inventario y reintentar.

## Lo que esto NO resuelve (y hay que decirlo)

- **No recargar la pantalla sin conexión.** El service worker no guarda HTML privado (ADR de apps instalables): recargar sin red deja la caja sin pantalla. Las ventas guardadas NO se pierden (siguen en el equipo y se registran al volver), pero no se puede seguir vendiendo hasta que vuelva la conexión. La pantalla lo avisa y pide confirmación al recargar.
- **Precios del momento**: se cobra con el catálogo que la caja cargó. Un cambio de precio durante el corte deja esas ventas por revisar.
- **Turno cerrado desde otro equipo** durante el corte: las ventas quedan por revisar en ESTE equipo y se registran en el turno siguiente con «Registrar en este turno» (el arqueo del turno cerrado tendrá un sobrante, el del nuevo un faltante, por el mismo monto).
- **Otra persona en el mismo equipo** ve y puede registrar las ventas sin conexión de un turno anterior: quedan a su nombre como vendedor, con la hora real del cobro en la nota y en la bitácora.
- **Tributario (para confirmar con el contador)**: el comprobante provisorio no es boleta. La boleta se emite al registrarse, con la fecha de ese momento y la hora real del cobro en la nota. Cómo tratar ante el SII una venta entregada sin boleta durante un corte (boletas de respaldo en papel, plazo) es una decisión del contador; mientras tanto el sistema no promete nada al respecto.
- **No hay sincronización en segundo plano** con la app cerrada (Background Sync): se registran cuando la pantalla de la caja está abierta.
- Nada de esto se probó con cortes reales de red en un local ni en la app de escritorio (Tauri, que carga el mismo POS web): las pruebas son puras, de acciones y de base de datos (`tests/pos-offline-sales.test.ts`, `tests/pos-cashier-actions.test.ts`, `tests/pos-db.test.ts`). Probar con el router desconectado antes de ofrecerlo.

## Alternativas descartadas

- **Rango de folios por caja y timbre en el equipo**: exige sacar la llave del CAF del servidor y conciliar huecos de folio; para un ERP que hoy no envía boletas al SII es riesgo sin beneficio.
- **Base local completa (SQLite en Tauri) con sincronización de stock**: es otro producto. Esta propuesta cubre el corte de minutos u horas, no operar días desconectado.
