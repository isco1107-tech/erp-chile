import { addBusinessDays, easterSunday, isBusinessDay, knownHolidays } from '@/lib/chile/business-days';

const d = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

describe('días hábiles de Chile', () => {
  it('calcula el Domingo de Pascua', () => {
    expect(iso(easterSunday(2026))).toBe('2026-04-05');
    expect(iso(easterSunday(2027))).toBe('2027-03-28');
    expect(iso(easterSunday(2028))).toBe('2028-04-16');
  });

  it('Viernes y Sábado Santo son feriados', () => {
    const holidays = knownHolidays(2027).map(iso);
    expect(holidays).toEqual(expect.arrayContaining(['2027-03-26', '2027-03-27']));
  });

  it('sábado, domingo y feriados no son hábiles', () => {
    expect(isBusinessDay(d('2027-10-15'))).toBe(true); // viernes
    expect(isBusinessDay(d('2027-10-16'))).toBe(false); // sábado
    expect(isBusinessDay(d('2027-10-17'))).toBe(false); // domingo
    expect(isBusinessDay(d('2027-09-20'))).toBe(true); // lunes
    expect(isBusinessDay(d('2027-09-18'))).toBe(false); // feriado
    expect(isBusinessDay(d('2027-12-24'), [d('2027-12-24')])).toBe(false); // feriado extra
  });

  it('suma días hábiles saltando fines de semana', () => {
    // Viernes 15-oct-2027 + 2 hábiles = martes 19.
    expect(iso(addBusinessDays(d('2027-10-15'), 2))).toBe('2027-10-19');
    // Lunes + 2 = miércoles.
    expect(iso(addBusinessDays(d('2027-10-18'), 2))).toBe('2027-10-20');
  });

  it('salta feriados y acepta feriados extra', () => {
    // Jueves 29-abr-2027 + 2 hábiles: viernes 30, el sábado 1-may es fin de semana → lunes 3.
    expect(iso(addBusinessDays(d('2027-04-29'), 2))).toBe('2027-05-03');
    // Con feriado extra el lunes 3, llega al martes 4.
    expect(iso(addBusinessDays(d('2027-04-29'), 2, [d('2027-05-03')]))).toBe('2027-05-04');
  });

  it('cero días devuelve el mismo día y negativos fallan', () => {
    expect(iso(addBusinessDays(d('2027-10-16'), 0))).toBe('2027-10-16');
    expect(() => addBusinessDays(d('2027-10-15'), -1)).toThrow(RangeError);
  });

  it('con menos feriados el plazo vence antes, nunca después', () => {
    const conocido = addBusinessDays(d('2027-06-18'), 30);
    const conExtra = addBusinessDays(d('2027-06-18'), 30, [d('2027-06-21'), d('2027-06-28')]);
    expect(conocido.getTime()).toBeLessThan(conExtra.getTime());
  });
});
