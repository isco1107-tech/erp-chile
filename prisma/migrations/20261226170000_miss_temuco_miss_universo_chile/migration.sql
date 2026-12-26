-- /certamen/miss-temuco-2027, pedido por el dueño del proyecto: la ganadora
-- representará a Temuco en Miss Universo Chile, y pueden postular mujeres
-- oriundas o residentes de Temuco.
-- Toca UNA fila y cada texto cambia solo si sigue siendo exactamente el que se
-- reemplaza: lo editado a mano en «Sitio público» no se pisa.

-- 1. La bajada de la portada.
UPDATE "Project"
SET "publicTagline" = 'La ganadora representará a Temuco en Miss Universo Chile', "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicTagline" = 'La ciudad busca a su nueva representante';

-- 2. «El certamen».
UPDATE "Project"
SET "publicDescription" = replace(
      replace(
        "publicDescription",
        'para representar la ciudad en el certamen nacional.',
        'para representar a la ciudad: la ganadora irá por Temuco a Miss Universo Chile.'
      ),
      'mujeres chilenas, oriundas de Temuco, desde los 18 años',
      'mujeres chilenas, oriundas o residentes de Temuco, desde los 18 años'
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND ("publicDescription" LIKE '%para representar la ciudad en el certamen nacional.%'
    OR "publicDescription" LIKE '%mujeres chilenas, oriundas de Temuco, desde los 18 años%');

-- 3. El bloque «Temuco vive un verano histórico».
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set(
      "publicSiteDesign",
      '{blocks,0,body}',
      to_jsonb(replace(
        "publicSiteDesign" #>> '{blocks,0,body}',
        'y representará a la ciudad, llevando su nombre',
        'y representará a Temuco en **Miss Universo Chile**, llevando su nombre'
      ))
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND "publicSiteDesign" #>> '{blocks,0,body}' LIKE '%y representará a la ciudad, llevando su nombre%';
