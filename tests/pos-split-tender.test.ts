import {
  allocateDebtPayment,
  cashPortionOf,
  cleanDeclaredTenders,
  compareDeclaredTenders,
  computeExpectedAmount,
  documentMethodOf,
  hasCreditTender,
  mergeMethodTotals,
  resolveTenders,
} from '@/modules/pos/calc';
import { closeShiftSchema, posDebtCollectionSchema, posPaymentMethodLabel, posSaleSchema } from '@/modules/pos/schema';
import { buildTicketEscPos } from '@/lib/pos/hardware/escpos';
import type { TicketData } from '@/lib/pos/ticket';

const items = [{ productId: 'p1', quantity: 1 }];

describe('cobro con varios medios: esquema', () => {
  it('acepta un medio o el detalle, nunca ambos ni ninguno', () => {
    expect(posSaleSchema.safeParse({ items, paymentMethod: 'TARJETA_DEBITO' }).success).toBe(true);
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'TARJETA_DEBITO', amount: 1000 }] }).success).toBe(true);
    expect(posSaleSchema.safeParse({ items }).success).toBe(false);
    expect(posSaleSchema.safeParse({ items, paymentMethod: 'TARJETA_DEBITO', payments: [{ method: 'TARJETA_DEBITO', amount: 1000 }] }).success).toBe(false);
  });

  it('exige el efectivo recibido si alguna parte es en efectivo', () => {
    const payments = [{ method: 'EFECTIVO', amount: 500 }, { method: 'TARJETA_CREDITO', amount: 500 }];
    const missing = posSaleSchema.safeParse({ items, payments });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.path).toEqual(['cashReceived']);
    expect(posSaleSchema.safeParse({ items, payments, cashReceived: 500 }).success).toBe(true);
  });

  it('rechaza partes en cero, negativas, con decimales o más de cinco', () => {
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'TARJETA_DEBITO', amount: 0 }] }).success).toBe(false);
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'TARJETA_DEBITO', amount: -1 }] }).success).toBe(false);
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'TARJETA_DEBITO', amount: 10.5 }] }).success).toBe(false);
    const six = Array.from({ length: 6 }, () => ({ method: 'TARJETA_DEBITO', amount: 100 }));
    expect(posSaleSchema.safeParse({ items, payments: six }).success).toBe(false);
    expect(posSaleSchema.safeParse({ items, payments: [{ method: 'CHEQUE', amount: 100 }] }).success).toBe(false);
  });

  it('lo declarado al cerrar admite solo medios que no son efectivo, en enteros', () => {
    expect(closeShiftSchema.safeParse({ actualAmount: 0, declaredTenders: { TARJETA_DEBITO: 1000 } }).success).toBe(true);
    expect(closeShiftSchema.safeParse({ actualAmount: 0, declaredTenders: { TARJETA_DEBITO: 10.5 } }).success).toBe(false);
    expect(closeShiftSchema.safeParse({ actualAmount: 0, declaredTenders: { EFECTIVO: 1000 } }).data?.declaredTenders).toEqual({});
  });
});

