-- Ficha de identidad por país (aditiva e idempotente; todo nullable).
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "taxIdType" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "residenceCountry" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "documentType" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "documentNumber" TEXT;
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "documentType" TEXT;
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "residenceCountry" TEXT;
