---
paths:
  - "src/lib/apps/**"
  - "src/components/apps/**"
  - "src/app/apps/**"
  - "src/app/control/**"
  - "src/app/api/control/**"
  - "src/app/proveedor/cuenta/**"
  - "src/app/aula/**"
  - "src/app/puerta/**"
  - "src/lib/ticketing/**"
  - "src/lib/academy/aula.ts"
  - "tests/apps-aula-puerta*"
  - "public/branding/apps/**"
  - "scripts/generate-app-icons.mjs"
  - "tests/pwa-apps*"
  - "e2e/apps*"
---

# Aplicaciones instalables (PWA)

Detalle del módulo, movido sin cambios desde `CLAUDE.md` §4. Claude Code carga este archivo solo al leer o editar un archivo de las rutas de arriba. Las reglas generales de `CLAUDE.md` (seguridad §2, tributario §3, base compartida con producción §5) siguen mandando.

- **Aplicaciones** (`/apps`, menú Aplicaciones): POS nativo, Bodega PWA, Seller Center PWA, `/control` (PWA del dueño), `/aula` (Aether Aula, academia) y `/puerta` (Aether Puerta, control de acceso de entradas). **Cada app instalable es independiente** (`src/lib/apps/registry.ts` es su registro único: manifest, service worker, metadatos de layout, ícono y centro de apps salen de ahí): `id`, `scope`, nombre e íconos propios (`public/branding/apps/<app>-{192,512,maskable-512,180}.png`, color y símbolo distintos, los genera `node scripts/generate-app-icons.mjs`; no se editan a mano). **Los alcances NO se anidan** (`tests/pwa-apps.test.ts` lo exige): el navegador da por «ya instalada» cualquier página dentro del alcance de una app instalada, y el manifest del ERP sin `scope` abarcaba `/` y hacía parecer instaladas a Bodega, Control y Seller Center; por eso el ERP es `/dashboard` y NINGUNA app nueva puede usar `/` ni la ruta de otra. «Instalada» en pantalla = `display-mode: standalone` + dentro de su alcance + la ventana no fue abierta por otra app (marca en `sessionStorage`, `AppWindowMarker` la pone en el ERP), o `getInstalledRelatedApps()` (manifest con `related_applications` de sí misma) para quien la visita desde una pestaña; si el navegador ofrece `beforeinstallprompt` es que NO está instalada. Una app nueva se agrega al registro, con su ícono, su ruta de manifest/service worker (públicas en `src/proxy.ts`) y su propia tarjeta de instalación (`ApplicationInstallProvider app=…`). Control consulta `/api/control` cada 15 s en primer plano; OWNER de la empresa efectiva, permisos por módulo, consultas companyId, RepeatableRead, private/no-store. No cachear HTML privado ni APIs en sus workers; solo instalación. No publicar APKs ni descargas ficticias de portales basados en tokens.
- **Aether Aula** (`/aula`, ingreso `/aula/ingresar`): clases de hoy y de los próximos 6 días de la academia; cada clase de hoy abre la MISMA `AttendanceSheet` del panel (con su QR). No tiene acciones propias: usa las del módulo (`getCalendarAction` con `academy:read`, lista y QR con `academy:write`) y exige `hasAcademy`. «Hoy» es el del navegador, como el calendario (`src/lib/academy/aula.ts`). Su alcance NO es `/academia` porque ahí viven las páginas públicas de cada academia.
- **Aether Puerta** (`/puerta`, ingreso `/puerta/ingresar`; `hasTicketing` + `ticketing:write`): lee el QR de la entrada con la cámara (`src/lib/ticketing/client/qr-scanner.ts`, aparte del lector de Bodega) y `doorCheckInAction` decide en el servidor. El ingreso es **atómico** (`doorCheckIn`: `updateMany` condicionado a `checkedInAt: null`; dos puertas no admiten dos veces la misma entrada) y lo que vuelve a la pantalla es solo nombre, tipo de entrada, evento y cantidad (nunca correo, teléfono ni montos). Cada ingreso y cada lectura repetida van a la bitácora. Es la segunda ruta con `camera=(self)` (`next.config.js`); `tests/apps-aula-puerta.test.ts` exige que solo Bodega y Puerta abran la cámara. Sin conexión NO valida: avisa que no se deje pasar.
- Aula y Puerta comparten el ingreso genérico de `LoginForm app=…` y la lista `OWN_LOGIN_APPS` de `src/proxy.ts` (sin cookie de preferencia de entrada).
