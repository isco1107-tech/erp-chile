/**
 * Socios y Cobros: un pago repartido en varios cobros.
 *  - se salda del cobro que vence primero al que vence después; el último puede quedar con abono;
 *  - solo lo que sobra va a mensualidades futuras, y solo si se ofrecen (`advance`);
 *  - nunca se paga de más: lo que no cabe queda como `leftover`.
 */
import { ADVANCE_MAX_MONTHS, advanceDues, planBulkPayment, subscriptionDueKey } from '@/lib/member-billing/bulk-payment';

const TODAY = '2026-12-18';
const sub = { id: 's1', concept: 'Mensualidad', amount: 30_000, dayOfMonth: 5, startsOn: '2026-06-05', endsOn: null };

describe('advanceDues', () => {
  it('ofrece solo mensualidades después de hoy que aún no existen', () => {
    // Ya existe enero (se materializa hasta hoy + 35 días).
    const existing = new Set([subscriptionDueKey('s1', '2026-12-05'), subscriptionDueKey('s1', '2027-01-05')]);
    const dues = advanceDues([sub], existing, TODAY, 3);
    expect(dues.map((d) => d.dueIso)).toEqual(['2027-02-05', '2027-03-05']);
    expect(dues[0]).toEqual({ subscriptionId: 's1', concept: 'Mensualidad', dueIso: '2027-02-05', amount: 30_000 });
  });

  it('no pasa del término de la mensualidad ni del tope de meses', () => {
    expect(advanceDues([{ ...sub, endsOn: '2027-02-05' }], new Set(), TODAY).map((d) => d.dueIso)).toEqual(['2027-01-05', '2027-02-05']);
    const all = advanceDues([sub], new Set(), TODAY);
    expect(all).toHaveLength(ADVANCE_MAX_MONTHS);
    expect(all.at(-1)!.dueIso <= '2028-12-18').toBe(true);
  });

  it('una mensualidad anulada cuenta como existente: no se vuelve a ofrecer', () => {
    const existing = new Set([subscriptionDueKey('s1', '2027-01-05')]);
    expect(advanceDues([sub], existing, TODAY, 2).map((d) => d.dueIso)).toEqual(['2027-02-05']);
  });

  it('ordena por vencimiento entre varias mensualidades', () => {
    const other = { ...sub, id: 's2', concept: 'Casillero', amount: 5_000, dayOfMonth: 1, startsOn: '2027-01-01' };
    const dues = advanceDues([sub, other], new Set(), TODAY, 2);
    expect(dues.map((d) => `${d.subscriptionId}:${d.dueIso}`)).toEqual(['s2:2027-01-01', 's1:2027-01-05', 's2:2027-02-01', 's1:2027-02-05']);
  });
});

describe('planBulkPayment', () => {
  const open = [
    { id: 'c3', dueIso: '2026-12-05', pending: 30_000 },
    { id: 'c1', dueIso: '2026-10-05', pending: 30_000 },
    { id: 'c2', dueIso: '2026-11-05', pending: 10_000 }, // ya tenía un abono
  ];

  it('se pone al día del más antiguo al más nuevo y el último queda con abono', () => {
    const plan = planBulkPayment({ open, advance: [], amount: 50_000 });
    expect(plan.applications.map((a) => [a.target.kind === 'CHARGE' ? a.target.chargeId : '', a.amount, a.settles])).toEqual([
      ['c1', 30_000, true],
      ['c2', 10_000, true],
      ['c3', 10_000, false],
    ]);
    expect(plan).toMatchObject({ leftover: 0, owed: 70_000, advanced: 0 });
  });

  it('lo que supera la deuda sin adelanto queda como sobrante (el servidor lo rechaza)', () => {
    const plan = planBulkPayment({ open, advance: [], amount: 80_000 });
    expect(plan.leftover).toBe(10_000);
    expect(plan.applications.every((a) => a.settles)).toBe(true);
  });

  it('adelanta solo con lo que sobra, después de saldar todo lo que existe', () => {
    // Una cuota que vence en marzo (ya existe) va ANTES que un adelanto de febrero.
    const withFuture = [...open, { id: 'c4', dueIso: '2027-03-10', pending: 20_000 }];
    const advance = [
      { subscriptionId: 's1', concept: 'Mensualidad', dueIso: '2027-02-05', amount: 30_000 },
      { subscriptionId: 's1', concept: 'Mensualidad', dueIso: '2027-03-05', amount: 30_000 },
    ];
    const plan = planBulkPayment({ open: withFuture, advance, amount: 110_000 });
    expect(plan.applications.map((a) => (a.target.kind === 'CHARGE' ? a.target.chargeId : `adelanto ${a.target.dueIso}`))).toEqual(['c1', 'c2', 'c3', 'c4', 'adelanto 2027-02-05']);
    expect(plan.applications.at(-1)).toMatchObject({ amount: 20_000, settles: false });
    expect(plan).toMatchObject({ leftover: 0, owed: 90_000, advanced: 1 });
  });

  it('sin deuda, todo va a adelantos', () => {
    const advance = [{ subscriptionId: 's1', concept: 'Mensualidad', dueIso: '2027-02-05', amount: 30_000 }];
    expect(planBulkPayment({ open: [], advance, amount: 30_000 })).toMatchObject({ owed: 0, advanced: 1, leftover: 0 });
  });

  it('rechaza montos no enteros o no positivos', () => {
    expect(() => planBulkPayment({ open, advance: [], amount: 0 })).toThrow();
    expect(() => planBulkPayment({ open, advance: [], amount: 10.5 })).toThrow();
  });
});
