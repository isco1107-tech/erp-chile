-- Club de clientes (`hasLoyaltyClub`): reglas, socios con consentimiento, movimientos de puntos y campañas.
-- Aditiva e idempotente (CLAUDE.md §5).

DO $$ BEGIN
  CREATE TYPE "LoyaltyMemberStatus" AS ENUM ('ACTIVE', 'LEFT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "LoyaltyEntryKind" AS ENUM ('EARN', 'REVERSE', 'ADJUST');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "LoyaltyCampaignStatus" AS ENUM ('DRAFT', 'SENDING', 'SENT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "LoyaltyRecipientStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "CompanyFeatures" ADD COLUMN IF NOT EXISTS "hasLoyaltyClub" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "LoyaltySettings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "spendPerPoint" INTEGER,
    "consentText" TEXT,
    "consentVersion" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltySettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LoyaltyMember" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "status" "LoyaltyMemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "joinedChannel" TEXT NOT NULL,
    "joinedByUserId" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "pointsBalance" INTEGER NOT NULL DEFAULT 0,
    "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
    "marketingConsentAt" TIMESTAMP(3),
    "marketingConsentVersion" INTEGER,
    "marketingConsentText" TEXT,
    "marketingRevokedAt" TIMESTAMP(3),
    "marketingRevokedVia" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LoyaltyEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" "LoyaltyEntryKind" NOT NULL,
    "points" INTEGER NOT NULL,
    "salesDocumentId" TEXT,
    "basisAmount" INTEGER,
    "spendPerPoint" INTEGER,
    "reason" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LoyaltyCampaign" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "productIds" TEXT[],
    "validUntil" TIMESTAMP(3),
    "segment" JSONB NOT NULL,
    "status" "LoyaltyCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "createdByUserId" TEXT,
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "LoyaltyCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LoyaltyCampaignRecipient" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" "LoyaltyRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "claimedAt" TIMESTAMP(3),
    "tokenHash" TEXT,
    "sentAt" TIMESTAMP(3),
    "error" TEXT,
    "unsubscribedAt" TIMESTAMP(3),

    CONSTRAINT "LoyaltyCampaignRecipient_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltySettings_companyId_key" ON "LoyaltySettings"("companyId");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyMember_contactId_key" ON "LoyaltyMember"("contactId");
CREATE INDEX IF NOT EXISTS "LoyaltyMember_companyId_status_idx" ON "LoyaltyMember"("companyId", "status");
CREATE INDEX IF NOT EXISTS "LoyaltyEntry_companyId_memberId_createdAt_idx" ON "LoyaltyEntry"("companyId", "memberId", "createdAt");
CREATE INDEX IF NOT EXISTS "LoyaltyEntry_companyId_salesDocumentId_idx" ON "LoyaltyEntry"("companyId", "salesDocumentId");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyEntry_memberId_salesDocumentId_kind_key" ON "LoyaltyEntry"("memberId", "salesDocumentId", "kind");
CREATE INDEX IF NOT EXISTS "LoyaltyCampaign_companyId_createdAt_idx" ON "LoyaltyCampaign"("companyId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyCampaignRecipient_tokenHash_key" ON "LoyaltyCampaignRecipient"("tokenHash");
CREATE INDEX IF NOT EXISTS "LoyaltyCampaignRecipient_companyId_campaignId_status_idx" ON "LoyaltyCampaignRecipient"("companyId", "campaignId", "status");
CREATE INDEX IF NOT EXISTS "LoyaltyCampaignRecipient_memberId_idx" ON "LoyaltyCampaignRecipient"("memberId");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyCampaignRecipient_campaignId_memberId_key" ON "LoyaltyCampaignRecipient"("campaignId", "memberId");

DO $$ BEGIN
  ALTER TABLE "LoyaltySettings" ADD CONSTRAINT "LoyaltySettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyMember" ADD CONSTRAINT "LoyaltyMember_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyMember" ADD CONSTRAINT "LoyaltyMember_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "LoyaltyMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyCampaign" ADD CONSTRAINT "LoyaltyCampaign_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyCampaignRecipient" ADD CONSTRAINT "LoyaltyCampaignRecipient_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyCampaignRecipient" ADD CONSTRAINT "LoyaltyCampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "LoyaltyCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LoyaltyCampaignRecipient" ADD CONSTRAINT "LoyaltyCampaignRecipient_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "LoyaltyMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
