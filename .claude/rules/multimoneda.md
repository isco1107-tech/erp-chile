---
paths:
  - "src/lib/currency/**"
  - "src/modules/currency/**"
  - "src/components/currency/**"
  - "src/components/treasury/CurrencyClient.tsx"
  - "src/app/**/dashboard/treasury/currency/**"
  - "src/app/api/currency/**"
  - "tests/currency-*"
---

# Multimoneda

- **Moneda funcional = CLP, siempre.** Lo guardado, la contabilidad, el F29 y los DTE están en pesos chilenos enteros (el SII lo exige). Las otras monedas son una VISTA (moneda de visualización) o, en la etapa siguiente, un atributo congelado del documento/pago (monto extranjero + tipo de cambio + equivalente en CLP). Nunca la base del libro.
- **Dentro de Tesorería con interruptor propio** `hasMultiCurrency` (Supersuite `multimoneda`, sin precio todavía, `requires: 'hasTreasury'`): `moduleEnabled` en menú y `assertModuleEnabled` en cada acción.
- **Lógica pura** en `src/lib/currency/`: `codes.ts` (todo sale de `Intl`: códigos ISO, nombre en español, decimales y símbolo; nada escrito a mano), `convert.ts` (tabla «pesos por unidad»; convertir pasa por el peso; sin tipo de cambio devuelve `null`, JAMÁS un valor inventado) y `display.ts`.
- **Tipos de cambio:** `ExchangeRateSnapshot` es referencia GLOBAL (sin `companyId`; una fila por moneda, pivote «unidades por dólar», se refresca con el cron `/api/currency/rates/cron` desde open.er-api.com, URL fija) y `CompanyExchangeRate` es la tasa fijada a mano por una empresa, que pisa a la automática. Si el proveedor falla se conservan las últimas y la pantalla muestra su fecha.
- **Moneda de visualización:** cookie `display-currency` (preferencia de la persona). En páginas del servidor se usa `getDisplayMoney`; en componentes de cliente `useMoney().formatCurrency` dentro de `DisplayCurrencyScope` (hoy solo el layout de Tesorería). Los formularios de pago, las nóminas y la conciliación bancaria se quedan en CLP a propósito (deben cuadrar con el banco).
- **Pendiente (etapas siguientes):** vista en Reportes y Contabilidad, y emitir documentos/pagos/cuentas bancarias en moneda extranjera (monto en moneda + tipo de cambio congelado + equivalente CLP, diferencia de cambio en los asientos, DTE de exportación).
- Pruebas: `tests/currency-core.test.ts`.
