-- Fiado en caja: en qué turno entró cada parte del cobro de una venta de caja,
-- en qué turno se cobró una deuda y la clave de reintento de ese cobro.
-- Aditiva e idempotente: tres columnas nullable, sin datos que migrar.
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "cashShiftId" TEXT;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "collectedAtShiftId" TEXT;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE INDEX IF NOT EXISTS "Payment_cashShiftId_idx" ON "Payment"("cashShiftId");
CREATE INDEX IF NOT EXISTS "Payment_collectedAtShiftId_idx" ON "Payment"("collectedAtShiftId");
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_companyId_idempotencyKey_key" ON "Payment"("companyId", "idempotencyKey");

DO $$ BEGIN
  ALTER TABLE "Payment" ADD CONSTRAINT "Payment_cashShiftId_fkey" FOREIGN KEY ("cashShiftId") REFERENCES "CashShift"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Payment" ADD CONSTRAINT "Payment_collectedAtShiftId_fkey" FOREIGN KEY ("collectedAtShiftId") REFERENCES "CashShift"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
