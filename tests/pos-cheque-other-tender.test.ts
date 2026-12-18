import {
  chequeDueDateProblem,
  cleanDeclaredTenders,
  compareDeclaredTenders,
  documentMethodOf,
  hasChequeTender,
  localDateKey,
  resolveTenders,
} from '@/modules/pos/calc';
import {
  closeShiftSchema,
  posDebtCollectionSchema,
  posPaymentMethodLabel,
  posSaleSchema,
  posTenderLabel,
  posTenderSchema,
} from '@/modules/pos/schema';
import { offlineTenderProblem, parseOfflineSales, serializeOfflineSales, type OfflineSale } from '@/lib/pos/offline-sales';

const items = [{ productId: 'p1', quantity: 1 }];
const cheque = { number: '0012345', bankCode: '012', dueDate: '2026-12-13', drawerRut: '12.345.678-5' };

describe('cheque y otro medio: esquema', () => {
  it('un cheque necesita número, banco, fecha y el RUT válido de quien lo gira', () => {
    expect(posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000, cheque }).success).toBe(true);
    expect(posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000 }).error?.issues[0]?.message).toBe('Completa los datos del cheque');
    expect(posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000, cheque: { ...cheque, number: '12-34' } }).success).toBe(false);
    expect(posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000, cheque: { ...cheque, number: '1234567890123' } }).success).toBe(false);
    expect(posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000, cheque: { ...cheque, bankCode: '999' } }).success).toBe(false);
    expect(posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000, cheque: { ...cheque, dueDate: '13-12-2026' } }).success).toBe(false);
    const badRut = posTenderSchema.safeParse({ method: 'CHEQUE', amount: 1000, cheque: { ...cheque, drawerRut: '12.345.678-9' } });
    expect(badRut.error?.issues[0]?.message).toBe('El RUT de quien gira el cheque no es válido');
  });

  it('los datos de cheque solo van con el medio Cheque', () => {
    expect(posTenderSchema.safeParse({ method: 'TARJETA_DEBITO', amount: 1000, cheque }).success).toBe(false);
  });

  it('«otro medio» exige decir cuál fue', () => {
    expect(posTenderSchema.safeParse({ method: 'OTRO', amount: 1000, detail: 'Mercado Pago' }).success).toBe(true);
    expect(posTenderSchema.safeParse({ method: 'OTRO', amount: 1000 }).success).toBe(false);
    expect(posTenderSchema.safeParse({ method: 'OTRO', amount: 1000, detail: '   ' }).success).toBe(false);
    expect(posTenderSchema.safeParse({ method: 'OTRO', amount: 1000, detail: 'x'.repeat(41) }).success).toBe(false);
  });

  it('cheque y otro medio viajan siempre como parte del cobro, nunca como medio único sin datos', () => {
    expect(posSaleSchema.safeParse({ items, paymentMethod: 'CHEQUE' }).success).toBe(false);
    expect(posSaleSchema.safeParse({ items, paymentMethod: 'OTRO' }).success).toBe(false);
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'CHEQUE', amount: 1190, cheque }] }).success).toBe(true);
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'OTRO', amount: 1190, detail: 'Gift card' }] }).success).toBe(true);
  });

  it('el cobro de deudas en caja sigue limitado a efectivo, tarjetas y transferencia', () => {
    const base = { customerRut: '12.345.678-5', payments: [{ method: 'TARJETA_DEBITO', amount: 1000 }] };
    expect(posDebtCollectionSchema.safeParse(base).success).toBe(true);
    expect(posDebtCollectionSchema.safeParse({ ...base, payments: [{ method: 'CHEQUE', amount: 1000 }] }).success).toBe(false);
    expect(posDebtCollectionSchema.safeParse({ ...base, payments: [{ method: 'OTRO', amount: 1000 }] }).success).toBe(false);
  });

  it('al cerrar se pueden declarar cheques y otros medios, en enteros', () => {
    const parsed = closeShiftSchema.safeParse({ actualAmount: 0, declaredTenders: { CHEQUE: 50_000, OTRO: 3_000 } });
    expect(parsed.data?.declaredTenders).toEqual({ CHEQUE: 50_000, OTRO: 3_000 });
    expect(closeShiftSchema.safeParse({ actualAmount: 0, declaredTenders: { CHEQUE: 10.5 } }).success).toBe(false);
    expect(cleanDeclaredTenders({ CHEQUE: 50_000, OTRO: 3_000, EFECTIVO: 1 })).toEqual({ CHEQUE: 50_000, OTRO: 3_000 });
    expect(compareDeclaredTenders([{ method: 'CHEQUE', total: 60_000 }], { CHEQUE: 50_000 })).toEqual([
      { method: 'CHEQUE', recorded: 60_000, declared: 50_000, difference: -10_000 },
    ]);
  });
});

