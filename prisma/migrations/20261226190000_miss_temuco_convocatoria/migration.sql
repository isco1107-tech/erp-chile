-- /certamen/miss-temuco-2027, pedido por el dueño del proyecto: la página pasa a
-- priorizar la postulación («Convocatoria»).
-- Toca UNA fila. El diseño cambia solo la primera vez (mientras nadie haya
-- elegido la prioridad de la página) y cada texto solo si sigue siendo
-- exactamente el que se reemplaza. Todo se deshace en el editor visual.

-- 1. El relato del festival queda oculto (no se borra): el festival ya tiene su
-- propio bloque y enlace en la página.
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set(
      "publicSiteDesign",
      '{blocks}',
      (
        SELECT jsonb_agg(
          CASE
            WHEN item.block ->> 'type' = 'text' AND item.block ->> 'heading' = 'Temuco vive un verano histórico'
              THEN item.block || '{"hidden": true}'::jsonb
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
  AND jsonb_array_length("publicSiteDesign" -> 'blocks') > 0
  AND "publicSiteDesign" #>> '{options,focus}' IS NULL;

-- 2. La página de convocatoria.
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set(
      "publicSiteDesign",
      '{options}',
      CASE WHEN jsonb_typeof("publicSiteDesign" -> 'options') = 'object' THEN "publicSiteDesign" -> 'options' ELSE '{}'::jsonb END
        || '{"focus": "convocatoria"}'::jsonb
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND jsonb_typeof("publicSiteDesign") = 'object'
  AND "publicSiteDesign" #>> '{options,focus}' IS NULL;

-- 3. La bajada: la portada ya nombra a Temuco en la línea anterior.
UPDATE "Project"
SET "publicTagline" = 'La ganadora representará a la ciudad en Miss Universo Chile.', "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicTagline" = 'La ganadora representará a Temuco en Miss Universo Chile';

-- 4. «El certamen», sin frases genéricas ni repetir los requisitos y el festival,
-- que la página muestra aparte.
UPDATE "Project"
SET "publicDescription" = btrim(
      regexp_replace(
        replace(
          replace(
            replace(
              replace(
                "publicDescription",
                'Miss Temuco es un certamen regional de alto impacto que busca destacar la belleza, inteligencia y empoderamiento de las mujeres, brindando una plataforma única para representar a la ciudad: la ganadora irá por Temuco a Miss Universo Chile.',
                'Miss Temuco busca a la mujer que representará a la ciudad en Miss Universo Chile.'
              ),
              ' Este evento celebra la elegancia y el talento, y es parte del Primer Festival Temuco 2027, que se vive el 5 y 6 de febrero en el Estadio Germán Becker.',
              ''
            ),
            'La convocatoria 2027 está dirigida a mujeres chilenas, oriundas o residentes de Temuco, desde los 18 años. Para inscribirte necesitarás una foto tuya.',
            ''
          ),
          'Miss Temuco es una producción de CR Producciones, bajo la dirección de Carolina Riffo.',
          'La convocatoria está a cargo de CR Producciones, bajo la dirección de Carolina Riffo.'
        ),
        E'(\r?\n){3,}',
        E'\n\n',
        'g'
      ),
      E' \r\n\t'
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND (
    "publicDescription" LIKE '%Miss Temuco es un certamen regional de alto impacto que busca destacar la belleza%'
    OR "publicDescription" LIKE '%La convocatoria 2027 está dirigida a mujeres chilenas, oriundas o residentes de Temuco, desde los 18 años. Para inscribirte necesitarás una foto tuya.%'
    OR "publicDescription" LIKE '%Miss Temuco es una producción de CR Producciones, bajo la dirección de Carolina Riffo.%'
  );

-- 5. La portada: el título y el encabezado de la versión anterior tapaban la
-- pregunta de la convocatoria («¿Te imaginas representando a Temuco?»). Sin
-- ellos, la portada vuelve a sus textos automáticos.
UPDATE "Project"
SET "publicSiteDesign" = "publicSiteDesign" #- '{sections,inicio,title}', "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicSiteDesign" #>> '{sections,inicio,title}' = 'Sé la próxima reina';

UPDATE "Project"
SET "publicSiteDesign" = "publicSiteDesign" #- '{sections,inicio,kicker}', "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicSiteDesign" #>> '{sections,inicio,kicker}' = '✷ Temporada 2027 ✷';
