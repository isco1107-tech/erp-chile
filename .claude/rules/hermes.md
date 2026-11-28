---
paths:
  - "src/lib/hermes/**"
  - "src/modules/hermes/**"
  - "src/app/api/hermes/**"
  - "tests/hermes-*"
---

# Conexión con Hermes

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §1. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Conexión con Hermes** (la agenda del ecosistema; plan H5-P de Hermes; `src/lib/hermes/link.ts` pura, servicio `src/modules/hermes/services/hermes-link.service.ts`, tarjeta en Configuración → Empresa con `settings:company`, solo con `hasInventory`): Hermes vende en su caja los productos del ERP. Reglas: (1) una llave por empresa (`HermesLink`, en la base solo su SHA-256 y un prefijo visible; se muestra UNA vez, regenerarla o revocarla corta la anterior al instante) y **la empresa sale de la llave**, nunca del cuerpo; límite por IP antes de buscar la llave y por empresa después; (2) `GET /api/hermes/v1/products` devuelve nombre, SKU, precio con IVA del catálogo y stock de la bodega de la conexión — **jamás costos ni PMP**; (3) `POST /api/hermes/v1/sales` recibe solo `{ idempotencyKey, paymentMethod, items: [{ productId, quantity }] }` y emite una **boleta** (39, o 41 si todo es exento) con `createSalesDocument` al consumidor final (kardex al PMP, asiento, Tesorería): precio e `isExempt` del catálogo, stock negativo según `allowNegativeStock`, y la misma clave (`hermes:<clave>`) devuelve la misma boleta (`replayed`). El total lo calcula el ERP (IVA una vez sobre el neto): Hermes muestra el que vuelve, no la suma de precios unitarios. Pruebas: `tests/hermes-link.test.ts` (pura) y `tests/hermes-link-db.test.ts` (Postgres real, `WAREHOUSE_TEST_DATABASE_URL`).
