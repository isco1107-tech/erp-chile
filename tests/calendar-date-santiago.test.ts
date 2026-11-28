import { calendarDateToInstant, santiagoDateParts, todayInSantiago } from '@/lib/chile/timezone';
import { periodBounds } from '@/lib/chile/f29';
import { feeDocumentCreateSchema } from '@/modules/fees/schema';

/**
 * Auditoría 2026-11-28: una fecha de calendario («2026-10-01» de un input de
 * fecha) se guardaba como medianoche UTC, que en Chile es el día anterior a
 * las 21:00. Una compra del día 1 caía en el F29 y el asiento del mes previo.
 */
describe('calendarDateToInstant', () => {
  it('el día 1 del mes queda dentro del período F29 de ese mes', () => {
    const { from, to } = periodBounds(2026, 10);
    const instant = calendarDateToInstant('2026-10-01');
    expect(instant.getTime()).toBeGreaterThanOrEqual(from.getTime());
    expect(instant.getTime()).toBeLessThan(to.getTime());
    // Lo que hacía antes: medianoche UTC, fuera del período (en septiembre).
    expect(new Date('2026-10-01').getTime()).toBeLessThan(from.getTime());
  });

  it('el último día del mes no se pasa al siguiente (verano e invierno)', () => {
    for (const [value, year, month] of [['2026-01-31', 2026, 1], ['2026-07-31', 2026, 7], ['2026-12-31', 2026, 12]] as const) {
      const { from, to } = periodBounds(year, month);
      const instant = calendarDateToInstant(value);
      expect(instant.getTime()).toBeGreaterThanOrEqual(from.getTime());
      expect(instant.getTime()).toBeLessThan(to.getTime());
    }
  });

  it('en Santiago y en UTC es el mismo día que se escribió', () => {
    const instant = calendarDateToInstant('2026-04-05');
    expect(santiagoDateParts(instant)).toEqual({ year: 2026, month: 4, day: 5 });
    expect(instant.toISOString().slice(0, 10)).toBe('2026-04-05');
  });

  it('un valor con hora se respeta', () => {
    expect(calendarDateToInstant('2026-04-05T15:30:00.000Z').toISOString()).toBe('2026-04-05T15:30:00.000Z');
  });
});

describe('todayInSantiago', () => {
  it('a las 22:00 de Chile sigue siendo el mismo día (en UTC ya es mañana)', () => {
    // 2026-11-28 22:00 en Santiago (UTC-3 en verano) = 2026-11-29T01:00Z.
    expect(todayInSantiago(new Date('2026-11-29T01:00:00Z'))).toBe('2026-11-28');
  });
});

describe('honorarios: fecha de emisión', () => {
  it('el esquema deja la fecha en el mismo día en Chile', () => {
    const parsed = feeDocumentCreateSchema.parse({
      contactId: 'c',
      folioNumber: '1',
      issueDate: '2026-10-01',
      serviceDescription: 'Asesoría',
      grossAmount: 100000,
    });
    expect(santiagoDateParts(parsed.issueDate)).toEqual({ year: 2026, month: 10, day: 1 });
  });

  it('rechaza una fecha inválida', () => {
    expect(
      feeDocumentCreateSchema.safeParse({ contactId: 'c', folioNumber: '1', issueDate: 'no-es-fecha', serviceDescription: 'x', grossAmount: 1 }).success
    ).toBe(false);
  });
});
