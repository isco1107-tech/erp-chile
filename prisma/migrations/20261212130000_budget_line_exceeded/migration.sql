-- Aviso de línea de presupuesto sobreejecutada (disparador de automatizaciones).
-- Aditiva e idempotente (CLAUDE.md §5): un valor de enum y una columna nullable.

ALTER TYPE "WorkflowTriggerEvent" ADD VALUE IF NOT EXISTS 'BUDGET_LINE_EXCEEDED';

ALTER TABLE "BudgetLine" ADD COLUMN IF NOT EXISTS "exceededNotifiedAt" TIMESTAMP(3);
