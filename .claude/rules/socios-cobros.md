---
paths:
  - "src/modules/member-billing/**"
  - "src/lib/member-billing/**"
  - "src/components/member-billing/**"
  - "src/app/(dashboard)/dashboard/member-billing/**"
  - "src/app/api/member-billing/**"
  - "tests/member-billing*"
---

# Socios y Cobros (`hasMemberBilling`)

Personas anotadas por la empresa (socios, alumnos, arrendatarios…) con mensualidades, cuotas y cobros únicos, pagos registrados, recordatorios por correo y estado de cuenta. Permisos `memberbilling:read|write`. Sin precio todavía (`UNPRICED_FEATURES`), Supersuite `socios_cobros`.

- **Es control de cobranza, no contabilidad:** no emite DTE, no genera asientos, no mueve caja ni toca `Contact`/`PaymentPlan` (que siguen siendo «Cuotas & Mensualidades»). Las personas son `BillingPerson`, a propósito separadas de `Contact`. No hay pago en línea.
- **Fechas = día calendario.** El vencimiento se guarda como medianoche UTC del día (`isoToDueDate`) y «hoy» se decide en Santiago (`todayIso`); toda la lógica está en `src/lib/member-billing/calc.ts` (pura, con `tests/member-billing-calc.test.ts`). Nunca `new Date()` local para comparar vencimientos.
- **Mensualidad sin fin:** `BillingSubscription` no guarda cobros por adelantado; el cron (y al crearla) materializa los de hasta hoy + 35 días con `createMany({ skipDuplicates })` sobre `@@unique([subscriptionId, dueDate])`. Pausar o dar de baja a la persona frena la generación; lo ya generado no se toca.
- **Pago:** `registerPayment` toma `SELECT … FOR UPDATE` sobre el cobro, nunca deja pagar más de lo que falta ni sobre un cobro anulado/pagado. Un cobro con pagos no se anula (se conserva el historial).
- **Recordatorios (`reminders-cron.service.ts`, cron diario `/api/member-billing/reminders/cron`):** la etapa (`BEFORE`, `DUE`, `OVERDUE:n`) la decide `reminderStageFor`; antes de enviar se reserva `(cobro, etapa)` en `BillingReminder` (índice único) y, si el correo falla, la reserva se libera para reintentar. Un correo por persona y corrida. Sin correo anotado, persona de baja o `remindersEnabled: false` → no se le escribe.
- Toda consulta lleva `companyId`; toda acción llama `requireAuthWithPermission` y luego `assertModuleEnabled(session, 'hasMemberBilling')`.
