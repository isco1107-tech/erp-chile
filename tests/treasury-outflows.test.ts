import { allocationProblem, outflowShapeProblem, unallocatedOf, type OutflowShape } from '@/lib/treasury/outflows';

const base: OutflowShape = { kind: 'EXPENSE', amount: 10000, method: 'TRANSFERENCIA', fromBankAccountId: 'b1', toBankAccountId: null, expenseAccountId: 'x1' };

describe('Egresos de Tesorería — forma', () => {
  it('acepta un pago a un tercero', () => {
    expect(outflowShapeProblem(base)).toBeNull();
  });
  it('exige un monto entero positivo', () => {
    expect(outflowShapeProblem({ ...base, amount: 0 })).toMatch(/mayor a 0/);
    expect(outflowShapeProblem({ ...base, amount: 10.5 })).toMatch(/entero/);
  });
  it('un pago a un tercero no lleva cuenta de destino propia', () => {
    expect(outflowShapeProblem({ ...base, toBankAccountId: 'b2' })).toMatch(/destino/);
  });
  it('un traspaso necesita destino propio distinto del origen', () => {
    const t: OutflowShape = { ...base, kind: 'TRANSFER', expenseAccountId: null, toBankAccountId: 'b2' };
    expect(outflowShapeProblem(t)).toBeNull();
    expect(outflowShapeProblem({ ...t, toBankAccountId: null })).toMatch(/cuenta propia/);
    expect(outflowShapeProblem({ ...t, toBankAccountId: 'b1' })).toMatch(/la misma/);
    expect(outflowShapeProblem({ ...t, fromBankAccountId: null })).toMatch(/salió/);
  });
  it('un depósito de efectivo sale de caja: no pide cuenta de origen', () => {
    expect(outflowShapeProblem({ ...base, kind: 'TRANSFER', method: 'EFECTIVO', fromBankAccountId: null, toBankAccountId: 'b2', expenseAccountId: null })).toBeNull();
  });
});

describe('Egresos de Tesorería — trazabilidad', () => {
  const remaining = new Map([['p1', 30000], ['p2', 5000]]);
  it('acepta asignaciones dentro del saldo de cada cobro y del monto del egreso', () => {
    expect(allocationProblem([{ billingPaymentId: 'p1', amount: 20000 }, { billingPaymentId: 'p2', amount: 5000 }], remaining, 25000)).toBeNull();
    expect(allocationProblem([], remaining, 100)).toBeNull();
  });
  it('rechaza pasarse del saldo de un cobro', () => {
    expect(allocationProblem([{ billingPaymentId: 'p2', amount: 5001 }], remaining, 99999)).toMatch(/saldo/);
  });
  it('rechaza pasarse del monto del egreso', () => {
    expect(allocationProblem([{ billingPaymentId: 'p1', amount: 20000 }, { billingPaymentId: 'p2', amount: 5000 }], remaining, 24999)).toMatch(/supera el monto/);
  });
  it('rechaza cobros repetidos, ajenos y montos inválidos', () => {
    expect(allocationProblem([{ billingPaymentId: 'p1', amount: 1 }, { billingPaymentId: 'p1', amount: 1 }], remaining, 10)).toMatch(/dos veces/);
    expect(allocationProblem([{ billingPaymentId: 'zzz', amount: 1 }], remaining, 10)).toMatch(/no existe/);
    expect(allocationProblem([{ billingPaymentId: 'p1', amount: 0 }], remaining, 10)).toMatch(/mayor a 0/);
    expect(allocationProblem([{ billingPaymentId: 'p1', amount: 1.5 }], remaining, 10)).toMatch(/entero/);
  });
  it('lo disponible de un pago nunca es negativo', () => {
    expect(unallocatedOf(100, 30)).toBe(70);
    expect(unallocatedOf(100, 130)).toBe(0);
  });
});