describe('cheque y otro medio: reparto y etiquetas', () => {
  it('las partes conservan el nombre del medio y los datos del cheque; no cuentan como efectivo', () => {
    const result = resolveTenders(
      {
        payments: [
          { method: 'CHEQUE', amount: 1000, cheque: { ...cheque, bankCode: '012' as const } },
          { method: 'OTRO', amount: 190, detail: ' Mercado Pago ', authCode: ' MP-1 ' },
        ],
      },
      1190,
    );
    expect(result).toEqual({
      ok: true,
      tenders: [
        { method: 'CHEQUE', amount: 1000, cheque: { ...cheque, bankCode: '012' } },
        { method: 'OTRO', amount: 190, detail: 'Mercado Pago', authCode: 'MP-1' },
      ],
      cashPortion: 0,
      change: 0,
      creditPortion: 0,
      documentMethod: 'MIXTO',
    });
    expect(documentMethodOf({ payments: [{ method: 'CHEQUE', amount: 1190 }] })).toBe('CHEQUE');
    expect(documentMethodOf({ payments: [{ method: 'OTRO', amount: 1190 }] })).toBe('OTRO');
  });

  it('un cheque cobrado con un monto distinto al total se rechaza (el cheque ya está escrito)', () => {
    expect(resolveTenders({ payments: [{ method: 'CHEQUE', amount: 1000 }] }, 1190)).toMatchObject({ ok: false });
  });

  it('reconoce si el cobro incluye un cheque', () => {
    expect(hasChequeTender({ payments: [{ method: 'EFECTIVO', amount: 1 }, { method: 'CHEQUE', amount: 1 }] })).toBe(true);
    expect(hasChequeTender({ paymentMethod: 'TARJETA_DEBITO' })).toBe(false);
  });

  it('nombra cada medio para la boleta y el arqueo', () => {
    expect(posPaymentMethodLabel('CHEQUE')).toBe('Cheque');
    expect(posPaymentMethodLabel('OTRO')).toBe('Otro medio');
    expect(posTenderLabel({ method: 'OTRO', detail: 'Junaeb' })).toBe('Junaeb');
    expect(posTenderLabel({ method: 'OTRO', detail: '  ' })).toBe('Otro medio');
    expect(posTenderLabel({ method: 'TARJETA_CREDITO', detail: 'ignorado' })).toBe('Crédito');
  });
});

describe('cheque: fecha de cobro', () => {
  it('acepta hoy y una fecha futura razonable; rechaza el pasado, fechas imposibles y años mal escritos', () => {
    expect(chequeDueDateProblem('2026-12-13', '2026-12-13')).toBeNull();
    expect(chequeDueDateProblem('2027-01-30', '2026-12-13')).toBeNull();
    expect(chequeDueDateProblem('2026-12-12', '2026-12-13')).toContain('anterior a hoy');
    expect(chequeDueDateProblem('2027-02-31', '2026-12-13')).toBe('La fecha de cobro del cheque no es válida');
    expect(chequeDueDateProblem('2027-1-5', '2026-12-13')).toBe('La fecha de cobro del cheque no es válida');
    expect(chequeDueDateProblem('2036-12-13', '2026-12-13')).toContain('demasiado lejos');
  });

  it('el día de hoy sale de la zona horaria de la empresa, no del servidor', () => {
    // 02:30 UTC del 14 es todavía el 13 en Santiago (UTC-3).
    const instant = new Date('2026-12-14T02:30:00Z');
    expect(localDateKey(instant, 'America/Santiago')).toBe('2026-12-13');
    expect(localDateKey(instant, 'UTC')).toBe('2026-12-14');
  });
});

describe('cheque y otro medio: ventas sin conexión', () => {
  it('el cheque necesita conexión; otro medio se puede guardar en el equipo', () => {
    expect(offlineTenderProblem({ payments: [{ method: 'CHEQUE', amount: 1 }] })).toContain('El cheque necesita conexión');
    expect(offlineTenderProblem({ payments: [{ method: 'OTRO', amount: 1, detail: 'MACH' }] })).toBeNull();
  });

  it('la cola del equipo conserva el nombre de otro medio al releerse', () => {
    const sale: OfflineSale = {
      id: 'k1',
      shiftId: 's1',
      capturedAt: Date.now(),
      total: 1190,
      payload: { items: [{ productId: 'p1', quantity: 1 }], payments: [{ method: 'OTRO', amount: 1190, detail: 'Tenpo' }] },
      lines: [{ name: 'Producto', quantity: 1, grossPrice: 1190 }],
      customerLabel: 'Consumidor final',
      methodLabel: 'Tenpo',
      status: 'PENDING',
    };
    expect(parseOfflineSales(serializeOfflineSales([sale]))[0]?.payload.payments?.[0]).toEqual({ method: 'OTRO', amount: 1190, detail: 'Tenpo' });
  });
});
