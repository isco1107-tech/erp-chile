# ADR 0019 · Suscripción y pagos con Webpay Oneclick (lado Aether)

**Estado:** Aceptado (2026-12-03) · **Fecha:** 2026-12-03
**Relacionado:** ADR 0010 de Agenda Salud (productos y licencias: «un solo cobro para las licencias»), ADR 0018 (ciclo de vida de empresas), `docs/adr/0014` (órdenes de la Supersuite).

## Contexto

Aether, Hermes y Epion cobran sus licencias a la misma entidad. El plan «Webpay Oneclick para Aether» (2026-12-03) decide **un solo servicio central de cobros**, en su propio repo y proyecto de Vercel, que es el único que habla con Transbank (Oneclick Mall: un código mall y una tienda por producto) y el único que guarda sus llaves. Los productos solo le piden un link para inscribir la tarjeta, le consultan el estado y reciben avisos.

Este ADR cubre **solo el lado de Aether**. El servicio central de cobros, y el lado de Hermes y Epion, son trabajo aparte.

## Decisión

1. **Aether no integra Transbank.** No hay llaves de Transbank, ni tarjetas, ni `tbk_user` en este repo ni en su base. `src/lib/billing/` es un cliente HTTP del servicio de cobros (`BILLING_API_URL`, `BILLING_API_KEY`); sin esas variables la pantalla dice que el cobro automático aún no está disponible.
2. **Aether no guarda el estado del cobro.** La pantalla «Suscripción y pagos» (`/dashboard/settings/billing`, permiso `settings:company`: Dueño y Administrador) lo consulta al servicio cada vez que se abre (`loadBillingOverview`). Si el servicio cae, la pantalla lo dice y la empresa sigue trabajando. **No hay migración ni cambio de esquema.**
3. **El monto sale siempre del tarifario, en el servidor** (`quoteSubscription` → `tenantListPrice` + IVA). Del navegador no llega ningún monto ni plan. Un plan a medida (sin precio de lista) no se puede suscribir solo: no se inventa un precio.
4. **La licencia sigue siendo el estado de la empresa, y solo cambia por orden firmada** (regla «sin superusuarios en Aether»). No se agregan `license_status` ni `license_valid_until`. El servicio de cobros avisa por `POST /api/billing/webhook`, que aplica con los **mismos manejadores** de la Supersuite:
   - `suscripcion.activar` (nueva): cobro pagado o recuperado. Una empresa `TRIAL` pasa a `ACTIVE` y pierde `trialEndsAt` (con `cuenta.reactivar` seguía en prueba y el cron de ciclo de vida la suspendía al vencer aunque ya hubiera pagado); una `SUSPENDED` o `PENDING_DELETION` vuelve a `ACTIVE` como con `cuenta.reactivar`; una `CANCELLED` no se toca.
   - `cuenta.suspender`: pasó el día 7 de reintentos sin pago.
5. **Secreto propio y ruta restringida.** El servicio de cobros guarda llaves de Transbank y es otro proyecto; si firmara con `SUPERSUITE_WEBHOOK_SECRET` podría mandar cualquier orden, incluidas `empresa.reiniciar.*` y `empresa.eliminar.*`. Por eso `/api/billing/webhook` usa `BILLING_WEBHOOK_SECRET` y **solo** acepta esas dos órdenes (`tests/billing-webhook.test.ts` lo exige).
6. **El link de inscripción solo vale si es del servicio de cobros** (https y mismo origen que `BILLING_API_URL`, `isTrustedInscriptionUrl`): una respuesta adulterada no puede mandar a un administrador a otro sitio a escribir su tarjeta. El cliente nunca sigue redirecciones (la llave no viaja a otro host).
7. **Constancia de términos:** suscribirse exige aceptar los términos (`BILLING_TERMS_VERSION`) y queda en Auditoría (`Subscription` · `CREATE`: versión, fecha, usuario, IP). El servicio recibe versión y fecha.

## Contrato que debe cumplir el servicio de cobros

