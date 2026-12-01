import {
  addPeriods,
  buildBillingReport,
  cutoffFor,
  parseGroupParam,
  parsePeriod,
  periodEnd,
  periodLabel,
  previousPeriod,
  reportWindow,
  type ReportCharge,
  type ReportInput,
  type ReportPayment,
  type ReportPerson,
  type ReportSubscription,
} from '@/lib/member-billing/report';

const person = (id: string, over: Partial<ReportPerson> = {}): ReportPerson => ({ id, name: id.toUpperCase(), rut: null, email: null, phone: null, isActive: true, createdIso: '2026-01-10', groupId: null, groupName: null, ...over });
const charge = (id: string, personId: string, dueIso: string, amount: number, over: Partial<ReportCharge> = {}): ReportCharge => ({
  id,
  personId,
  subscriptionId: null,
  concept: 'Mensualidad',
  installmentNo: null,
  installmentCount: null,
  amount,
  paidAmount: 0,
  dueIso,
  cancelledIso: null,
  ...over,
});
const pay = (chargeId: string, personId: string, paidOnIso: string, amount: number, method = 'TRANSFERENCIA'): ReportPayment => ({ chargeId, personId, amount, method, paidOnIso });
const sub = (id: string, personId: string, startsOnIso: string, amount: number, over: Partial<ReportSubscription> = {}): ReportSubscription => ({
  id,
  personId,
  amount,
  startsOnIso,
  endsOnIso: null,
  dayOfMonth: Number(startsOnIso.slice(8, 10)),
  isActive: true,
  personActive: true,
  ...over,
});
const build = (over: Partial<ReportInput>) => buildBillingReport({ period: '2026-11', todayIso: '2026-12-01', people: [], charges: [], payments: [], subscriptions: [], ...over });

describe('Socios y Cobros — períodos', () => {
  it('suma meses cruzando el año y da el último día del mes', () => {
    expect(addPeriods('2026-11', 2)).toBe('2027-01');
    expect(addPeriods('2026-01', -1)).toBe('2025-12');
    expect(periodEnd('2028-02')).toBe('2028-02-29');
    expect(periodEnd('2026-11')).toBe('2026-11-30');
    expect(periodLabel('2026-11')).toBe('noviembre de 2026');
  });

  it('el informe automático del día 1 cubre el mes anterior', () => {
    expect(previousPeriod('2026-12-01')).toBe('2026-11');
    expect(previousPeriod('2027-01-01')).toBe('2026-12');
  });

  it('un período inválido o futuro cae al mes en curso', () => {
    expect(parsePeriod('2026-10', '2026-12-01')).toBe('2026-10');
    expect(parsePeriod('2027-01', '2026-12-01')).toBe('2026-12');
    expect(parsePeriod('2026-13', '2026-12-01')).toBe('2026-12');
    expect(parsePeriod(null, '2026-12-01')).toBe('2026-12');
  });

  it('el corte es fin de mes, u hoy si el mes está en curso', () => {
    expect(cutoffFor('2026-11', '2026-12-01')).toBe('2026-11-30');
    expect(cutoffFor('2026-12', '2026-12-15')).toBe('2026-12-15');
    expect(reportWindow('2026-11', '2026-12-01')).toEqual({ windowStartIso: '2025-12-01', cutoffIso: '2026-11-30' });
  });
});

