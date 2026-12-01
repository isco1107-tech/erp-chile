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
- **Reportes (`/dashboard/member-billing/reports?mes=YYYY-MM`, Excel en `GET /api/member-billing/report`, informe por correo en el cron `/api/member-billing/report/cron`, días 1 a 5):** el cálculo es puro en `src/lib/member-billing/report.ts` (`tests/member-billing-report.test.ts`) y pantalla, Excel y correo salen del MISMO `loadBillingReport` y `parsePeriod`. Todo es «al corte» (fin de mes, u hoy si el mes está en curso): lo pagado al corte se reconstruye desde `paidOn` de los pagos y lo anulado desde `cancelledAt`, así el reporte de un mes cerrado no cambia después. Una cifra sin datos se omite (tasa `null` si nada venció). Excel con `safeCell` y cada descarga en la bitácora (`EXPORT`, `BillingReport`). El informe automático va a quienes resuelven `memberbilling:read` (rol base, rol personalizado o acceso multiempresa), se reserva por empresa y mes en `BillingSettings.lastMonthlyReport` (se libera si no llegó a nadie) y se apaga con `monthlyReportEnabled`.
- **Grupos (`BillingGroup`, `BillingPerson.groupId`, `onDelete: SetNull`):** una persona está en un grupo o en ninguno; borrar un grupo no borra a nadie. Todo `groupId` que llega del navegador se comprueba contra la empresa (`assertGroup`) antes de guardarlo. El reporte filtra por `?grupo=<id>|NONE` (`parseGroupParam`, mismo filtro en pantalla y Excel; un id ajeno se ignora) y trae `byGroup`, vacío si nadie tiene grupo.
- **Importar (`/dashboard/member-billing/import`, `POST /api/member-billing/import`, plantilla en `GET …/import/template`):** plan puro en `src/lib/member-billing/import.ts` (`tests/member-billing-import.test.ts`), lectura con el `readSpreadsheet` del módulo de importación. El archivo se sube dos veces (vista previa y confirmación) y la confirmación vuelve a validar desde el archivo. Una persona ya anotada (mismo RUT, mismo correo o, sin ninguno, mismo nombre) se OMITE: importar dos veces no duplica. Todo entra en UNA transacción con ids generados antes; las mensualidades se materializan después con `generateSubscriptionCharges`. La deuda anterior es un cobro «Saldo anterior» que vence el día de la importación.
- **Cuenta demo:** `scripts/seed-member-billing-demo.ts` (con `--conditions=react-server`), simula por defecto y escribe con `--commit`; deja los recordatorios apagados porque sus personas tienen correos @example.com.