Autenticación hacia el servicio: `Authorization: Bearer <BILLING_API_KEY>`. Todas las respuestas son JSON validado con Zod (`src/lib/billing/contract.ts`); lo que no calce se descarta.

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /v1/subscriptions/{companyId}` | — | Suscripción (abajo) o `404` si no tiene |
| `POST /v1/checkout` | `account_id, rut, business_name, billing_email, plan_code, amount_clp (IVA incl.), return_url, terms_version, terms_accepted_at` | `{ status, inscription_url? }` |
| `POST /v1/customers/{customer_id}/card` | `{ return_url }` | `{ status, inscription_url? }` |
| `POST /v1/subscriptions/{id}/cancel` | `{}` | Suscripción, con `cancel_at_period_end: true` |
| `GET /v1/subscriptions/{id}/charges` | — | `{ charges: [{ id, period_start, amount_clp, status, created_at }] }` |

Suscripción: `{ id, customer_id, status: pending_card | active | past_due | suspended | canceled, plan_code, amount_clp, cancel_at_period_end, current_period_end, next_charge_date, failed_attempts, card: { type, last4 } | null }`. Estados de cobro: `processing | authorized | rejected | unknown | refunded`.

`account_id` es el id de la empresa en Aether. `inscription_url` debe ser una página **del mismo origen** que la API. Al volver de Transbank el servicio redirige a `return_url` con `?card=ok` o `?card=failed` (solo un aviso en pantalla: el estado real sale siempre de `GET /v1/subscriptions/…`).

**Avisos a Aether:** `POST /api/billing/webhook`, cabecera `X-Billing-Signature: t=<unix>,v1=<HMAC-SHA256(secreto, "<t>.<cuerpo>")>` (tolerancia 5 minutos), cuerpo `{ "id": <número>, "proyecto": "aether", "tipo": "suscripcion.activar" | "cuenta.suspender", "clienteId": "<companyId>", "datos": { "motivo"?: string }, "creadaEn": ISO, "intento": n }`. Responde `200 { ok, mensaje }`; ambas órdenes son idempotentes, así que se puede reintentar con espera creciente. Los correos al cliente («no pudimos cobrar») los envía el servicio.

## Cambios respecto del plan (PDF)

- Se **quitan** `license_status`/`license_valid_until` y el middleware de «solo lectura»: en Aether una empresa suspendida pierde el acceso (ADR 0018), no queda en solo lectura. Ver pendiente 1.
- **No se construye el cambio de plan** (`POST …/change-plan`): el tarifario dice que pedir módulos o plan no activa ni cobra nada, lo hace la Supersuite. Hoy la suscripción cobra el plan que la empresa ya tiene.
- La firma del aviso se llama `X-Billing-Signature` (como en el plan) pero usa el formato `t=…,v1=…` de la Supersuite, con la misma verificación.

## Pendientes y riesgos (no resueltos aquí)

1. **Una empresa suspendida no puede entrar a actualizar su tarjeta.** Es el caso que más importa recuperar y la pantalla no existe para ella. Hace falta que el servicio envíe en su correo de «no pudimos cobrar» un link a una página propia del servicio para cambiar la tarjeta, o una excepción en `/suspended`. Decidir antes de salir a producción.
2. **Términos publicados.** `/aether/terminos` no menciona cobro recurrente, monto, cancelación ni reembolsos (requisito 2.5 del plan para validar con Transbank). El texto debe revisarlo un abogado; aquí solo se enlaza.
3. **Boleta o factura por cada cobro.** Aether emite DTE con timbre pero **aún no los envía al SII** (CLAUDE.md §3), y el servicio de cobros no emite documentos. Quién emite la boleta de cada cobro y cómo se enlaza sigue abierto.
4. **Audit de la orden.** `suscripcion.activar` y `cuenta.suspender` dejan `userEmail: 'supersuite'` en la bitácora aunque vengan de este webhook; el `motivo` y el id de la orden los distinguen.
5. **El servicio central de cobros** (repo, Postgres, cron diario, reintentos día 0/2/4/7, Transbank, emails) y el lado de Hermes y Epion no están construidos.
6. **Las órdenes de reembolso y notas de crédito** no tienen pantalla en Aether.

## Variables de entorno

`BILLING_API_URL`, `BILLING_API_KEY`, `BILLING_WEBHOOK_SECRET`, `BILLING_COMPANY_IDS` (ver `.env.example`). Ninguna es de Transbank.

`BILLING_COMPANY_IDS` limita quién puede suscribirse (ids separados por coma, `*` = todas, vacío = ninguna). Con el servicio en Transbank de integración, una tarjeta de prueba pública activaría la cuenta sin pagar: solo se lista la empresa de prueba y se pone `*` recién con las llaves de producción. Cancelar no depende de la lista.
