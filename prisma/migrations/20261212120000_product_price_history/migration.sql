-- Historial de precios de lista y cola de etiquetas de góndola (Inventario).
-- Aditiva e idempotente (CLAUDE.md §5): solo una tabla nueva.

CREATE TABLE IF NOT EXISTS "ProductPriceChange" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "previousNetPrice" INTEGER NOT NULL,
    "netPrice" INTEGER NOT NULL,
    "previousGrossPrice" INTEGER NOT NULL,
    "grossPrice" INTEGER NOT NULL,
    "userId" TEXT,
    "labelPrintedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductPriceChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProductPriceChange_companyId_productId_createdAt_idx" ON "ProductPriceChange"("companyId", "productId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProductPriceChange_companyId_labelPrintedAt_idx" ON "ProductPriceChange"("companyId", "labelPrintedAt");

DO $$ BEGIN
  ALTER TABLE "ProductPriceChange" ADD CONSTRAINT "ProductPriceChange_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProductPriceChange" ADD CONSTRAINT "ProductPriceChange_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProductPriceChange" ADD CONSTRAINT "ProductPriceChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
