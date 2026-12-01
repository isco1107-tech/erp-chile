-- Socios y Cobros: informe mensual automático. Aditiva e idempotente.
ALTER TABLE "BillingSettings" ADD COLUMN IF NOT EXISTS "monthlyReportEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "BillingSettings" ADD COLUMN IF NOT EXISTS "lastMonthlyReport" TEXT;