describe('Socios y Cobros — informe mensual', () => {
  it('emitido, cobrado y tasa de cobranza del mes', () => {
    const r = build({
      people: [person('a'), person('b')],
      charges: [
        charge('c1', 'a', '2026-11-05', 30_000, { paidAmount: 30_000 }),
        charge('c2', 'b', '2026-11-05', 30_000, { paidAmount: 10_000 }),
      ],
      payments: [pay('c1', 'a', '2026-11-04', 30_000), pay('c2', 'b', '2026-11-20', 10_000, 'EFECTIVO')],
    });
    expect(r.summary.billed).toBe(60_000);
    expect(r.summary.collected).toBe(40_000);
    expect(r.summary.collectedOfBilled).toBe(40_000);
    expect(r.summary.collectionRate).toBe(66.7);
    expect(r.byMethod).toEqual([
      { method: 'TRANSFERENCIA', amount: 30_000, payments: 1 },
      { method: 'EFECTIVO', amount: 10_000, payments: 1 },
    ]);
    expect(r.inProgress).toBe(false);
  });

  it('sin vencimientos en el mes la tasa no se inventa', () => {
    const r = build({ people: [person('a')] });
    expect(r.summary.billed).toBe(0);
    expect(r.summary.collectionRate).toBeNull();
  });

  it('lo pagado DESPUÉS del corte no cambia el informe del mes', () => {
    const r = build({
      people: [person('a')],
      charges: [charge('c1', 'a', '2026-11-05', 30_000, { paidAmount: 30_000 })],
      payments: [pay('c1', 'a', '2026-12-01', 30_000)],
    });
    expect(r.summary.collected).toBe(0);
    expect(r.summary.collectedOfBilled).toBe(0);
    expect(r.summary.overdue).toBe(30_000);
    expect(r.debtors).toHaveLength(1);
    expect(r.debtors[0]).toMatchObject({ personId: 'a', overdue: 30_000, daysLate: 25, oldestDueIso: '2026-11-05' });
  });

  it('separa pagos de deuda anterior y pagos adelantados', () => {
    const r = build({
      people: [person('a')],
      charges: [
        charge('old', 'a', '2026-09-05', 20_000, { paidAmount: 20_000 }),
        charge('now', 'a', '2026-11-05', 20_000, { paidAmount: 20_000 }),
        charge('next', 'a', '2026-12-05', 20_000, { paidAmount: 20_000 }),
      ],
      payments: [pay('old', 'a', '2026-11-02', 20_000), pay('now', 'a', '2026-11-02', 20_000), pay('next', 'a', '2026-11-02', 20_000)],
    });
    expect(r.summary.collected).toBe(60_000);
    expect(r.summary.recoveredFromPrevious).toBe(20_000);
    expect(r.summary.collectedInAdvance).toBe(20_000);
    expect(r.summary.collectedOfBilled).toBe(20_000);
  });

  it('un cobro anulado no cuenta como emitido ni como deuda, pero se informa aparte', () => {
    const r = build({
      people: [person('a')],
      charges: [charge('c1', 'a', '2026-11-05', 30_000, { cancelledIso: '2026-11-10' }), charge('c2', 'a', '2026-10-05', 15_000, { cancelledIso: '2026-12-01' })],
    });
    expect(r.summary.billed).toBe(0);
    expect(r.summary.cancelled).toBe(30_000);
    expect(r.summary.cancelledCharges).toBe(1);
    // Anulado DESPUÉS del corte: al 30-11 todavía se debía.
    expect(r.summary.overdue).toBe(15_000);
  });

  it('antigüedad de la deuda por tramos al corte', () => {
    const r = build({
      people: [person('a'), person('b')],
      charges: [
        charge('c1', 'a', '2026-11-20', 10_000), // 10 días
        charge('c2', 'a', '2026-10-15', 10_000), // 46 días
        charge('c3', 'b', '2026-08-01', 10_000, { paidAmount: 4_000 }), // 121 días, abonado
        charge('c4', 'b', '2026-11-30', 10_000), // vence el día del corte: aún no está atrasado
      ],
      payments: [pay('c3', 'b', '2026-08-01', 4_000)],
    });
    expect(r.aging.map((b) => [b.id, b.amount, b.people])).toEqual([
      ['D1_30', 10_000, 1],
      ['D31_60', 10_000, 1],
      ['D61_90', 0, 0],
      ['D90_PLUS', 6_000, 1],
    ]);
    expect(r.summary.overdue).toBe(26_000);
    expect(r.summary.pending).toBe(36_000);
    expect(r.debtors.map((d) => d.personId)).toEqual(['a', 'b']);
    expect(r.debtors[1]!.daysLate).toBe(121);
  });

  it('serie de 12 meses termina en el mes del informe', () => {
    const r = build({
      people: [person('a')],
      charges: [charge('c1', 'a', '2026-10-05', 10_000, { paidAmount: 10_000 })],
      payments: [pay('c1', 'a', '2026-11-03', 10_000)],
    });
    expect(r.series).toHaveLength(12);
    expect(r.series[0]!.period).toBe('2025-12');
    expect(r.series[11]!.period).toBe('2026-11');
    expect(r.series[10]).toMatchObject({ period: '2026-10', billed: 10_000, collected: 0, collectedOfBilled: 10_000 });
    expect(r.series[11]).toMatchObject({ billed: 0, collected: 10_000 });
  });

  it('proyecta mensualidades aún no generadas sin contar dos veces las ya creadas', () => {
    const r = build({
      people: [person('a'), person('b', { isActive: false })],
      subscriptions: [sub('s1', 'a', '2026-06-10', 25_000), sub('s2', 'b', '2026-06-10', 99_000, { personActive: false })],
      charges: [
        charge('m-dic', 'a', '2026-12-10', 25_000, { subscriptionId: 's1', paidAmount: 25_000 }),
        charge('cuota', 'a', '2027-01-15', 40_000, { concept: 'Matrícula', installmentNo: 2, installmentCount: 3 }),
      ],
    });
    expect(r.projection.map((p) => p.period)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(r.projection[0]).toMatchObject({ expected: 25_000, prepaid: 25_000, fromSubscriptions: 25_000 });
    expect(r.projection[1]).toMatchObject({ expected: 65_000, fromSubscriptions: 25_000 });
    expect(r.projection[2]).toMatchObject({ expected: 25_000 });
    expect(r.summary.monthlyRecurring).toBe(25_000);
    expect(r.summary.activeSubscriptions).toBe(1);
  });

  it('la proyección nunca empieza en el pasado', () => {
    const r = build({ period: '2026-03', todayIso: '2026-12-01' });
    expect(r.projection[0]!.period).toBe('2026-12');
  });

  it('mes en curso: corte hoy y cifras a la fecha', () => {
    const r = build({ period: '2026-12', todayIso: '2026-12-15', people: [person('a')], charges: [charge('c1', 'a', '2026-12-20', 10_000)] });
    expect(r.cutoffIso).toBe('2026-12-15');
    expect(r.inProgress).toBe(true);
    expect(r.summary.billed).toBe(10_000);
    expect(r.summary.overdue).toBe(0);
    expect(r.summary.pending).toBe(10_000);
    // Nada venció todavía: la tasa no se inventa (antes daba 0 % por un cobro del 20).
    expect(r.summary.collectionRate).toBeNull();
  });

  it('mes en curso: la tasa mide solo lo que ya venció', () => {
    const r = build({
      period: '2026-12',
      todayIso: '2026-12-10',
      people: [person('a'), person('b')],
      charges: [
        charge('c1', 'a', '2026-12-05', 10_000, { paidAmount: 10_000 }),
        charge('c2', 'b', '2026-12-05', 10_000),
        charge('c3', 'a', '2026-12-20', 30_000),
      ],
      payments: [pay('c1', 'a', '2026-12-04', 10_000)],
    });
    expect(r.summary.billed).toBe(50_000);
    expect(r.summary.dueSoFar).toBe(20_000);
    expect(r.summary.collectionRate).toBe(50);
  });

  it('una persona anotada después del corte pero con deuda de ese mes sí aparece (importación)', () => {
    const r = build({ people: [person('a', { createdIso: '2026-12-01' })], charges: [charge('c1', 'a', '2026-10-05', 20_000)] });
    expect(r.people.map((p) => p.personId)).toEqual(['a']);
    expect(r.summary.activePeople).toBe(1);
    expect(r.debtors[0]!.personId).toBe('a');
  });

  it('personas: altas del mes y quien se anotó después del corte no aparece', () => {
    const r = build({ people: [person('a', { createdIso: '2026-11-03' }), person('b', { createdIso: '2026-12-01' }), person('c', { isActive: false })] });
    expect(r.people.map((p) => p.personId)).toEqual(['a', 'c']);
    expect(r.summary.newPeople).toBe(1);
    expect(r.summary.activePeople).toBe(1);
    expect(r.summary.inactivePeople).toBe(1);
  });
});

describe('Socios y Cobros — grupos en el reporte', () => {
  it('sin grupos no se inventa un desglose', () => {
    const r = build({ people: [person('a')], charges: [charge('c1', 'a', '2026-11-05', 10_000)] });
    expect(r.byGroup).toEqual([]);
  });

  it('desglosa emitido, cobranza, cobrado y morosidad por grupo, con «Sin grupo» al final', () => {
    const r = build({
      people: [
        person('a', { groupId: 'g1', groupName: 'Sub-12' }),
        person('b', { groupId: 'g1', groupName: 'Sub-12' }),
        person('c', { groupId: 'g2', groupName: 'Adultos' }),
        person('d'),
      ],
      charges: [
        charge('a1', 'a', '2026-11-05', 20_000, { paidAmount: 20_000 }),
        charge('b1', 'b', '2026-11-05', 20_000),
        charge('c1', 'c', '2026-11-05', 30_000, { paidAmount: 30_000 }),
        charge('d1', 'd', '2026-10-05', 15_000),
      ],
      payments: [pay('a1', 'a', '2026-11-03', 20_000), pay('c1', 'c', '2026-11-04', 30_000)],
    });
    expect(r.byGroup.map((g) => g.name)).toEqual(['Adultos', 'Sub-12', 'Sin grupo']);
    expect(r.byGroup[1]).toMatchObject({ groupId: 'g1', activePeople: 2, billed: 40_000, collectedOfBilled: 20_000, collectionRate: 50, collected: 20_000, overdue: 20_000, debtors: 1 });
    expect(r.byGroup[0]).toMatchObject({ billed: 30_000, collectionRate: 100, overdue: 0, debtors: 0 });
    expect(r.byGroup[2]).toMatchObject({ groupId: null, billed: 0, collectionRate: null, overdue: 15_000, debtors: 1 });
    expect(r.debtors.find((d) => d.personId === 'b')?.groupName).toBe('Sub-12');
  });

  it('el filtro de grupo de la dirección solo acepta un id razonable o «sin grupo»', () => {
    expect(parseGroupParam('NONE')).toBe('NONE');
    expect(parseGroupParam('cm4abc123')).toBe('cm4abc123');
    expect(parseGroupParam("x' OR 1=1")).toBeNull();
    expect(parseGroupParam('')).toBeNull();
    expect(parseGroupParam(null)).toBeNull();
  });
});
