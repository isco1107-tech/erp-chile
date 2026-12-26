-- Logo final de Miss Temuco 2027 en /certamen/miss-temuco-2027, enviado por el
-- dueño del proyecto: el símbolo (portada, barra superior e imagen para
-- compartir) y el logo completo (pie de página). Toca UNA fila y solo si no se
-- ha subido otro logo. Se cambia en «Sitio público» → «Logo del certamen».
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set(
      "publicSiteDesign",
      '{logo}',
      '{"symbolUrl": "/branding/certamenes/miss-temuco-2027/simbolo.webp", "fullUrl": "/branding/certamenes/miss-temuco-2027/logo.webp"}'::jsonb
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND jsonb_typeof("publicSiteDesign") = 'object'
  AND COALESCE("publicSiteDesign" #>> '{logo,symbolUrl}', '') = ''
  AND COALESCE("publicSiteDesign" #>> '{logo,fullUrl}', '') = '';

-- El ícono de la pestaña era la versión anterior de la estrella: pasa al logo
-- final solo si sigue siendo ese mismo archivo (que no se borra).
UPDATE "Project"
SET "faviconUrl" = '/branding/certamenes/miss-temuco-2027/icono.png',
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND "faviconUrl" LIKE 'https://%/pageant-favicons/%/cmy3oqkou000208i6chymvn8p-1798258866050.png';
