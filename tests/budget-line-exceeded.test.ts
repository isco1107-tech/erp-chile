/**
 * Aviso de línea de presupuesto sobreejecutada (`BUDGET_LINE_EXCEEDED`).
 *
 * Reglas que estos tests protegen:
 *  - avisa la primera vez que el gasto real pasa lo planificado, no al igualarlo;
 *  - avisa UNA vez: la marca se reclama con un updateMany condicionado (dos pagos a la vez no avisan dos veces);
 *  - al volver bajo lo planificado se rearma el aviso;
 *  - nunca lanza: un aviso fallido no deshace el pago que lo provocó;
 *  - se llama después de cada pago, rendición y carga a una línea.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prisma } from '@/lib/prisma';
import { budgetLineAlert } from '@/modules/budgets/vs-actual';
import { WORKFLOW_TRIGGER_DEFINITIONS } from '@/lib/workflows/types';
import * as engine from '@/lib/workflows/engine';
import { checkBudgetLinesExceeded } from '@/modules/budgets/services/budget-alerts.service';

describe('budgetLineAlert', () => {
  it('avisa al pasar lo planificado, no al igualarlo', () => {
    expect(budgetLineAlert(1000, 1001, false)).toBe('NOTIFY');
    expect(budgetLineAlert(1000, 1000, false)).toBe('NONE');
  });

  it('no repite el aviso mientras siga pasada', () => {
    expect(budgetLineAlert(1000, 1500, true)).toBe('NONE');
  });

  it('rearma el aviso al volver bajo lo planificado', () => {
    expect(budgetLineAlert(1000, 900, true)).toBe('RESET');
  });

  it('una línea sin monto planificado nunca avisa', () => {
    expect(budgetLineAlert(0, 5000, false)).toBe('NONE');
  });
});

describe('checkBudgetLinesExceeded', () => {
  let emit: jest.SpyInstance;
  let claim: jest.SpyInstance;

  function setup(line: { plannedAmount: number; exceededNotifiedAt: Date | null }, paid: number, claimed = 1) {
    jest.spyOn(prisma.budgetLine, 'findMany').mockResolvedValue([
      { id: 'line-1', category: 'Marketing', budget: { id: 'b-1', name: 'Plan 2027' }, ...line },
    ] as never);
    jest.spyOn(prisma.payment, 'groupBy').mockResolvedValue([
      { budgetLineId: 'line-1', type: 'EXPENSE', _sum: { amount: paid }, _count: { _all: 1 } },
    ] as never);
    jest.spyOn(prisma.expenseReport, 'groupBy').mockResolvedValue([] as never);
    claim = jest.spyOn(prisma.budgetLine, 'updateMany').mockResolvedValue({ count: claimed });
  }

  beforeEach(() => {
    jest.restoreAllMocks();
    emit = jest.spyOn(engine, 'emitWorkflowEvent').mockResolvedValue(undefined);
  });

  it('reclama la marca y emite el evento con el exceso', async () => {
    setup({ plannedAmount: 100_000, exceededNotifiedAt: null }, 120_000);
    await checkBudgetLinesExceeded('company-a', ['line-1', 'line-1', null]);
    expect(claim.mock.calls[0]![0]).toEqual({
      where: { id: 'line-1', companyId: 'company-a', exceededNotifiedAt: null },
      data: { exceededNotifiedAt: expect.any(Date) },
    });
    expect(emit).toHaveBeenCalledWith('company-a', 'BUDGET_LINE_EXCEEDED', {
      budgetId: 'b-1',
      budgetName: 'Plan 2027',
      budgetLineId: 'line-1',
      category: 'Marketing',
      plannedAmount: 100_000,
      actualAmount: 120_000,
      overAmount: 20_000,
      executionPercent: 120,
    });
  });

  it('si otro proceso ya reclamó la marca, no avisa de nuevo', async () => {
    setup({ plannedAmount: 100_000, exceededNotifiedAt: null }, 120_000, 0);
    await checkBudgetLinesExceeded('company-a', ['line-1']);
    expect(emit).not.toHaveBeenCalled();
  });

  it('al volver bajo lo planificado limpia la marca sin avisar', async () => {
    setup({ plannedAmount: 100_000, exceededNotifiedAt: new Date() }, 80_000);
    await checkBudgetLinesExceeded('company-a', ['line-1']);
    expect(claim.mock.calls[0]![0]).toEqual({
      where: { id: 'line-1', companyId: 'company-a', exceededNotifiedAt: { not: null } },
      data: { exceededNotifiedAt: null },
    });
    expect(emit).not.toHaveBeenCalled();
  });

  it('nunca lanza aunque la base falle', async () => {
    jest.spyOn(prisma.budgetLine, 'findMany').mockRejectedValue(new Error('caída'));
    jest.spyOn(prisma.payment, 'groupBy').mockResolvedValue([] as never);
    jest.spyOn(prisma.expenseReport, 'groupBy').mockResolvedValue([] as never);
    await expect(checkBudgetLinesExceeded('company-a', ['line-1'])).resolves.toBeUndefined();
  });

  it('sin líneas no consulta', async () => {
    const findMany = jest.spyOn(prisma.budgetLine, 'findMany');
    await checkBudgetLinesExceeded('company-a', [undefined, null]);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('integración', () => {
  it('el disparador existe en el catálogo de automatizaciones con sus campos', () => {
    const definition = WORKFLOW_TRIGGER_DEFINITIONS.BUDGET_LINE_EXCEEDED;
    expect(definition.fields.map((field) => field.field)).toEqual(
      expect.arrayContaining(['budgetName', 'category', 'plannedAmount', 'actualAmount', 'overAmount', 'executionPercent'])
    );
  });

  it.each([
    'src/modules/treasury/actions/treasury.actions.ts',
    'src/modules/expenses/actions/expenses.actions.ts',
    'src/modules/budgets/actions/budgets.actions.ts',
  ])('%s revisa la línea después de mover el gasto', (file) => {
    expect(readFileSync(join(process.cwd(), file), 'utf8')).toContain('checkBudgetLinesExceeded(session.companyId');
  });
});
