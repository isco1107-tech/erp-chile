-- Comuna por la que participa cada candidata (aditiva e idempotente).
-- La lista de comunas es de cada certamen: vacía = el formulario no lo pregunta
-- (todos los certámenes actuales siguen igual hasta que la organización la llene).
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "participationComunas" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Candidate" ADD COLUMN IF NOT EXISTS "participationComuna" TEXT;
