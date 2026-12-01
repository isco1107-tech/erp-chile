-- Multimoneda (dentro de Tesorería): interruptor propio, apagado por defecto.
ALTER TABLE "CompanyFeatures" ADD COLUMN IF NOT EXISTS "hasMultiCurrency" BOOLEAN NOT NULL DEFAULT false;

-- País, moneda base e impuesto de cada empresa (todo lo existente sigue siendo Chile / CLP / IVA 19%).
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "countryCode" TEXT NOT NULL DEFAULT 'CL';
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "baseCurrency" TEXT NOT NULL DEFAULT 'CLP';
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "taxName" TEXT NOT NULL DEFAULT 'IVA';
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "taxRateBps" INTEGER NOT NULL DEFAULT 1900;

-- Documentos de venta y pagos en una moneda distinta de la base (los montos de siempre quedan en la base).
ALTER TABLE "SalesDocument" ADD COLUMN IF NOT EXISTS "currency" TEXT;
ALTER TABLE "SalesDocument" ADD COLUMN IF NOT EXISTS "exchangeRate" DOUBLE PRECISION;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "currency" TEXT;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "foreignAmount" INTEGER;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "exchangeRate" DOUBLE PRECISION;

-- Tipos de cambio publicados (referencia global, una fila por moneda).
CREATE TABLE IF NOT EXISTS "ExchangeRateSnapshot" (
    "currency" TEXT NOT NULL,
    "perUsd" DOUBLE PRECISION NOT NULL,
    "providerUpdatedAt" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRateSnapshot_pkey" PRIMARY KEY ("currency")
);

-- Tipo de cambio fijado a mano por una empresa (moneda base por unidad).
CREATE TABLE IF NOT EXISTS "CompanyExchangeRate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "ratePerUnit" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyExchangeRate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CompanyExchangeRate_companyId_currency_key" ON "CompanyExchangeRate"("companyId", "currency");

DO $$ BEGIN
    ALTER TABLE "CompanyExchangeRate" ADD CONSTRAINT "CompanyExchangeRate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
