-- «Ficha ampliada» del formulario público de inscripción (aditiva e idempotente).
-- Por certamen: apagada por defecto = el formulario de siempre.
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "candidateFullProfile" BOOLEAN NOT NULL DEFAULT false;
-- Medidas y hobbies que pide esa ficha (nullable: las postulaciones anteriores no los tienen).
ALTER TABLE "Candidate" ADD COLUMN IF NOT EXISTS "waistCm" INTEGER;
ALTER TABLE "Candidate" ADD COLUMN IF NOT EXISTS "hipsCm" INTEGER;
ALTER TABLE "Candidate" ADD COLUMN IF NOT EXISTS "hobbies" TEXT;
