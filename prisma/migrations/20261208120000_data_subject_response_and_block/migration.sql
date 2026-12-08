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

-- Constancia de consentimientos (arts. 12 y 16 quáter).
CREATE TABLE IF NOT EXISTS "ConsentRecord" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "subjectEmail" TEXT NOT NULL,
    "subjectRutClean" TEXT,
    "purpose" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "givenBy" TEXT NOT NULL,
    "guardianName" TEXT,
    "source" TEXT NOT NULL,
    "sourceId" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ConsentRecord_companyId_subjectEmail_purpose_idx" ON "ConsentRecord"("companyId", "subjectEmail", "purpose");
CREATE INDEX IF NOT EXISTS "ConsentRecord_companyId_subjectRutClean_idx" ON "ConsentRecord"("companyId", "subjectRutClean");

DO $$ BEGIN
  ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Incidentes: contenido del aviso (art. 14 sexies) y razón de no avisar.
ALTER TABLE "PrivacyIncident" ADD COLUMN IF NOT EXISTS "dataCategoriesAffected" TEXT;
ALTER TABLE "PrivacyIncident" ADD COLUMN IF NOT EXISTS "effectsDescription" TEXT;
ALTER TABLE "PrivacyIncident" ADD COLUMN IF NOT EXISTS "preventiveMeasures" TEXT;
ALTER TABLE "PrivacyIncident" ADD COLUMN IF NOT EXISTS "noNotificationReason" TEXT;

-- Política de privacidad por empresa (art. 14 ter) y aceptación del contrato de encargo (art. 15 bis).
CREATE TABLE IF NOT EXISTS "CompanyPrivacyProfile" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "rightsEmail" TEXT,
    "rightsAddress" TEXT,
    "representativeName" TEXT,
    "dpoName" TEXT,
    "dpoEmail" TEXT,
    "usesAi" BOOLEAN NOT NULL DEFAULT false,
    "aiProviders" TEXT,
    "usesProfiling" BOOLEAN NOT NULL DEFAULT false,
    "profilingLogic" TEXT,
    "retentionNotes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyPrivacyProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CompanyPrivacyProfile_companyId_key" ON "CompanyPrivacyProfile"("companyId");

DO $$ BEGIN
  ALTER TABLE "CompanyPrivacyProfile" ADD CONSTRAINT "CompanyPrivacyProfile_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "CompanyProcessingAgreement" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedById" TEXT,
    "acceptedByEmail" TEXT,

    CONSTRAINT "CompanyProcessingAgreement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CompanyProcessingAgreement_companyId_version_idx" ON "CompanyProcessingAgreement"("companyId", "version");

DO $$ BEGIN
  ALTER TABLE "CompanyProcessingAgreement" ADD CONSTRAINT "CompanyProcessingAgreement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
