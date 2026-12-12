import { prisma } from '@/lib/prisma';
import { captureException } from '@/lib/observability';
import { emitWorkflowEvent } from '@/lib/workflows/engine';
import { budgetLineAlert, executionPercent } from '../vs-actual';
import { lineActuals } from './budgets.service';

/**
 * Revisa si las líneas tocadas por un pago, una rendición o una carga desde el
 * panel quedaron sobreejecutadas y emite `BUDGET_LINE_EXCEEDED` UNA vez por
 * línea. La marca `exceededNotifiedAt` se reclama con un `updateMany`
 * condicionado, así dos pagos simultáneos no avisan dos veces.
 *
 * Se llama DESPUÉS de que la operación que movió el gasto ya confirmó (como
 * todo `emitWorkflowEvent`) y nunca lanza: un aviso fallido no deshace un pago.
 */
export async function checkBudgetLinesExceeded(companyId: string, lineIds: ReadonlyArray<string | null | undefined>): Promise<void> {
  const ids = [...new Set(lineIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;
  try {
    const [lines, actuals] = await Promise.all([
      prisma.budgetLine.findMany({
        where: { companyId, id: { in: ids } },
        select: { id: true, category: true, plannedAmount: true, exceededNotifiedAt: true, budget: { select: { id: true, name: true } } },
      }),
      lineActuals(companyId, ids),
    ]);
    for (const line of lines) {
      const actualAmount = actuals.get(line.id)?.actualAmount ?? 0;
      const decision = budgetLineAlert(line.plannedAmount, actualAmount, line.exceededNotifiedAt !== null);
      if (decision === 'RESET') {
        await prisma.budgetLine.updateMany({ where: { id: line.id, companyId, exceededNotifiedAt: { not: null } }, data: { exceededNotifiedAt: null } });
        continue;
      }
      if (decision !== 'NOTIFY') continue;
      const claimed = await prisma.budgetLine.updateMany({
        where: { id: line.id, companyId, exceededNotifiedAt: null },
        data: { exceededNotifiedAt: new Date() },
      });
      if (claimed.count !== 1) continue;
      await emitWorkflowEvent(companyId, 'BUDGET_LINE_EXCEEDED', {
        budgetId: line.budget.id,
        budgetName: line.budget.name,
        budgetLineId: line.id,
        category: line.category,
        plannedAmount: line.plannedAmount,
        actualAmount,
        overAmount: actualAmount - line.plannedAmount,
        executionPercent: executionPercent(line.plannedAmount, actualAmount) ?? 0,
      });
    }
  } catch (error) {
    captureException(error, { module: 'presupuestos', companyId, extra: { action: 'checkBudgetLinesExceeded' } });
  }
}