describe('cobro con varios medios: reparto contra el total del servidor', () => {
  it('un solo medio paga el total, como siempre', () => {
    expect(resolveTenders({ paymentMethod: 'TARJETA_CREDITO' }, 2380)).toEqual({
      ok: true, tenders: [{ method: 'TARJETA_CREDITO', amount: 2380 }], cashPortion: 0, change: 0, creditPortion: 0, documentMethod: 'TARJETA_CREDITO',
    });
    expect(resolveTenders({ paymentMethod: 'EFECTIVO', cashReceived: 3000 }, 2380)).toMatchObject({ ok: true, cashPortion: 2380, change: 620 });
    expect(resolveTenders({ paymentMethod: 'EFECTIVO', cashReceived: 2000 }, 2380)).toEqual({ ok: false, error: 'El efectivo recibido es menor al total de la venta' });
    // Una venta de $0 sigue siendo posible.
    expect(resolveTenders({ paymentMethod: 'EFECTIVO', cashReceived: 0 }, 0)).toMatchObject({ ok: true, change: 0 });
  });

  it('el efectivo recibido cubre solo la parte en efectivo y el vuelto sale de ella', () => {
    const result = resolveTenders({ payments: [{ method: 'EFECTIVO', amount: 1000 }, { method: 'TARJETA_DEBITO', amount: 1380, authCode: ' 98 ' }], cashReceived: 2000 }, 2380);
    expect(result).toEqual({
      ok: true,
      tenders: [{ method: 'EFECTIVO', amount: 1000, authCode: undefined }, { method: 'TARJETA_DEBITO', amount: 1380, authCode: '98' }],
      cashPortion: 1000,
      change: 1000,
      creditPortion: 0,
      documentMethod: 'MIXTO',
    });
    expect(resolveTenders({ payments: [{ method: 'EFECTIVO', amount: 1000 }, { method: 'TARJETA_DEBITO', amount: 1380 }], cashReceived: 999 }, 2380))
      .toEqual({ ok: false, error: 'El efectivo recibido es menor a la parte en efectivo' });
  });

  it('las partes deben sumar exactamente el total (si el precio cambió, se rechaza)', () => {
    const under = resolveTenders({ payments: [{ method: 'TARJETA_DEBITO', amount: 1000 }, { method: 'TRANSFERENCIA', amount: 1000 }] }, 2380);
    const over = resolveTenders({ payments: [{ method: 'TARJETA_DEBITO', amount: 2000 }, { method: 'TRANSFERENCIA', amount: 1000 }] }, 2380);
    expect(under.ok).toBe(false);
    expect(over.ok).toBe(false);
  });

  it('dos tarjetas del mismo tipo siguen siendo ese medio; dos medios distintos, «MIXTO»', () => {
    expect(documentMethodOf({ payments: [{ method: 'TARJETA_DEBITO', amount: 1 }, { method: 'TARJETA_DEBITO', amount: 2 }] })).toBe('TARJETA_DEBITO');
    expect(documentMethodOf({ payments: [{ method: 'TARJETA_DEBITO', amount: 1 }, { method: 'EFECTIVO', amount: 2 }] })).toBe('MIXTO');
    expect(documentMethodOf({ paymentMethod: 'TRANSFERENCIA' })).toBe('TRANSFERENCIA');
    expect(documentMethodOf({})).toBeNull();
    expect(resolveTenders({}, 100)).toEqual({ ok: false, error: 'Selecciona una forma de pago' });
  });

  it('parte en efectivo de un cobro', () => {
    expect(cashPortionOf({ paymentMethod: 'EFECTIVO' }, 990)).toBe(990);
    expect(cashPortionOf({ paymentMethod: 'TARJETA_CREDITO' }, 990)).toBe(0);
    expect(cashPortionOf({ payments: [{ method: 'EFECTIVO', amount: 300 }, { method: 'EFECTIVO', amount: 200 }, { method: 'TARJETA_CREDITO', amount: 490 }] }, 990)).toBe(500);
  });

  it('etiqueta de la boleta', () => {
    expect(posPaymentMethodLabel('MIXTO')).toBe('Varios medios');
    expect(posPaymentMethodLabel('TARJETA_DEBITO')).toBe('Débito');
    expect(posPaymentMethodLabel('CREDITO_30')).toBe('CREDITO_30');
  });
});

