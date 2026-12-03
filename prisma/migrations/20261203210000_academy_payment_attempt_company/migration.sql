-- AcademyPaymentAttempt pasa a ser tabla de la empresa (companyId), para que el respaldo y el
-- reinicio/eliminación de empresas la incluyan. Aditiva e idempotente: columna nullable,
-- relleno desde la alumna, índice y llave foránea solo si faltan.

ALTER TABLE "AcademyPaymentAttempt" ADD COLUMN IF NOT EXISTS "companyId" TEXT;

UPDATE "AcademyPaymentAttempt" AS a
SET "companyId" = s."companyId"
FROM "AcademyStudent" AS s
WHERE a."studentId" = s."id" AND a."companyId" IS NULL;

CREATE INDEX IF NOT EXISTS "AcademyPaymentAttempt_companyId_idx" ON "AcademyPaymentAttempt"("companyId");

DO $$
BEGIN
  ALTER TABLE "AcademyPaymentAttempt"
    ADD CONSTRAINT "AcademyPaymentAttempt_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
