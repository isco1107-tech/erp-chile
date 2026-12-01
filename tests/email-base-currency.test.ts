import { buildPaymentReminderEmail } from '@/lib/email/templates';

const doc = { dteLabel: 'Factura', folio: 12, dueDate: new Date('2026-12-10T12:00:00Z'), amount: 123456, daysOverdue: 3 };

function input(baseCurrency?: string) {
  return {
    ...(baseCurrency ? { baseCurrency } : {}),
    companyName: 'Acme',
    companyRut: '1-9',
    customerName: 'Cliente',
    documents: [doc],
    totalDue: 123456,
  } as Parameters<typeof buildPaymentReminderEmail>[0];
}

describe('correos con dinero en la moneda base de la empresa', () => {
  it('sin moneda, o en pesos, salen como siempre', () => {
    for (const email of [buildPaymentReminderEmail(input()), buildPaymentReminderEmail(input('CLP'))]) {
      expect(email.text).toContain('$123.456');
      expect(email.html).toContain('$123.456');
    }
  });

  it('en una moneda con centavos, el monto guardado es la unidad menor', () => {
    const email = buildPaymentReminderEmail(input('USD'));
    // 123.456 centavos = 1.234,56 dólares
    expect(email.text).toContain('1.234,56');
    expect(email.html).toContain('1.234,56');
    expect(email.text).not.toContain('123.456');
  });
});
