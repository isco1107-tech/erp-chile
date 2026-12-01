-- Envío de DTE al SII: certificado digital por empresa, ambiente y resolución
-- del emisor, y la reserva del envío por documento. Aditiva e idempotente (la
-- base es la de producción compartida): tabla nueva y columnas nullable o con
-- default; nada existente cambia.

DO $$ BEGIN
  CREATE TYPE "SiiEnvironment" AS ENUM ('CERTIFICACION', 'PRODUCCION');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "siiEnvironment" "SiiEnvironment";
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "siiResolutionDate" TEXT;
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "siiResolutionNumber" INTEGER;
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "siiAutoSend" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "SalesDocument" ADD COLUMN IF NOT EXISTS "siiSubmitClaimedAt" TIMESTAMP(3);
ALTER TABLE "SalesDocument" ADD COLUMN IF NOT EXISTS "siiSubmitAttempts" INTEGER NOT NULL DEFAULT 0;

-- Envío sin confirmar: el SII puede o no tener el documento (corte a mitad de
-- la subida). Valor nuevo al final del enum; ningún dato existente cambia.
ALTER TYPE "SiiSubmissionStatus" ADD VALUE IF NOT EXISTS 'UNCONFIRMED';

CREATE TABLE IF NOT EXISTS "DteCertificate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "encryptedPrivateKey" TEXT NOT NULL,
    "certificateBase64" TEXT NOT NULL,
    "modulusBase64" TEXT NOT NULL,
    "exponentBase64" TEXT NOT NULL,
    "holderRut" TEXT NOT NULL,
    "holderName" TEXT NOT NULL,
    "issuerName" TEXT NOT NULL,
    "notBefore" TIMESTAMP(3) NOT NULL,
    "notAfter" TIMESTAMP(3) NOT NULL,
    "fingerprintSha1" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DteCertificate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DteCertificate_companyId_fingerprintSha1_key" ON "DteCertificate"("companyId", "fingerprintSha1");
CREATE INDEX IF NOT EXISTS "DteCertificate_companyId_revokedAt_idx" ON "DteCertificate"("companyId", "revokedAt");
-- Un solo certificado vigente por empresa, garantizado por la base (dos cargas
-- simultáneas no pueden dejar dos vigentes).
CREATE UNIQUE INDEX IF NOT EXISTS "DteCertificate_one_current_per_company" ON "DteCertificate"("companyId") WHERE "revokedAt" IS NULL;

DO $$ BEGIN
  ALTER TABLE "DteCertificate" ADD CONSTRAINT "DteCertificate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "DteCertificate" ADD CONSTRAINT "DteCertificate_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
