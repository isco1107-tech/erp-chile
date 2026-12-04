# Planilla de errores de Aether

Cada error de producción de Aether queda como fila en una planilla de Google Sheets, agrupado por tipo, con cuántas veces pasó y un texto listo para pedirle a Claude que lo arregle. Además, un monitor revisa cada 5 minutos si Aether responde y avisa por correo si se cae.

Planilla: https://docs.google.com/spreadsheets/d/1mEM3vWIFkTjOotJ5BebdY7tUPhRPv_g1rc4Pv1SLi68/edit

## Cómo llega cada error

```
Aether (Vercel)                                   Google
──────────────                                    ──────
error no controlado ─► onRequestError ─┐
catch + captureException ──────────────┼─► error-sheet.ts ─POST─► Apps Script (doPost) ─► Errores / Registro
captureMessage(..., 'error') ──────────┘
                                                  Apps Script (cada 5 min) ─GET /api/health─► Caídas + correo
```

- **Sistema caído:** el monitor no recibe 200 de `/api/health` dos veces seguidas (20 s entre intentos) → fila en «Caídas», fila `monitor` en «Errores» y correo. Al volver, cierra la fila con los minutos caído.
- **El asistente (bot) no responde:** `api/ai/manual-assistant` ya llama `captureException(error, { module: 'ai' })`.
- **No se creó algo:** toda acción que atrapa un error y llama `captureException` llega, igual que cualquier excepción que se escape (`onRequestError`).

Lo que NO llega solo: errores que pasan únicamente en el navegador, o un `catch` que se traga el error sin llamar `captureException` (el CLAUDE.md ya lo prohíbe).

## Pestañas

| Pestaña | Qué tiene |
|---|---|
| Resumen | Pendientes por estado, ocurrencias de las últimas 24 h, caídas abiertas y minutos caído en 30 días |
| Errores | Una fila por error distinto (huella). Estado: Nuevo → En revisión → Arreglado (o Ignorar). Si un error «Arreglado» vuelve, pasa solo a «Reapareció» |
| Registro | Una fila por ocurrencia (se guardan las últimas 5.000) |
| Caídas | Inicio, fin, duración y código HTTP de cada caída |

## Instalación (una vez, ~5 minutos)

1. Abre la planilla → **Extensiones → Apps Script**.
2. Borra lo que haya en `Código.gs` y pega todo `docs/error-sheet/Codigo.gs`. Guarda.
3. Arriba, elige la función **`configurar`** y presiona **Ejecutar**. Google pide permisos (planilla, llamadas externas, correo, activadores): acéptalos con tu cuenta.
4. **Implementar → Nueva implementación** → tipo **Aplicación web** → *Ejecutar como:* **Yo** → *Quién tiene acceso:* **Cualquier persona** → Implementar. (Cualquiera puede llamar la URL, pero sin el secreto el script la rechaza.)
5. Vuelve a la planilla y recárgala: aparece el menú **Aether**. Usa **Aether → Ver URL y secreto para Vercel**.
6. En Vercel, proyecto de Aether → **Settings → Environment Variables** (entorno *Production*):
   - `ERROR_SHEET_URL` = la URL de la aplicación web
   - `ERROR_SHEET_SECRET` = el secreto
7. Despliega Aether (este cambio incluye `/api/health`; sin él, el monitor marcaría caída).
8. Prueba: **Aether → Enviar error de prueba** (debe aparecer una fila «prueba») y **Aether → Revisar salud ahora**.

Para probar desde un preview antes de producción, agrega también `ERROR_SHEET_ALL_ENVS=1` en ese entorno.

## Pedirle a Claude que arregle

- Un error: copia la celda **Prompt para Claude** de su fila.
- Todos los pendientes: **Aether → Copiar prompt de errores pendientes** junta los «Nuevo» y «Reapareció» (15 más repetidos) en un solo texto.

Después marca la fila como **En revisión** y, cuando el arreglo esté desplegado, **Arreglado**.

## Ajustes

Arriba de `Codigo.gs`, en `CONFIG`: URL del chequeo, repo, tamaño del registro, y si quieres correo también por cada error nuevo (`CORREO_EN_ERROR_NUEVO`, apagado por defecto).

## Privacidad

Mensaje y stack se sanean en Aether antes de salir (correos, RUT, ids, números largos y tokens), con el mismo saneo del puente a GitHub. Viaja el `companyId` (para saber a qué cliente le pasó), nunca el `userId` ni el contenido de los documentos. La planilla es privada a tu cuenta de Google.
