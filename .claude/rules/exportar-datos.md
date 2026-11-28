---
paths:
  - "src/modules/exports/**"
  - "src/lib/exports/**"
  - "src/components/exports/**"
  - "src/app/**/dashboard/exports/**"
  - "src/app/api/exports/**"
  - "tests/exports-*"
  - "e2e/exports*"
---

# Exportar datos

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §1. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Exportar datos** (`/dashboard/exports`, grupo Principal del menú, id `exports`; `src/modules/exports/`, lógica pura en `src/lib/exports/`, rutas `GET /api/exports/sales` y `GET /api/exports/inventory-movements`; ADR `docs/adr/0013`): un solo lugar para VER y bajar a Excel todas las boletas (y demás documentos de venta) y todos los movimientos de inventario de TODAS las bodegas. Reglas: (1) **la pantalla y el archivo usan el mismo filtro**, que viaja por la dirección (`filters.ts` lo lee igual en ambos; lo desconocido cae al valor por defecto: boletas emitidas del mes en curso; fechas vacías de un formulario = «todo el historial», `rango=todo`); (2) **quién ve qué** sale de una sola regla (`access.ts`, usada por menú, pantalla y rutas): boletas con `sales:read` + Facturación **o** `pos:close` + POS (una empresa solo con POS también tiene boletas; `pos:operate` no basta porque el archivo trae los clientes de todas las cajas), movimientos con `products:read`, y su costo solo con `products:costs`; (3) **días de Chile** (`dateRange`, medianoche de Santiago) y fechas reales de Excel con la hora de Santiago (`santiagoWallClock`); (4) los borradores y las cotizaciones nunca se exportan; el total vendido suma lo emitido y **resta las notas de crédito** (`signForSalesDteType`), lo anulado se cuenta aparte; (5) Excel con valores como datos (`safeCell`, nunca fórmulas): ventas = Documentos + Detalle de productos + Resumen, movimientos = Movimientos + Resumen; tope de 20.000 documentos / 50.000 movimientos por archivo, avisado en pantalla, en la hoja Resumen y en `X-Export-Truncated` (se arma en memoria, no es streaming); (6) cada descarga queda en la bitácora (`EXPORT`, `SalesDocument` / `InventoryMovement`) porque trae nombres y RUT. No reemplaza al libro de Reportes Excel ni al registro por bodega con fotos (`/dashboard/inventory/movements`). Pruebas: `tests/exports-core.test.ts` (pura), `tests/exports-db.test.ts` (Postgres real; `WAREHOUSE_TEST_DATABASE_URL`, se niega a correr si la base no es local y `_test`) y `e2e/exports.spec.ts`.
