-- Cobro con varios medios en caja: lo declarado por medio al cerrar el turno.
-- Aditiva e idempotente (columna nullable, sin datos que migrar).
ALTER TABLE "CashShift" ADD COLUMN IF NOT EXISTS "declaredTenders" JSONB;