describe('cuadre por medio al cerrar el turno', () => {
  it('compara lo declarado con lo registrado solo en los medios declarados', () => {
    const recorded = [{ method: 'EFECTIVO', total: 5000 }, { method: 'TARJETA_DEBITO', total: 12_000 }, { method: 'TRANSFERENCIA', total: 3000 }];
    expect(compareDeclaredTenders(recorded, { TARJETA_DEBITO: 11_500, TARJETA_CREDITO: 0 })).toEqual([
      { method: 'TARJETA_DEBITO', recorded: 12_000, declared: 11_500, difference: -500 },
      { method: 'TARJETA_CREDITO', recorded: 0, declared: 0, difference: 0 },
    ]);
    expect(compareDeclaredTenders(recorded, null)).toEqual([]);
  });

  it('limpia lo guardado: solo medios conocidos con enteros no negativos', () => {
    expect(cleanDeclaredTenders({ TARJETA_DEBITO: 100, TRANSFERENCIA: -1, EFECTIVO: 5, TARJETA_CREDITO: 1.5 })).toEqual({ TARJETA_DEBITO: 100 });
    expect(cleanDeclaredTenders({})).toBeNull();
    expect(cleanDeclaredTenders(null)).toBeNull();
    expect(cleanDeclaredTenders([1, 2])).toBeNull();
    expect(cleanDeclaredTenders('x')).toBeNull();
  });
});

describe('ticket con varios medios', () => {
  const base: TicketData = {
    companyName: 'Almacén Prueba', companyRut: '76.000.000-0', companyAddress: null, folio: 10, stamped: false,
    issuedAt: new Date('2026-12-08T15:00:00Z'), cashierName: 'Cajera', customerName: 'Consumidor Final', customerRut: '66.666.666-6',
    lines: [{ description: 'Pan', sku: 'PAN', quantity: 2, unitPrice: 1000, subtotal: 2000, isExempt: false }],
    netAmount: 2000, exemptAmount: 0, ivaAmount: 380, totalAmount: 2380,
    paymentMethodLabel: 'Varios medios',
    tenders: [{ label: 'Efectivo', amount: 1000 }, { label: 'Débito', amount: 1380 }],
    cashReceived: 2000, changeDue: 1000,
  };
  const text = (data: TicketData) => Buffer.from(buildTicketEscPos(data, { columns: 48, codePage: 'cp858', cut: true })).toString('latin1');

  it('imprime cada parte bajo «Varios medios» y el vuelto', () => {
    const printed = text(base);
    expect(printed).toContain('Varios medios');
    expect(printed).toMatch(/Efectivo\s+\$1\.000/);
    expect(printed).toMatch(/D.bito\s+\$1\.380/);
    expect(printed).toMatch(/Vuelto\s+\$1\.000/);
  });

  it('con un solo medio no repite el detalle', () => {
    const printed = text({ ...base, paymentMethodLabel: 'Débito', tenders: [{ label: 'Débito', amount: 2380 }], cashReceived: undefined, changeDue: undefined });
    expect(printed.match(/D.bito/g)).toHaveLength(1);
  });
});

describe('deuda pagada con varios medios: validación común', () => {
  const { checkSplit, MAX_SPLIT_PARTS } = jest.requireActual<typeof import('@/lib/payments/split')>('@/lib/payments/split');

  it('exige dos partes o más, enteras y positivas, que no superen el saldo', () => {
    expect(checkSplit([{ amount: 4000 }, { amount: 6000 }], 10_000)).toEqual({ ok: true, total: 10_000 });
    expect(checkSplit([{ amount: 4000 }, { amount: 1000 }], 10_000)).toEqual({ ok: true, total: 5000 });
    expect(checkSplit([{ amount: 10_000 }], 10_000)).toEqual({ ok: false, error: 'Indica al menos dos medios de pago' });
    expect(checkSplit([{ amount: 6000 }, { amount: 4001 }], 10_000)).toEqual({ ok: false, error: 'La suma de los medios de pago supera el saldo pendiente' });
    expect(checkSplit([{ amount: 0 }, { amount: 100 }], 10_000).ok).toBe(false);
    expect(checkSplit([{ amount: 1.5 }, { amount: 100 }], 10_000).ok).toBe(false);
    expect(checkSplit(Array.from({ length: MAX_SPLIT_PARTS + 1 }, () => ({ amount: 1 })), 10_000).ok).toBe(false);
  });
});

