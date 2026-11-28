---
paths:
  - "src/lib/marketing/**"
  - "src/components/marketing/**"
  - "src/app/api/public/{marketing,leads,module-quote}/**"
  - "src/app/{empresas,modulos}/**"
  - "tests/marketing-*"
---

# Marketing propio de Aether

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §1. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Marketing propio de Aether** (ADR `docs/adr/0015`; NO es un módulo: no hay `src/modules/marketing/`, ni flag, ni tarifario, ni pantalla, y ninguna empresa cliente puede tenerlo): el agente que publica en las redes de AETHER vive en la **Supersuite**. Aether aporta cuatro piezas sin base de datos: (1) **atribución** de campañas en el landing (`src/lib/marketing/attribution.ts` pura + `attribution-browser.ts` + `CampaignAttributionTracker` en portada, `/empresas` y `/modulos/[slug]`): primer y último contacto con `utm_*`/`ref` en `localStorage` 90 días, fichas en lista cerrada, del origen solo el dominio, sin cookies; una atribución inválida se descarta y el lead NUNCA se pierde; (2) **eventos** a la Supersuite con el `clienteId` reservado `aether` (`marketingSupersuite`): `landing_visita` (`POST /api/public/marketing/visit`, una por campaña y pestaña, `MARKETING_VISIT_RATE_LIMIT`) y `lead_recibido` (desde `/api/public/leads` y `/api/public/module-quote`, solo si el correo a ventas salió) con la referencia opaca `L-XXXXXXXX`, la campaña y fichas de listas cerradas —**jamás** nombre, correo, teléfono, empresa ni mensaje (`tests/marketing-public-routes.test.ts`)—; ventas pega esa referencia en `empresa.crear` (`leadRef`) para cerrar el embudo; (3) la orden **`marketing.contexto`**: la única fuente de verdad del agente (`context.ts`: marca, guía editorial `brand-voice.ts`, lo que NO se puede afirmar `claims.ts`, módulos de la vitrina con sus capturas reales y pasos del manual, lo que no se promociona y la política de precios del landing: hoy no se publica ningún monto); (4) la orden **`marketing.revisar`** (`copy-review.ts`, pura): bloquea promesas que el producto no cumple (envío al SII, facturación electrónica, sin conexión…), superlativos y garantías (Ley 19.496), precios, datos personales y textos de plantilla de IA; aprobado = sin bloqueos y puntaje ≥ 76. **Cuando cambie lo que el producto hace (p. ej. llega el envío al SII) se actualiza `claims.ts` y su ejemplo** en `tests/marketing-copy-review.test.ts` (exige uno por regla). Pruebas: `tests/marketing-*.test.ts` y los casos de marketing en `tests/supersuite-ordenes.test.ts`.
