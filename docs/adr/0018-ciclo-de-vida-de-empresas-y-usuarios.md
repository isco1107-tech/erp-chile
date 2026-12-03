# 0018 — Ciclo de vida de empresas y usuarios

Fecha: 2026-12-03 · Estado: aceptada

## Contexto

Una auditoría del ciclo de vida de las empresas (alta, prueba, suspensión, eliminación), de las cuentas de
usuario (invitaciones, Dueños, cambio de empresa) y de los acoplamientos a Chile encontró:

- `empresa.crear` no era idempotente para una empresa sin identificador tributario: una orden reentregada la
  creaba dos veces. El plan de cuentas se sembraba FUERA de la transacción del alta.
- No había fecha de fin de prueba: `TRIAL` operaba para siempre.
- Una empresa con su eliminación pedida seguía `SUSPENDED`, sin rastro en la fila; `cuenta.reactivar` sobre ella
  respondía «Ya estaba activa» sin hacer nada.
- El último Dueño se protegía con un conteo fuera de transacción: dos Dueños que se degradaban a la vez dejaban la
  empresa sin ninguno. No había forma de traspasar la propiedad.
- El token de la invitación se guardaba en claro: quien leyera la base podía crear una cuenta dentro de la empresa.
- El correo de la cuenta era sensible a mayúsculas (`Ana@x.cl` y `ana@x.cl` eran dos cuentas).
- Si se perdía el acceso a la empresa activa (membresía revocada), la sesión caía en silencio a la empresa principal.
- La bitácora (`AuditLog`) se podía editar o borrar con SQL.
- Un contacto exigía RUT chileno: una empresa no podía registrar un cliente o proveedor extranjero.

## Decisión

- **Estados** (`TenantStatus`, `src/lib/company-lifecycle.ts`): `TRIAL` (con `Company.trialEndsAt`) | `ACTIVE` →
  `SUSPENDED` → `PENDING_DELETION` (con `deletionScheduledAt`) → borrada. Solo `ACTIVE` y `TRIAL` operan.
  `empresa.eliminar.solicitar` pasa una `SUSPENDED` a `PENDING_DELETION` (una `CANCELLED` se queda, solo se agenda);
  cancelar, agotar los intentos o vencer la solicitud la devuelve a `SUSPENDED`; `cuenta.reactivar` la devuelve a
  `ACTIVE` y cancela la solicitud.
- **Alta idempotente**: `createTenant` recibe una `provisioningKey` (`supersuite:<id de orden>`, única en
  `Company`); una reentrega devuelve la empresa ya creada. El plan de cuentas se siembra dentro de la misma
  transacción. `empresa.crear` acepta `pruebaHasta` (solo con `estado: TRIAL`, fecha futura) y `tipoEntidad`
  (forma jurídica, `src/lib/legal-entity.ts`; descriptiva, sin efecto tributario).
- **Orden `prueba.extender`** (`dias` 1–365 o `hasta`): fija el fin de la prueba; una prueba vencida (suspendida por
  el cron, conserva `trialEndsAt`) vuelve a `TRIAL`. Nunca pasa una empresa `ACTIVE` a prueba.
- **Cron diario** `/api/platform/lifecycle/cron` (`company-lifecycle.service.ts`): suspende pruebas vencidas (con
  bitácora), cancela solicitudes de eliminación vencidas y suelta las empresas `PENDING_DELETION` sin solicitud viva;
  borra sesiones cerradas o vencidas hace 90 días, enlaces de recuperación de 30 días e invitaciones vencidas de 90, y
  vacía el token de toda invitación vencida. Cada paso es condicional e idempotente; uno que falla no frena a los demás.
- **Dueños**: cambiar rol, suspender y eliminar bloquean la fila de la empresa (`lockCompanyRow`) y cuentan los
  Dueños activos dentro de la transacción (`countOtherActiveOwners`, membresías incluidas si hay multiempresa).
  **Transferir la propiedad** (Equipo → «Transferir propiedad», solo Dueño de su empresa principal y con su
  contraseña) deja al otro como Dueño y a quien transfiere como Administrador en una transacción.
- **Invitaciones**: se busca por `tokenHash` (SHA-256); `tokenEncrypted` (AES-256-GCM, llave
  `INVITATION_ENCRYPTION_KEY` o la de respaldo) solo sirve para «Copiar enlace». La columna `token` queda heredada y
  se vacía al aceptar o vencer.
- **Correos de cuenta** normalizados (`src/lib/auth/account-email.ts`): se guardan en minúsculas, y el inicio de
  sesión busca primero exacto y luego sin mayúsculas solo si hay una única coincidencia. El índice único
  `User_email_lower_key` se crea solo si no hay duplicados (`scripts/report-duplicate-emails.ts` los lista).
- **Empresa activa perdida**: `getAuthContext` responde 401 con un mensaje claro en vez de cambiar de empresa en silencio.
- **Bitácora de solo agregar**: trigger `trg_audit_log_append_only`. Solo se permite que `userId` pase a `NULL` (la
  llave foránea al borrar una cuenta) y borrar con `SELECT set_config('aether.audit_purge','on',true)` en la misma
  transacción (lo usan las pruebas; la eliminación de empresas ya desactiva los triggers de las tablas que vacía).
- **Contactos de cualquier país** (`src/modules/contacts/tax-id.ts`): Chile exige RUT como siempre (se guarda igual,
  `countryCode` en `null`); otro país tiene identificador opcional validado con `identity/documents` y `rutClean =
  <PAÍS>-<TIPO>-<número>` (o `null`). Un DTE con folio del SII a un contacto sin RUT chileno va como consumidor final
  en una boleta y **se rechaza** en factura, guía o nota (`dteReceiverOf`), dentro de la transacción de la emisión.

- **`AcademyPaymentAttempt` con `companyId`** (migración `20261203210000_academy_payment_attempt_company`,
  rellenada desde la alumna): sin esa columna la tabla no entraba al respaldo ni al plan de borrado, y borrar
  alumnas la arrastraba por cascada, así que `empresa.reiniciar` y `empresa.eliminar` fallaban en toda empresa.
  El respaldo guarda los campos `Bytes` (comprobantes) en base64.

## Consecuencias

- La migración `20261203200000_tenant_lifecycle_core` es aditiva e idempotente; `Invitation.token` y
  `Contact.rutClean` pasan a admitir `NULL` (relajar, nunca endurecer).
- El código que lea `Contact.rutClean` debe tolerar `null` (un `NOT startsWith` de Prisma excluye los `NULL`: usar
  `OR: [{ rutClean: null }, …]`).
- Quedan para otra etapa: unificar `User.companyId/role` y `CompanyMembership` en un solo modelo de membresías,
  invitar a una persona que ya tiene cuenta en otra empresa, el formato de montos y la zona horaria por empresa en
  todas las pantallas, y la tasa de impuesto por producto.