describe('fiado en caja', () => {
  it('se detecta antes de calcular el total, en un solo medio o en una parte', () => {
    expect(hasCreditTender({ paymentMethod: 'FIADO' })).toBe(true);
    expect(hasCreditTender({ payments: [{ method: 'EFECTIVO', amount: 500 }, { method: 'FIADO', amount: 690 }] })).toBe(true);
    expect(hasCreditTender({ payments: [{ method: 'EFECTIVO', amount: 500 }, { method: 'TARJETA_DEBITO', amount: 690 }] })).toBe(false);
    expect(hasCreditTender({ paymentMethod: 'EFECTIVO' })).toBe(false);
  });

  it('la parte fiada no pide efectivo y queda separada de lo cobrado', () => {
    expect(resolveTenders({ paymentMethod: 'FIADO' }, 2380)).toMatchObject({ ok: true, cashPortion: 0, change: 0, creditPortion: 2380, documentMethod: 'FIADO' });
    expect(resolveTenders({ payments: [{ method: 'EFECTIVO', amount: 600 }, { method: 'FIADO', amount: 590 }], cashReceived: 1000 }, 1190))
      .toMatchObject({ ok: true, cashPortion: 600, change: 400, creditPortion: 590, documentMethod: 'MIXTO' });
    expect(resolveTenders({ paymentMethod: 'TARJETA_DEBITO' }, 1190)).toMatchObject({ creditPortion: 0 });
    expect(posPaymentMethodLabel('FIADO')).toBe('Fiado');
    expect(posSaleSchema.safeParse({ items, paymentMethod: 'FIADO' }).success).toBe(true);
  });

  it('el cobro de una deuda no acepta «fiado» como medio y exige el efectivo recibido', () => {
    expect(posDebtCollectionSchema.safeParse({ customerRut: '12.345.678-5', payments: [{ method: 'TARJETA_DEBITO', amount: 1000 }] }).success).toBe(true);
    expect(posDebtCollectionSchema.safeParse({ customerRut: '12.345.678-5', payments: [{ method: 'FIADO', amount: 1000 }] }).success).toBe(false);
    expect(posDebtCollectionSchema.safeParse({ customerRut: '12.345.678-5', payments: [{ method: 'EFECTIVO', amount: 1000 }] }).success).toBe(false);
    expect(posDebtCollectionSchema.safeParse({ customerRut: '12.345.678-5', payments: [] }).success).toBe(false);
  });

  it('reparte el pago desde el documento más antiguo; una parte puede cubrir varios', () => {
    const documents = [{ id: 'a', pending: 2380 }, { id: 'b', pending: 590 }];
    expect(allocateDebtPayment(documents, [{ amount: 2000 }, { amount: 500 }])).toEqual([
      [{ documentId: 'a', amount: 2000 }],
      [{ documentId: 'a', amount: 380 }, { documentId: 'b', amount: 120 }],
    ]);
    expect(allocateDebtPayment(documents, [{ amount: 2970 }])).toEqual([[{ documentId: 'a', amount: 2380 }, { documentId: 'b', amount: 590 }]]);
    expect(() => allocateDebtPayment(documents, [{ amount: 2971 }])).toThrow('El pago supera lo que el cliente debe');
    // Los documentos que ya no deben nada se saltan.
    expect(allocateDebtPayment([{ id: 'x', pending: 0 }, ...documents], [{ amount: 100 }])).toEqual([[{ documentId: 'a', amount: 100 }]]);
  });

  it('el efectivo de los cobros de deuda entra al esperado; el terminal suma ventas y cobros', () => {
    expect(computeExpectedAmount({ initialAmount: 10_000, cashSales: 600, inflows: 0, outflows: 0, cashCollections: 2000 })).toBe(12_600);
    expect(mergeMethodTotals(
      [{ method: 'TARJETA_DEBITO', total: 1190 }, { method: 'FIADO', total: 2970 }],
      [{ method: 'TARJETA_DEBITO', total: 500 }, { method: 'EFECTIVO', total: 2000 }],
    )).toEqual([{ method: 'TARJETA_DEBITO', total: 1690 }, { method: 'FIADO', total: 2970 }, { method: 'EFECTIVO', total: 2000 }]);
  });
});
