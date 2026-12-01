import {
  importMarker,
  parsePaymentMethod,
  planPaymentImport,
  rowsFromMarkers,
  type OpenCharge,
  type PeopleIndex,
} from '@/lib/member-billing/import-payments';

const people = (): PeopleIndex => ({
  byRut: new Map([['123456785', 'p1']]),
  byEmail: new Map([['pedro@x.cl', 'p2']]),
  byName: new Map([['ana pérez'.normalize('NFD').replace(/[̀-ͯ]/g, ''), ['p3']], ['juan lopez', ['p4', 'p5']]]),
  names: new Map([['p1', 'María'], ['p2', 'Pedro'], ['p3', 'Ana Pérez'], ['p4', 'Juan López'], ['p5', 'Juan López']]),
});
const charge = (id: string, personId: string, dueIso: string, amount: number, paidAmount = 0): OpenCharge => ({ id, personId, dueIso, amount, paidAmount });
const charges = (list: OpenCharge[]) => {
  const m = new Map<string, OpenCharge[]>();
  for (const c of list) m.set(c.personId, [...(m.get(c.personId) ?? []), c]);
  return m;
};

describe('Socios y Cobros — importar pagos', () => {
  it('lee el medio de pago como se escribe en una planilla', () => {
    expect(parsePaymentMethod('')).toBe('TRANSFERENCIA');
    expect(parsePaymentMethod('Transferencia')).toBe('TRANSFERENCIA');
    expect(parsePaymentMethod('Depósito')).toBe('TRANSFERENCIA');
    expect(parsePaymentMethod('Efectivo')).toBe('EFECTIVO');
    expect(parsePaymentMethod('Tarjeta de débito')).toBe('TARJETA_DEBITO');
    expect(parsePaymentMethod('Crédito')).toBe('TARJETA_CREDITO');
    expect(parsePaymentMethod('Cheque')).toBe('CHEQUE');
    expect(parsePaymentMethod('trueque')).toBeNull();
  });

  it('aplica el pago al cobro más antiguo y reparte un pago grande entre varios', () => {
    const plan = planPaymentImport(
      [{ rut: '12.345.678-5', paidOn: '10-02-2027', amount: '50.000' }],
      people(),
      charges([charge('c2', 'p1', '2027-02-05', 35000), charge('c1', 'p1', '2027-01-05', 35000)]),
    );
    expect(plan.toImport).toBe(1);
    const apps = plan.rows[0]!.applications;
    expect(apps.map((a) => [a.chargeId, a.amount, a.paidBefore])).toEqual([['c1', 35000, 0], ['c2', 15000, 0]]);
    expect(plan.total).toBe(50000);
    expect(plan.chargesTouched).toBe(2);
  });

  it('respeta lo ya pagado y aplica los pagos de una persona en orden de fecha', () => {
    const plan = planPaymentImport(
      [
        { rut: '12.345.678-5', paidOn: '20-01-2027', amount: '10000' },
        { rut: '12.345.678-5', paidOn: '10-01-2027', amount: '30000' },
      ],
      people(),
      charges([charge('c1', 'p1', '2027-01-05', 35000, 5000), charge('c2', 'p1', '2027-02-05', 35000)]),
    );
    // El del 10-01 (fila 3) va primero: salda lo que falta de c1 (30.000); el del 20-01 va a c2.
    expect(plan.rows[1]!.applications).toMatchObject([{ chargeId: 'c1', amount: 30000, paidBefore: 5000 }]);
    expect(plan.rows[0]!.applications).toMatchObject([{ chargeId: 'c2', amount: 10000, paidBefore: 0 }]);
  });

  it('rechaza un pago que supera lo que la persona debe, sin tocar sus otros pagos', () => {
    const plan = planPaymentImport(
      [{ rut: '12.345.678-5', paidOn: '10-01-2027', amount: '100000' }, { rut: '12.345.678-5', paidOn: '11-01-2027', amount: '35000' }],
      people(),
      charges([charge('c1', 'p1', '2027-01-05', 35000)]),
    );
    expect(plan.rows[0]!.status).toBe('ERROR');
    expect(plan.rows[0]!.messages.join(' ')).toMatch(/supera lo que debe/);
    expect(plan.rows[1]!.status).toBe('OK');
  });

  it('explica que no hay cobros cuando la persona no tiene nada pendiente', () => {
    const plan = planPaymentImport([{ rut: '12.345.678-5', paidOn: '10-01-2027', amount: '1000' }], people(), charges([]));
    expect(plan.rows[0]!.status).toBe('ERROR');
    expect(plan.rows[0]!.messages.join(' ')).toMatch(/No tiene cobros pendientes/);
  });

  it('reconoce a la persona por RUT, correo o nombre, y no adivina cuando hay dudas', () => {
    const open = charges([charge('a', 'p1', '2027-01-05', 9000), charge('b', 'p2', '2027-01-05', 9000), charge('c', 'p3', '2027-01-05', 9000)]);
    const plan = planPaymentImport(
      [
        { rut: '12.345.678-5', paidOn: '10-01-2027', amount: '1000' },
        { email: 'PEDRO@x.cl', paidOn: '10-01-2027', amount: '1000' },
        { name: 'Ana  Pérez', paidOn: '10-01-2027', amount: '1000' },
        { name: 'Juan López', paidOn: '10-01-2027', amount: '1000' },
        { name: 'Nadie', paidOn: '10-01-2027', amount: '1000' },
        { paidOn: '10-01-2027', amount: '1000' },
        { rut: '11.111.111-1', paidOn: '10-01-2027', amount: '1000' },
      ],
      people(),
      open,
    );
    expect(plan.rows.map((r) => r.status)).toEqual(['OK', 'OK', 'OK', 'ERROR', 'ERROR', 'ERROR', 'ERROR']);
    expect(plan.rows[3]!.messages.join(' ')).toMatch(/2 personas/);
  });

  it('valida monto, fecha futura y medio', () => {
    const open = charges([charge('a', 'p1', '2027-01-05', 99999)]);
    const plan = planPaymentImport(
      [
        { rut: '12.345.678-5', paidOn: '10-01-2027', amount: '12,5' },
        { rut: '12.345.678-5', paidOn: '31-02-2027', amount: '1000' },
        { rut: '12.345.678-5', paidOn: '10-12-2030', amount: '1000' },
        { rut: '12.345.678-5', paidOn: '10-01-2027', amount: '1000', method: 'trueque' },
      ],
      people(),
      open,
      new Set(),
      2,
      '2027-06-01',
    );
    expect(plan.rows.every((r) => r.status === 'ERROR')).toBe(true);
    expect(plan.rows[2]!.messages.join(' ')).toMatch(/futura/);
  });

  it('omite las filas ya importadas desde el mismo archivo y conserva el N° de fila real', () => {
    const markers = [`Importado ${importMarker('ab12cd34', 0, 5)}`, `${importMarker('ab12cd34', 1, 6)}`, null];
    expect([...rowsFromMarkers(markers, 'ab12cd34', 0)]).toEqual([5]);
    const plan = planPaymentImport(
      [{ rut: '12.345.678-5', paidOn: '10-01-2027', amount: '1000' }, { rut: '12.345.678-5', paidOn: '11-01-2027', amount: '1000' }],
      people(),
      charges([charge('a', 'p1', '2027-01-05', 99999)]),
      new Set([5]),
      2,
      '9999-12-31',
      [5, 9],
    );
    expect(plan.rows.map((r) => [r.row, r.status])).toEqual([[5, 'SKIP'], [9, 'OK']]);
    expect(plan.skipped).toBe(1);
  });
});
