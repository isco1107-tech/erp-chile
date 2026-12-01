---
paths:
  - "src/lib/currency/**"
  - "src/lib/country.ts"
  - "src/modules/currency/**"
  - "src/components/currency/**"
  - "src/components/settings/CountryCurrencyForm.tsx"
  - "src/components/treasury/CurrencyClient.tsx"
  - "src/app/**/dashboard/treasury/currency/**"
  - "src/app/api/currency/**"
  - "tests/currency-*"
  - "tests/country-rules.test.ts"
  - "tests/tax-rate-config.test.ts"
---

# Multimoneda, país e impuesto por empresa

- **Cada empresa tiene país y moneda base** (`CompanySettings.countryCode`, `baseCurrency`, `taxName`, `taxRateBps`; por defecto `CL` / `CLP` / `IVA` / 1900, así que lo existente no cambia). Llegan en `AuthContext` (`countryCode`, `isChile`, `baseCurrency`, `taxName`, `taxRateBps`).
- **Todo monto guardado está en la UNIDAD MENOR de la moneda base** (pesos enteros en CLP; centavos en USD/EUR). `src/lib/currency/minor.ts` (`toMinor`/`fromMinor`) es el único puente con el número «de verdad». Por eso la moneda base solo se cambia en una empresa SIN datos (`companyHasMoneyData`): cambiarla con movimientos reinterpretaría cada cifra.
- **Solo Chile tiene lo tributario chileno**: SII, DTE/CAF, F29, RCV, honorarios y remuneraciones. Fuera de Chile `withCountryRules` apaga `hasFeeDocuments` y `hasPayroll` en el contexto (sin tocar su interruptor), el menú oculta F29/RCV (`isChile`), las páginas F29/RCV/folios redirigen y las acciones de `src/modules/dte/actions/*` llaman `assertChile`. Fuera de Chile se trabaja con la moneda y el impuesto que la empresa configura (tasa de la empresa, NUNCA escrita en código: `getCompanyTaxRateBps`, `computeDocument(lines, taxRateBps)`, `calculateGrossPrice(neto, exento, taxRateBps)`).
- **Interruptor propio** `hasMultiCurrency` (dentro de Tesorería, Supersuite `multimoneda`, sin precio todavía): habilita el conversor, los tipos de cambio, la moneda de visualización y la tarjeta «País y moneda base» (Configuración → Perfil de Empresa). Comprobar con `moduleEnabled`/`assertModuleEnabled`.
- **Lógica pura** en `src/lib/currency/`: `codes.ts` (todo sale de `Intl`: códigos, nombres, decimales, símbolo), `convert.ts` (tabla «unidades de la moneda base por unidad»; convertir pasa por la base; sin tipo de cambio devuelve `null`, JAMÁS un valor inventado), `display.ts` (`buildDisplayMoney`: `formatCurrency` = moneda de visualización, `formatBase` = siempre la base).
- **Tipos de cambio:** `ExchangeRateSnapshot` es referencia GLOBAL (sin `companyId`; pivote «unidades por dólar», cron `/api/currency/rates/cron` desde open.er-api.com, URL fija) y `CompanyExchangeRate` la tasa fijada a mano por la empresa (en su moneda base). Si el proveedor falla se conservan las últimas.
- **Mostrar montos:** el layout del dashboard monta `DisplayCurrencyScope` (contexto `useMoney()`). En pantallas de cliente: `const { formatBase: formatCurrency } = useMoney();`; en páginas del servidor `getBaseMoney()` (moneda base) o `getDisplayMoney()` (con la moneda de visualización elegida, solo Tesorería hoy). Un formulario, un saldo que se paga o algo que debe cuadrar con el libro usa SIEMPRE la moneda base. `CurrencyInput` ya escribe en la unidad menor de la base (los dígitos tecleados son centavos).
- **Fuera del alcance de la primera entrega (pendiente):** emitir documentos, pagos y cuentas bancarias en una moneda distinta de la base (monto en moneda + tipo de cambio congelado + equivalente en la base + diferencia de cambio); vista convertida en Reportes y Contabilidad; y adaptar a la moneda base los lugares que aún formatean en CLP o escriben enteros crudos: correos (`lib/email/templates.ts`), PDF, Excel/CSV (`modules/reports`, `modules/exports`), agentes/IA, impresión del POS, formularios con `Input` numérico simple (precio del catálogo, líneas de venta/compra, listas de precios), sitios públicos (certámenes, academia, tienda, sitios web, portal del cliente) y `lib/pricing` (tarifario de Aether, siempre CLP). Hasta cerrarlos, una empresa con moneda base distinta de CLP los verá con el formato o la escala de pesos.
- Pruebas: `tests/currency-core.test.ts`, `tests/country-rules.test.ts`, `tests/tax-rate-config.test.ts`.
