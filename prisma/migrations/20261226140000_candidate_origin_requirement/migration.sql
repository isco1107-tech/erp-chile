-- Requisito «ser oriunda de…» de cada certamen (aditiva e idempotente).
-- `null` = no se exige: todos los certámenes actuales siguen igual.
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "requiredOriginComuna" TEXT;
