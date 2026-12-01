---
paths:
  - "src/lib/i18n/**"
  - "src/components/i18n/**"
  - "src/lib/places/**"
  - "src/app/api/places/**"
  - "src/components/ui/AddressAutocomplete.tsx"
  - "src/components/settings/LanguageRegionForm.tsx"
  - "src/components/settings/MyLanguageCard.tsx"
  - "src/lib/actions/language-region.ts"
  - "src/lib/tax-id.ts"
  - "tests/i18n-*"
  - "tests/places-*"
---

# Idiomas, región y direcciones con Google

- **Idioma** (`src/lib/i18n/`): `es` (fuente), `en`, `pt`. `CompanySettings.locale` es el de la empresa (tarjeta «Idioma y región» en Perfil de Empresa, `settings:company`) y `User.locale` el de cada persona (Mi Perfil; `null` = el de la empresa). `AuthContext.locale` ya trae el resuelto (`resolveLocale`). **Todo texto nace en `messages/es.ts`**; `en.ts`/`pt.ts` tienen el tipo `Messages`, así que una clave faltante no compila, y `tests/i18n-core.test.ts` exige que no haya textos vacíos ni variables perdidas. En cliente `useT()`/`useI18n()` (`I18nProvider`, montado en el layout del panel con solo el diccionario activo); en servidor `getI18n()` (`src/lib/i18n/server.ts`). Fuera del panel (apps, páginas públicas) no hay proveedor y todo cae al español. Una traducción vacía cae al español, nunca a la clave.
- **Menú:** el registro (`workspace-nav.ts`) sigue en español; `translateNav` traduce por `id` de enlace (`navLinks`) y por nombre de grupo (`navGroups`) sin cambiar `id` ni `href`, y deja el nombre en español como palabra clave de ⌘K. **Un enlace o grupo nuevo del menú necesita su traducción en `en.ts` y `pt.ts`** (lo exige `tests/i18n-core.test.ts`).
- **El idioma solo cambia TEXTOS.** Montos y números siguen el formato del país (`formatMoney`, `es-CL` en Chile aunque se use en inglés): la misma cifra no puede leerse distinto dentro de la empresa. Fechas: `intlLocaleTag(locale, país)` + `CompanySettings.timeZone` (`AuthContext.timeZone`, IANA validada con `isTimeZone`) vía `useI18n().formatDate`.
- **Alcance actual de la traducción:** marco del panel (menú, encabezado, ⌘K, notificaciones, aviso de sesión, sección apagada) y las tarjetas de idioma. Las pantallas de los módulos, correos, PDF y páginas públicas siguen en español. Al tocar una pantalla, pasar sus textos a `messages/` es bienvenido; nunca dejar textos a medio traducir dentro de una misma tarjeta. Las fechas «de negocio» (cierre del día, «hoy» en Santiago de academia, socios, POS) siguen en `America/Santiago`: la zona de la empresa hoy solo cambia cómo se MUESTRAN fechas en lo traducido.
- **Direcciones con Google Places (API nueva):** `GOOGLE_MAPS_API_KEY` solo en el servidor; el navegador llama `/api/places/autocomplete` y `/api/places/details`, que exigen sesión (`getAuthContext`) y tienen tope por persona (`PLACES_RATE_LIMIT`, `checkLayeredRateLimit`). URLs fijas de Google, tiempo máximo de 5 s, `placeId` y token de sesión validados por patrón. Sin llave responden `configured: false` y `AddressAutocomplete` queda como un campo de texto. El país de búsqueda sale de la empresa (o uno ISO válido / `any`); el idioma de la respuesta, de la persona. `parseAddressComponents` (puro) separa calle, comuna/distrito, ciudad, región y código postal; **lo que Google no trae queda vacío, nunca inventado**. En Clientes & Proveedores la región/comuna son la lista oficial de Chile: `matchChileRegionComuna` solo las llena con una coincidencia única. La empresa guarda `region`, `postalCode`, `latitude`, `longitude` y `googlePlaceId` (se borran si la dirección se reescribe a mano).
- **Identificación tributaria fuera de Chile:** `normalizeCompanyTaxId` (`src/lib/tax-id.ts`) valida RUT módulo 11 solo con `isChile`; en otro país acepta el identificador del país (3–30 caracteres, normalizado). Contactos todavía exigen RUT chileno (pendiente).
- Pruebas: `tests/i18n-core.test.ts`, `tests/places-address.test.ts`, `tests/places-routes.test.ts`.
