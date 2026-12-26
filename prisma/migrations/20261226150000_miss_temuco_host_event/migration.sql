-- Contenido del micrositio /certamen/miss-temuco-2027, pedido por el dueño del
-- proyecto: el sitio es solo para candidatas, dice de qué festival es parte,
-- muestra a su directora y recibe inscripciones.
-- Toca UNA fila (el `publicSlug` es único) y en una base sin ese certamen no
-- hace nada. Todo se puede volver a cambiar en «Sitio público» y en
-- «Convocatoria».

-- 1. Sin la cara «Ser sponsor» ni el muro de auspiciadores.
UPDATE "Project"
SET "sponsorLeadFormEnabled" = false, "showSponsorsPublic" = false, "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND ("sponsorLeadFormEnabled" OR "showSponsorsPublic");

-- 2. El evento anfitrión, solo si nadie lo ha escrito todavía.
UPDATE "Project"
SET "publicSiteDesign" = jsonb_set(
      "publicSiteDesign",
      '{hostEvent}',
      '{"name": "Primer Festival Temuco 2027", "startsOn": "2027-02-05", "endsOn": "2027-02-06", "venue": "Estadio Germán Becker, Temuco", "href": "https://primerfestivaltemuco.cl/"}'::jsonb
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND jsonb_typeof("publicSiteDesign") = 'object'
  AND COALESCE("publicSiteDesign" #>> '{hostEvent,name}', '') = '';

-- 3. En «El certamen», la frase dirigida a marcas pasa a contar que es parte del
-- festival. Si el texto ya no es exactamente ese, no cambia nada.
UPDATE "Project"
SET "publicDescription" = replace(
      "publicDescription",
      'Este evento no solo celebra la elegancia y el talento, sino que también crea oportunidades exclusivas de promoción y posicionamiento para marcas, grandes empresas y emprendedores.',
      'Este evento celebra la elegancia y el talento, y es parte del Primer Festival Temuco 2027, que se vive el 5 y 6 de febrero en el Estadio Germán Becker.'
    ),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027'
  AND "publicDescription" LIKE '%Este evento no solo celebra la elegancia y el talento, sino que también crea oportunidades exclusivas de promoción%';

-- 4. La foto de la directora que ya muestra el sitio de CR Producciones
-- («Nosotros»), solo si el certamen sigue sin foto.
UPDATE "Project"
SET "directorPhotoUrl" = 'https://lfpkt2hogjqn2yov.public.blob.vercel-storage.com/web-sites/cmtast6m9000004jx89rbgb52/cmxcgimd10000qzb7obj73pfz/79e639c8-4241-49ac-ace4-7042e060ca9a.jpg',
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND COALESCE("directorPhotoUrl", '') = '';

-- 5. El mismo formulario de inscripción de Miss Universo Temuco (18 años, chilena,
-- foto, Instagram opcional), sin elegir comuna y con el requisito de ser oriunda
-- de Temuco. Para que el formulario se vea, la convocatoria queda abierta; si ya
-- la abrieron, pausaron o cerraron a mano, su estado no cambia.
UPDATE "Project"
SET "minCandidateAge" = 18,
    "requiredOriginComuna" = 'Temuco',
    "requireChileanNationality" = true,
    "requireCandidateInstagram" = false,
    "requireCandidatePhoto" = true,
    "candidateFullProfile" = false,
    "participationComunas" = ARRAY[]::TEXT[],
    "candidateRegistrationToken" = COALESCE("candidateRegistrationToken", replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
    "registrationStatus" = CASE WHEN "registrationStatus" = 'DRAFT' THEN 'OPEN'::"CandidateRegistrationStatus" ELSE "registrationStatus" END,
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "requiredOriginComuna" IS NULL;

UPDATE "Project"
SET "publicDescription" = replace("publicDescription", 'está dirigida a mujeres chilenas desde los 18 años', 'está dirigida a mujeres chilenas, oriundas de Temuco, desde los 18 años'),
    "updatedAt" = now()
WHERE "publicSlug" = 'miss-temuco-2027' AND "publicDescription" LIKE '%está dirigida a mujeres chilenas desde los 18 años%';
