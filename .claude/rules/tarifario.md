---
paths:
  - "src/lib/pricing/**"
  - "src/app/**/dashboard/settings/plans/**"
  - "scripts/assign-plans.ts"
  - "tests/pricing-*"
---

# Tarifario y planes

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §1. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Tarifario y planes** (`src/lib/pricing/`): fuente única de precios (CLP + IVA/mes) tomados del presupuesto de la plataforma. `catalog.ts` (módulos con su precio y los flags de `CompanyFeatures` que activan, planes Comercio/Gestión/Eventos/Total), `quote.ts` (cotización pura, se recalcula SIEMPRE en el servidor) y `presets.ts` (los planes que se ofrecen al crear una empresa, derivados del catálogo: `Base` + los cuatro planes; precio de lista por empresa). Pantalla para clientes en `/dashboard/settings/plans` (permiso `settings:company`): arma la selección y `requestModulesAction` avisa por correo a ventas — **no activa nada ni cobra**; la Supersuite enciende los módulos. Nunca poner costos, márgenes ni supuestos internos en el catálogo (viaja al navegador). Un módulo nuevo vendible debe agregarse a `catalog.ts` (`tests/pricing-catalog.test.ts` lo exige). Los planes anteriores (Starter/Profesional/Enterprise) ya no se ofrecen. **Reglas del tarifario:** Facturación Electrónica (`hasDteBilling`) y Boletas de Honorarios (`hasFeeDocuments`) están FUERA de la oferta y de todo plan (`UNPRICED_FEATURES`; la Supersuite puede encender a mano el primero, que habilita Ventas y Folios); Entradas y votación del público es un solo ítem que activa `hasTicketing` + `hasPublicVoting` juntos; ninguna empresa puede tener más de 5 bodegas (`MAX_WAREHOUSES`, lo exige el esquema de la plataforma; Multibodega = 5, sin él 1). El plan de una empresa existente se calcula con `inferPlanName` (el de menor precio de lista cuyos módulos tiene todos, sin mirar su tope de usuarios; si lo mejor es la base con módulos sueltos, `Personalizado`); `scripts/assign-plans.ts` lo aplica a todas (simulación por defecto, `--commit` para escribir: la base local es la de producción).
