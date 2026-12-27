-- /certamen/miss-temuco-2027, pedido por el dueño del proyecto: la página vuelve a
-- como estaba antes de 20261226190000_miss_temuco_convocatoria.
-- Toca UNA fila. Cada dato vuelve solo si sigue tal como lo dejó aquella
-- migración: lo que alguien haya editado después se respeta. El enfoque
-- «Convocatoria» queda disponible en el editor, sin activar.

-- 1. El diseño de siempre.
UPDATE "Project"
SET "publicSiteDesign" = "publicSiteDesign" #- '{options,focus}', "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicSiteDesign" #>> '{options,focus}' = 'convocatoria';

-- 2. El relato del festival vuelve a verse.
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set(
      "publicSiteDesign",
      '{blocks}',
      (
        SELECT jsonb_agg(
          CASE
            WHEN item.block ->> 'type' = 'text' AND item.block ->> 'heading' = 'Temuco vive un verano histórico'
              THEN item.block || '{"hidden": false}'::jsonb
            ELSE item.block
          END
          ORDER BY item.position
        )
        FROM jsonb_array_elements("publicSiteDesign" -> 'blocks') WITH ORDINALITY AS item(block, position)
      )
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND jsonb_typeof("publicSiteDesign" -> 'blocks') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("publicSiteDesign" -> 'blocks') AS hidden_block(block)
    WHERE hidden_block.block ->> 'type' = 'text'
      AND hidden_block.block ->> 'heading' = 'Temuco vive un verano histórico'
      AND hidden_block.block ->> 'hidden' = 'true'
  );

-- 3. El título y el encabezado de la portada, si no se escribieron otros. Se arman
-- `sections` e `inicio` por si un guardado desde el panel los quitó al quedar vacíos.
UPDATE "Project"
SET "publicSiteDesign" = "publicSiteDesign" || jsonb_build_object(
      'sections',
      COALESCE("publicSiteDesign" -> 'sections', '{}'::jsonb) || jsonb_build_object(
        'inicio',
        COALESCE("publicSiteDesign" #> '{sections,inicio}', '{}'::jsonb) || jsonb_build_object('title', 'Sé la próxima reina')
      )
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND jsonb_typeof("publicSiteDesign") = 'object'
  AND "publicSiteDesign" #>> '{sections,inicio,title}' IS NULL;

UPDATE "Project"
SET "publicSiteDesign" = "publicSiteDesign" || jsonb_build_object(
      'sections',
      COALESCE("publicSiteDesign" -> 'sections', '{}'::jsonb) || jsonb_build_object(
        'inicio',
        COALESCE("publicSiteDesign" #> '{sections,inicio}', '{}'::jsonb) || jsonb_build_object('kicker', '✷ Temporada 2027 ✷')
      )
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND jsonb_typeof("publicSiteDesign") = 'object'
  AND "publicSiteDesign" #>> '{sections,inicio,kicker}' IS NULL;

-- 4. La bajada.
UPDATE "Project"
SET "publicTagline" = 'La ganadora representará a Temuco en Miss Universo Chile', "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicTagline" = 'La ganadora representará a la ciudad en Miss Universo Chile.';

-- 5. «El certamen».
UPDATE "Project"
SET "publicDescription" = E'Miss Temuco es un certamen regional de alto impacto que busca destacar la belleza, inteligencia y empoderamiento de las mujeres, brindando una plataforma única para representar a la ciudad: la ganadora irá por Temuco a Miss Universo Chile. Este evento celebra la elegancia y el talento, y es parte del Primer Festival Temuco 2027, que se vive el 5 y 6 de febrero en el Estadio Germán Becker.\n\nLa convocatoria 2027 está dirigida a mujeres chilenas, oriundas o residentes de Temuco, desde los 18 años. Para inscribirte necesitarás una foto tuya.\n\nMiss Temuco es una producción de CR Producciones, bajo la dirección de Carolina Riffo.',
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND replace(btrim("publicDescription", E' \r\n\t'), E'\r\n', E'\n')
      = E'Miss Temuco busca a la mujer que representará a la ciudad en Miss Universo Chile.\n\nLa convocatoria está a cargo de CR Producciones, bajo la dirección de Carolina Riffo.';
