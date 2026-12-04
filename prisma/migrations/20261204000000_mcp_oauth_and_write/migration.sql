-- Conector de IA: inicio de sesión OAuth y permiso (apagado por defecto) para que una IA cree registros.
-- Aditiva e idempotente.
-- AlterTable
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "mcpWriteEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE IF NOT EXISTS "McpOAuthClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "redirectUris" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpOAuthClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "McpOAuthGrant" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "canWrite" BOOLEAN NOT NULL DEFAULT false,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "codeHash" TEXT,
    "codeExpiresAt" TIMESTAMP(3),
    "accessTokenHash" TEXT,
    "accessExpiresAt" TIMESTAMP(3),
    "refreshTokenHash" TEXT,
    "previousRefreshTokenHash" TEXT,
    "refreshExpiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "McpOAuthGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthGrant_codeHash_key" ON "McpOAuthGrant"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthGrant_accessTokenHash_key" ON "McpOAuthGrant"("accessTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthGrant_refreshTokenHash_key" ON "McpOAuthGrant"("refreshTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "McpOAuthGrant_previousRefreshTokenHash_key" ON "McpOAuthGrant"("previousRefreshTokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "McpOAuthGrant_companyId_userId_idx" ON "McpOAuthGrant"("companyId", "userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "McpOAuthGrant_clientId_idx" ON "McpOAuthGrant"("clientId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "McpOAuthGrant" ADD CONSTRAINT "McpOAuthGrant_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "McpOAuthGrant" ADD CONSTRAINT "McpOAuthGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "McpOAuthGrant" ADD CONSTRAINT "McpOAuthGrant_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "McpOAuthClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

