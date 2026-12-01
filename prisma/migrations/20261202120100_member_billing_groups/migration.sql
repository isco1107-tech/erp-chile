-- Socios y Cobros: grupos de personas. Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS "BillingGroup" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BillingGroup_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BillingGroup_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BillingGroup_companyId_name_key" ON "BillingGroup"("companyId", "name");

ALTER TABLE "BillingPerson" ADD COLUMN IF NOT EXISTS "groupId" TEXT;
CREATE INDEX IF NOT EXISTS "BillingPerson_companyId_groupId_idx" ON "BillingPerson"("companyId", "groupId");
DO $$ BEGIN
  ALTER TABLE "BillingPerson" ADD CONSTRAINT "BillingPerson_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "BillingGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
