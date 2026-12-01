-- Cierre contable mensual.
-- 1) El F29 guarda la base y la tasa de PPM con que se calculó, y puede
--    quedar congelado al cerrar el período contable del mes.
ALTER TABLE "TaxPeriod" ADD COLUMN IF NOT EXISTS "netSales" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "TaxPeriod" ADD COLUMN IF NOT EXISTS "ppmRateBasisPoints" INTEGER;
ALTER TABLE "TaxPeriod" ADD COLUMN IF NOT EXISTS "frozenAt" TIMESTAMP(3);

-- 2) La base rechaza todo asiento nuevo (o la contabilización de un borrador)
--    en un período que no esté OPEN. `FOR SHARE` sobre la fila del período
--    serializa contra el cierre, que la toma con `FOR UPDATE`: un asiento que
--    entra mientras se cierra el mes espera y luego ve el período cerrado.
CREATE OR REPLACE FUNCTION accounting_check_period_open() RETURNS trigger AS $$
DECLARE
  period_status "AccountingPeriodStatus";
  period_year INTEGER;
  period_month INTEGER;
BEGIN
  -- En UPDATE solo importa contabilizar un borrador o moverlo de período.
  IF TG_OP = 'UPDATE'
     AND NOT (OLD."status" = 'DRAFT' AND NEW."status" = 'POSTED')
     AND NEW."periodId" IS NOT DISTINCT FROM OLD."periodId" THEN
    RETURN NEW;
  END IF;

  SELECT "status", "year", "month" INTO period_status, period_year, period_month
    FROM "AccountingPeriod" WHERE "id" = NEW."periodId" FOR SHARE;

  IF period_status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'El período contable %/% está cerrado: no admite nuevos asientos', period_month, period_year;
  END IF;
  -- Los meses se cierran en orden: si uno posterior ya está cerrado, este también.
  IF EXISTS (
    SELECT 1 FROM "AccountingPeriod" p
     WHERE p."companyId" = NEW."companyId"
       AND p."status" <> 'OPEN'
       AND (p."year" * 12 + p."month") > (period_year * 12 + period_month)
  ) THEN
    RAISE EXCEPTION 'El período contable %/% ya quedó cerrado: no admite nuevos asientos', period_month, period_year;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_journal_entry_period_open" ON "JournalEntry";
CREATE TRIGGER "trg_journal_entry_period_open"
  BEFORE INSERT OR UPDATE ON "JournalEntry"
  FOR EACH ROW EXECUTE FUNCTION accounting_check_period_open();
