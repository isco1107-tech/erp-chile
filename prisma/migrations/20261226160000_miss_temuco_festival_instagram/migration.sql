-- Instagram del Primer Festival Temuco 2027 en la franja «Es parte del…» de
-- /certamen/miss-temuco-2027, pedido por el dueño del proyecto. Toca UNA fila y
-- solo si el evento anfitrión sigue siendo ese festival y no tiene una cuenta
-- escrita. Se cambia en «Sitio público» → «Evento anfitrión».
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set("publicSiteDesign", '{hostEvent,instagram}', '"@temucofestival"'::jsonb),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND "publicSiteDesign" #>> '{hostEvent,name}' ILIKE '%festival%temuco%'
  AND COALESCE("publicSiteDesign" #>> '{hostEvent,instagram}', '') = '';
