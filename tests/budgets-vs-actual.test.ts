import { actualsByLine, budgetPeriodRange, executionPercent } from '@/modules/budgets/vs-actual';
import { assignSpendingSchema } from '@/modules/budgets/schema';
import { registerPaymentSchema } from '@/modules/treasury/schema';
import { expenseReimburseSchema } from '@/modules/expenses/schema';

describe('presupuesto versus gasto real', () => {
  it('suma pagos a proveedor y rendiciones, y descuenta las reversas', () => {
    const actuals = actualsByLine(
      [
        { budgetLineId: 'arriendo', type: 'EXPENSE', amount: 900_000, count: 2 },
        { budgetLineId: 'arriendo', type: 'INCOME', amount: 300_000, count: 1 },
        { budgetLineId: 'insumos', type: 'EXPENSE', amount: 50_000, count: 1 },
      ],
      [{ budgetLineId: 'insumos', amount: 12_500, count: 1 }]
    );
    expect(actuals.get('arriendo')).toEqual({ actualAmount: 600_000, movementCount: 3 });
    expect(actuals.get('insumos')).toEqual({ actualAmount: 62_500, movementCount: 2 });
    expect(actuals.get('sueldos')).toBeUndefined();
  });

  it('el porcentaje ejecutado no se inventa sin monto planificado y puede pasar de 100', () => {
    expect(executionPercent(0, 10_000)).toBeNull();
    expect(executionPercent(1_000_000, 1_250_000)).toBe(125);
    expect(executionPercent(3, 1)).toBe(33);
  });

  it('el período va de la medianoche de Santiago del inicio a la del día siguiente al término', () => {
    // Fechas del formulario: medianoche UTC del día elegido.
    const range = budgetPeriodRange(new Date('2026-01-01T00:00:00Z'), new Date('2026-12-31T00:00:00Z'));
    expect(range.gte.toISOString()).toBe('2026-01-01T03:00:00.000Z'); // verano: UTC-3
    expect(range.lt.toISOString()).toBe('2027-01-01T03:00:00.000Z');
    const winter = budgetPeriodRange(new Date('2026-06-01T00:00:00Z'), new Date('2026-06-30T00:00:00Z'));
    expect(winter.gte.toISOString()).toBe('2026-06-01T04:00:00.000Z'); // invierno: UTC-4
    expect(winter.lt.toISOString()).toBe('2026-07-01T04:00:00.000Z');
  });

  it('los formularios aceptan la línea como opcional', () => {
    expect(registerPaymentSchema.parse({ amount: 1000, paymentMethod: 'EFECTIVO' }).budgetLineId).toBeUndefined();
    expect(registerPaymentSchema.parse({ amount: 1000, paymentMethod: 'EFECTIVO', budgetLineId: 'l1' }).budgetLineId).toBe('l1');
    expect(expenseReimburseSchema.parse({ reference: 'TRF 1' }).budgetLineId).toBeUndefined();
    expect(assignSpendingSchema.safeParse({ kind: 'payment', id: 'p1', budgetLineId: '' }).success).toBe(false);
    expect(assignSpendingSchema.safeParse({ kind: 'cheque', id: 'p1', budgetLineId: 'l1' }).success).toBe(false);
  });
});
