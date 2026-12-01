import {
  DEFAULT_REMINDER_SETTINGS,
  addMonthsKeepingDay,
  applyPayment,
  chargeState,
  diffDays,
  monthlyDueDates,
  reminderStageFor,
  splitInstallments,
  subscriptionDueDates,
  todayIso,
} from '@/lib/member-billing/calc';

const S = DEFAULT_REMINDER_SETTINGS; // 3 días antes, el día, atraso cada 7 días, máx. 4

describe('Socios y Cobros — fechas', () => {
  it('"hoy" se decide en Santiago, no en UTC', () => {
    // 02:00 UTC del 2 de diciembre = 23:00 del 1 de diciembre en Santiago (UTC-3 en verano).
    expect(todayIso(new Date('2026-12-02T02:00:00Z'))).toBe('2026-12-01');
  });

  it('mantiene el día y en meses cortos vence el último día, sin arrastrar el recorte', () => {
    expect(monthlyDueDates('2027-01-31', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(addMonthsKeepingDay('2026-11-15', 2, 15)).toBe('2027-01-15');
    expect(monthlyDueDates('2028-01-30', 2)).toEqual(['2028-01-30', '2028-02-29']); // bisiesto
  });

  it('diffDays cuenta días calendario', () => {
    expect(diffDays('2026-12-01', '2026-12-04')).toBe(3);
    expect(diffDays('2026-12-04', '2026-12-01')).toBe(-3);
  });
});

describe('Socios y Cobros — cuotas y mensualidades', () => {
  it('reparte el total sin perder ni inventar pesos', () => {
    expect(splitInstallments(100_000, 3)).toEqual([33_334, 33_333, 33_333]);
    expect(splitInstallments(100_000, 3).reduce((a, b) => a + b, 0)).toBe(100_000);
    expect(splitInstallments(6, 6)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('una mensualidad genera solo lo que ya corresponde (hasta el horizonte) y respeta el término', () => {
    const sub = { startsOn: '2026-10-05', endsOn: null, dayOfMonth: 5 };
    expect(subscriptionDueDates(sub, '2026-12-10')).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(subscriptionDueDates({ ...sub, endsOn: '2026-11-05' }, '2027-06-01')).toEqual(['2026-10-05', '2026-11-05']);
    expect(subscriptionDueDates(sub, '2026-10-04')).toEqual([]);
  });
});

describe('Socios y Cobros — qué recordatorio toca', () => {
  const due = '2026-12-10';
  it('antes del vencimiento solo dentro de la ventana', () => {
    expect(reminderStageFor(due, '2026-12-06', S)).toBeNull(); // faltan 4
    expect(reminderStageFor(due, '2026-12-07', S)).toBe('BEFORE'); // faltan 3
    expect(reminderStageFor(due, '2026-12-09', S)).toBe('BEFORE');
  });

  it('el día del vencimiento y el atraso escalonado (cada 7 días, tope 4)', () => {
    expect(reminderStageFor(due, '2026-12-10', S)).toBe('DUE');
    expect(reminderStageFor(due, '2026-12-11', S)).toBe('OVERDUE:1');
    expect(reminderStageFor(due, '2026-12-17', S)).toBe('OVERDUE:1');
    expect(reminderStageFor(due, '2026-12-18', S)).toBe('OVERDUE:2');
    expect(reminderStageFor(due, '2027-01-07', S)).toBe('OVERDUE:4');
    expect(reminderStageFor(due, '2027-01-08', S)).toBeNull(); // pasó el tope
  });

  it('es una etapa, no un día exacto: si el cron no corrió, igual toca la etapa vigente', () => {
    expect(reminderStageFor(due, '2026-12-15', S)).toBe('OVERDUE:1');
  });

  it('respeta los interruptores', () => {
    expect(reminderStageFor(due, '2026-12-09', { ...S, remindersEnabled: false })).toBeNull();
    expect(reminderStageFor(due, '2026-12-07', { ...S, daysBefore: 0 })).toBeNull();
    expect(reminderStageFor(due, '2026-12-10', { ...S, remindOnDueDay: false })).toBeNull();
    expect(reminderStageFor(due, '2026-12-20', { ...S, overdueEveryDays: 0 })).toBeNull();
  });
});

describe('Socios y Cobros — estado y pagos', () => {
  it('estado para mostrar', () => {
    const base = { today: '2026-12-01', paymentStatus: 'UNPAID' as const, cancelled: false };
    expect(chargeState({ ...base, dueIso: '2026-11-30' })).toBe('OVERDUE');
    expect(chargeState({ ...base, dueIso: '2026-12-01' })).toBe('DUE_SOON');
    expect(chargeState({ ...base, dueIso: '2026-12-20' })).toBe('PENDING');
    expect(chargeState({ ...base, dueIso: '2026-11-30', paymentStatus: 'PAID' })).toBe('PAID');
    expect(chargeState({ ...base, dueIso: '2026-11-30', cancelled: true })).toBe('CANCELLED');
  });

  it('un abono deja el cobro parcial y el saldo lo salda; nunca pasa de lo que falta', () => {
    expect(applyPayment({ amount: 30_000, paidAmount: 0 }, 10_000)).toEqual({ paidAmount: 10_000, paymentStatus: 'PARTIAL' });
    expect(applyPayment({ amount: 30_000, paidAmount: 10_000 }, 20_000)).toEqual({ paidAmount: 30_000, paymentStatus: 'PAID' });
    expect(() => applyPayment({ amount: 30_000, paidAmount: 10_000 }, 20_001)).toThrow();
    expect(() => applyPayment({ amount: 30_000, paidAmount: 0 }, 0)).toThrow();
    expect(() => applyPayment({ amount: 30_000, paidAmount: 0 }, 1.5)).toThrow();
  });
});
