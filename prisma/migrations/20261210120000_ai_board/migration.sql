-- Directorio IA (`hasAiBoard`): sesiones de los gerentes virtuales y sus intervenciones.
-- Aditiva e idempotente (CLAUDE.md §5).

DO $$ BEGIN
  CREATE TYPE "BoardSessionStatus" AS ENUM ('RUNNING', 'COMPLETED', 'STOPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "CompanyFeatures" ADD COLUMN IF NOT EXISTS "hasAiBoard" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "BoardSession" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "members" TEXT[],
    "rounds" INTEGER NOT NULL,
    "status" "BoardSessionStatus" NOT NULL DEFAULT 'RUNNING',
    "nextTurn" INTEGER NOT NULL DEFAULT 0,
    "turnClaimedAt" TIMESTAMP(3),
    "briefings" JSONB NOT NULL,
    "minutes" JSONB,
    "lastError" TEXT,
    "provider" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "BoardSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BoardMessage" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "turn" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "member" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BoardMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BoardSession_companyId_createdAt_idx" ON "BoardSession"("companyId", "createdAt");
CREATE INDEX IF NOT EXISTS "BoardSession_createdByUserId_idx" ON "BoardSession"("createdByUserId");
CREATE INDEX IF NOT EXISTS "BoardMessage_companyId_sessionId_idx" ON "BoardMessage"("companyId", "sessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "BoardMessage_sessionId_turn_key" ON "BoardMessage"("sessionId", "turn");

DO $$ BEGIN
  ALTER TABLE "BoardSession" ADD CONSTRAINT "BoardSession_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BoardSession" ADD CONSTRAINT "BoardSession_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BoardMessage" ADD CONSTRAINT "BoardMessage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BoardMessage" ADD CONSTRAINT "BoardMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BoardSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
