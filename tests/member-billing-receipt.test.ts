import { buildBillingReceiptPdf, formatReceiptNo, pdfSafe, receiptFilename, type ReceiptPdfData } from '@/lib/member-billing/receipt-pdf';

const data: ReceiptPdfData = {
  receiptNo: 42,
  companyName: 'Club Deportivo Los Aromos',
  companyRut: '76.123.987-2',
  personName: 'María González 😀',
  personRut: '12.345.678-5',
  concept: 'Mensualidad',
  installmentLabel: 'Cuota 2 de 6',
  paidOnLabel: '05-01-2027',
  methodLabel: 'Transferencia',
  amountLabel: '$35.000',
  chargeAmountLabel: '$35.000',
  pendingAfterLabel: '$0',
  isFullyPaid: true,
  operationRef: '884512',
  bankAccountLabel: 'Cuenta corriente · 123',
  note: 'Pagó “en la secretaría”',
};

describe('Comprobante de pago de Socios y Cobros', () => {
  it('numera con ceros a la izquierda', () => {
    expect(formatReceiptNo(42)).toBe('N° 000042');
    expect(receiptFilename(42)).toBe('comprobante-pago-000042.pdf');
  });
  it('limpia caracteres que la fuente estándar del PDF no puede dibujar', () => {
    expect(pdfSafe('“hola” — 😀 ñandú')).toBe('"hola" - ñandú');
  });
  it('genera un PDF válido aunque el texto traiga emojis y comillas tipográficas', async () => {
    const pdf = await buildBillingReceiptPdf(data);
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  });
  it('también con saldo pendiente y sin datos opcionales', async () => {
    const pdf = await buildBillingReceiptPdf({ ...data, isFullyPaid: false, pendingAfterLabel: '$10.000', operationRef: null, bankAccountLabel: null, note: null, personRut: null, installmentLabel: null });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });
});
