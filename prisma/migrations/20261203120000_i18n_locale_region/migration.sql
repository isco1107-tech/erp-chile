-- Idioma y zona horaria de la empresa (todo lo existente sigue en español / Santiago).
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'es';
ALTER TABLE "CompanySettings" ADD COLUMN IF NOT EXISTS "timeZone" TEXT NOT NULL DEFAULT 'America/Santiago';

-- Idioma personal (null = el de la empresa).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "locale" TEXT;

-- Dirección completa de la empresa y su lugar de Google Places.
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "region" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "postalCode" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "googlePlaceId" TEXT;
