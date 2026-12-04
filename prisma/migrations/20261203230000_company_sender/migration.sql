ALTER TABLE "CompanySettings"
  ADD COLUMN IF NOT EXISTS "companySenderEmail" TEXT,
  ADD COLUMN IF NOT EXISTS "companySenderChallengeCredential" TEXT;
