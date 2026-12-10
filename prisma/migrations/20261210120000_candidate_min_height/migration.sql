-- Estatura mínima de la convocatoria (aditiva e idempotente).
-- Nullable: null = el certamen no exige estatura mínima (todos los certámenes actuales).
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "minCandidateHeightCm" INTEGER;
