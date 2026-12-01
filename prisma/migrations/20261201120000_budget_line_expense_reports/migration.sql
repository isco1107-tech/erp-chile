-- Presupuesto versus gasto real. Aditiva e idempotente (la base es la de
-- producción compartida): solo columnas nullable, índices y llaves foráneas con
-- ON DELETE SET NULL.
--
-- Una rendición reembolsada se puede cargar a una línea de presupuesto (las
-- rendiciones no generan `Payment`).
ALTER TABLE "ExpenseReport" ADD COLUMN IF NOT EXISTS "budgetLineId" TEXT;

CREATE INDEX IF NOT EXISTS "ExpenseReport_companyId_budgetLineId_idx" ON "ExpenseReport"("companyId", "budgetLineId");

DO $$ BEGIN
  ALTER TABLE "ExpenseReport" ADD CONSTRAINT "ExpenseReport_budgetLineId_fkey" FOREIGN KEY ("budgetLineId") REFERENCES "BudgetLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enlace de una reversa con su pago original (cheque protestado o anulado),
-- para cargar ambos juntos a una línea de presupuesto.
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "reversalOfId" TEXT;

CREATE INDEX IF NOT EXISTS "Payment_reversalOfId_idx" ON "Payment"("reversalOfId");

DO $$ BEGIN
  ALTER TABLE "Payment" ADD CONSTRAINT "Payment_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
