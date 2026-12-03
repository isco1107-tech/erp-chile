# 0019 — Borrado de datos por categorías: lo pide la empresa, lo aprueba la Supersuite

Fecha: 2026-12-03 · Estado: aceptada

## Contexto

`empresa.reiniciar.*` (ADR 0014) borra TODOS los datos de una empresa y la deja con usuarios, roles, módulos y
configuración. Faltaba el caso intermedio y más frecuente: una empresa quiere borrar solo una parte (los datos
financieros, los comprobantes, la gente, la mensajería…) y conservar el resto. Debe poder pedirlo un Dueño o
Administrador desde Aether, pero **borrar solo se puede desde la Supersuite** (Aether no tiene superusuarios, regla de
`CLAUDE.md`): la persona pide, la Supersuite revisa y aplica.

## Decisión

- **Categorías** (`src/lib/company-erasure/categories.ts`): comprobantes, financiero, pos, contactos, crm, trabajadores,
  catalogo, inventario, eventos, sitios, academia, socios, mensajes y actividad. Cada tabla con `companyId` está en
  exactamente UNA categoría o en `PROTECTED_TABLES` (empresa, usuarios, roles, módulos, configuración, plan de cuentas,
  bodegas, cuentas bancarias, sesiones, invitaciones y las constancias de la plataforma): la prueba
  `tests/company-erasure-categories.test.ts` falla si un modelo nuevo no queda clasificado.
- **Dependencias**: se borra por la clausura de llaves foráneas de TABLA (`RESTRICT`/`NO ACTION`/`CASCADE` arrastran a
  quien depende; `SET NULL` no). Borrar «Clientes y proveedores» arrastra los comprobantes que cuelgan de ellos: la
  pantalla de la empresa y la ficha de la Supersuite lo muestran como «También se borra» (`alcance: dependencia`)
  ANTES de pedir y de aprobar. Nunca se borra algo que no se mostró.
- **Solicitud** (`DataErasureRequest`, sobrevive al reinicio de la empresa; `KEPT_TENANT_TABLES`): estados
  `REQUESTED` → `RUNNING` → `DONE`, o `REJECTED` / `CANCELLED`. Una abierta por empresa (la nueva reemplaza a la
  anterior). La empresa la pide con permiso `company:request_erasure` (Dueño y Administrador) y su contraseña
  (Configuración → Borrar datos); puede retirarla mientras nadie la decida. Pedirla NO borra nada.
- **Aviso a la Supersuite**: alerta `solicitud-borrado` (una abierta por empresa) con solo ids, categorías y número de
  filas. Quién la pidió y su motivo (datos personales) solo salen por la orden `datos.borrar.revisar`, nunca en la alerta.
- **Órdenes firmadas** (`src/lib/supersuite/ordenes.ts`): `datos.borrar.revisar` (no escribe; devuelve solicitante,
  motivo, categorías con las filas de HOY y advertencias de datos reales), `datos.borrar.aprobar` y
  `datos.borrar.rechazar` (con motivo, que la empresa lee).
- **Aprobar** exige: la razón social escrita (5 intentos fallidos cancelan la solicitud); el alcance que vio quien
  aprobó igual al de la solicitud y al que se calcula hoy (si cambió, se niega y se pide de nuevo); `aceptoDatosReales`
  si hay CAF, documentos enviados al SII o cobros reales dentro de lo que se borra. Luego: respaldo completo al
  almacenamiento PRIVADO y lectura de vuelta (sin él no se borra nada), UNA transacción (borrado de solo esas tablas con
  `runReset`, huella `company.data_erased` en `PlatformAuditLog` y marca `DONE`) y, ya confirmado, los archivos subidos
  que ninguna fila conservada sigue usando. Una orden reentregada responde «ya estaba aplicada». Si falla antes de
  confirmar, no se borró nada y la solicitud vuelve a `REQUESTED` con `lastError`.
- La Supersuite resuelve el alta de la ficha desde la alerta: abre la solicitud (`revisar`), muestra categorías y
  advertencias, pide escribir la razón social y manda `aprobar` con el id de la solicitud (que cierra la alerta sola).

## Consecuencias

- Una capacidad de plataforma más, sin pantalla de administración en Aether: solo la pantalla de la propia empresa,
  que crea o retira la solicitud.
- Un modelo nuevo con `companyId` debe ir a una categoría (o a `PROTECTED_TABLES`); si no, la prueba de cobertura falla.
- Un cambio de esquema que agregue llaves foráneas entre categorías cambia lo que se arrastra: la aprobación lo detecta
  (alcance distinto al pedido) y obliga a pedirla de nuevo.
- La migración `20261203220000_data_erasure_request` es aditiva e idempotente.
