-- Academia: valor de la inscripción por grupo. Aditiva e idempotente (la base es la
-- de producción compartida): columna nullable, sin default.
ALTER TABLE "AcademyGroup" ADD COLUMN IF NOT EXISTS "enrollmentFee" INTEGER;
