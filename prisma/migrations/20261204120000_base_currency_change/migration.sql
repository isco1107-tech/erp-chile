-- Historial de cambios de moneda base: lo guardado antes de cada cambio queda en
-- la moneda anterior (se muestra congelado, sin convertir). Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS "BaseCurrencyChange" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changedByUserId" TEXT,
    "changedByEmail" TEXT,

    CONSTRAINT "BaseCurrencyChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BaseCurrencyChange_companyId_changedAt_idx" ON "BaseCurrencyChange"("companyId", "changedAt");
