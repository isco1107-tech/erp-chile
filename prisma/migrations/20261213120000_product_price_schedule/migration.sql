-- Cambios de precio de lista programados para un día (Inventario).
-- Aditiva e idempotente (CLAUDE.md §5): un enum y una tabla nuevos.

DO $$ BEGIN
  CREATE TYPE "PriceScheduleStatus" AS ENUM ('PENDING', 'APPLIED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ProductPriceSchedule" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "netPrice" INTEGER NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "status" "PriceScheduleStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT,
    "appliedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductPriceSchedule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProductPriceSchedule_companyId_productId_status_idx" ON "ProductPriceSchedule"("companyId", "productId", "status");
CREATE INDEX IF NOT EXISTS "ProductPriceSchedule_status_effectiveAt_idx" ON "ProductPriceSchedule"("status", "effectiveAt");

DO $$ BEGIN
  ALTER TABLE "ProductPriceSchedule" ADD CONSTRAINT "ProductPriceSchedule_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProductPriceSchedule" ADD CONSTRAINT "ProductPriceSchedule_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProductPriceSchedule" ADD CONSTRAINT "ProductPriceSchedule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
