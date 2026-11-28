---
paths:
  - "src/modules/payment-plans/**"
  - "src/lib/payments/**"
  - "src/components/payment-plans/**"
  - "src/app/pagar/**"
  - "src/app/api/payment-plans/**"
  - "src/app/api/public/installments/**"
  - "tests/installment*"
---

# Pago en línea de cuotas

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §1. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Pago en línea de cuotas** (`payment-plans/services/online-payment.service.ts` + `src/lib/payments/`): portal público `/pagar/[token]` (token por empresa en `CompanySettings.installmentPortalToken`) donde se ingresa el RUT de la candidata y se pagan cuotas por **Khipu** (transferencia). La API key de Khipu es por empresa, cifrada en `khipuApiCredential` y editable solo con `settings:company`. Regla: una orden (`InstallmentPaymentOrder`) SOLO pasa a `PAID` en `syncOrderWithProvider`, que consulta el cobro a Khipu y exige monto/moneda/`transaction_id` exactos; ni la notificación ni el retorno del navegador se creen. Al pagarse: se aplica a las cuotas, se numera el comprobante (`InternalDocumentSequence` `INSTALLMENT_RECEIPT`, PDF no tributario) y se envía por correo.
