-- Ley 21.719, derechos del titular: constancia de la respuesta, representante,
-- causal de denegación y bloqueo temporal de datos. Aditiva e idempotente.
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "representativeName" TEXT;
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "representationBasis" TEXT;
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "denialCause" TEXT;
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "responseSentAt" TIMESTAMP(3);
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "responseTo" TEXT;
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "responseSubject" TEXT;
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "responseBody" TEXT;
ALTER TABLE "DataSubjectRequest" ADD COLUMN IF NOT EXISTS "responseDelivery" TEXT;

CREATE TABLE IF NOT EXISTS "DataSubjectBlock" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "requestId" TEXT,
    "email" TEXT NOT NULL,
    "rutClean" TEXT,
    "reason" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),
    "releasedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataSubjectBlock_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DataSubjectBlock_companyId_email_releasedAt_idx" ON "DataSubjectBlock"("companyId", "email", "releasedAt");
CREATE INDEX IF NOT EXISTS "DataSubjectBlock_companyId_rutClean_releasedAt_idx" ON "DataSubjectBlock"("companyId", "rutClean", "releasedAt");

DO $$ BEGIN
  ALTER TABLE "DataSubjectBlock" ADD CONSTRAINT "DataSubjectBlock_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
