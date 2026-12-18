/**
 * Al registrar un pago de Socios y Cobros, el comprobante sale solo por correo. Un correo
 * (I/O externo) jamás puede hacer fallar el pago: la función nunca lanza.
 */
const sendEmail = jest.fn();
const getReceiptData = jest.fn();
const captureException = jest.fn();

jest.mock('server-only', () => ({}));
jest.mock('@/lib/email/mailer', () => ({ sendEmail: (...args: unknown[]) => sendEmail(...args) }));
jest.mock('@/lib/observability', () => ({ captureException: (...args: unknown[]) => captureException(...args) }));
jest.mock('@/modules/currency/company-money', () => ({ baseMoneyFormatter: () => (n: number) => `$${n}` }));
jest.mock('@/modules/member-billing/services/member-billing.service', () => {
  class BillingError extends Error {}
  return { BillingError, getReceiptData: (...args: unknown[]) => getReceiptData(...args) };
});

import { PDFDocument } from 'pdf-lib';
import { sendBulkReceiptEmailAfterPayment, sendReceiptEmailAfterPayment } from '@/modules/member-billing/services/receipt.service';

const receipt = (personEmail: string | null) => ({
  receiptNo: 5,
  companyName: 'Club Los Aromos',
  companyRut: '76.123.987-2',
  baseCurrency: 'CLP',
  personName: 'María',
  personRut: null,
  personEmail,
  concept: 'Mensualidad',
  installmentLabel: null,
  paidOnIso: '2026-12-03',
  method: 'TRANSFER',
  amount: 35000,
  chargeAmount: 35000,
  chargePendingAfter: 0,
  operationRef: null,
  bankAccountLabel: null,
  note: null,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Comprobante automático al registrar un pago', () => {
  it('lo envía con el PDF adjunto cuando la persona tiene correo', async () => {
    getReceiptData.mockResolvedValue(receipt('maria@example.com'));
    sendEmail.mockResolvedValue({ status: 'sent' });
    await expect(sendReceiptEmailAfterPayment('c1', 'p1')).resolves.toBe('sent');
    const args = sendEmail.mock.calls[0][0];
    expect(args.to).toBe('maria@example.com');
    expect(args.attachments[0].contentType).toBe('application/pdf');
  });

  it('sin correo anotado no envía nada', async () => {
    getReceiptData.mockResolvedValue(receipt(null));
    await expect(sendReceiptEmailAfterPayment('c1', 'p1')).resolves.toBe('no-email');
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('si el correo falla no lanza: avisa y reporta a observabilidad', async () => {
    getReceiptData.mockResolvedValue(receipt('maria@example.com'));
    sendEmail.mockResolvedValue({ status: 'failed' });
    await expect(sendReceiptEmailAfterPayment('c1', 'p1')).resolves.toBe('failed');
    expect(captureException).toHaveBeenCalled();
  });

  it('si algo revienta (base de datos, mailer) tampoco lanza', async () => {
    getReceiptData.mockRejectedValue(new Error('base de datos caída'));
    await expect(sendReceiptEmailAfterPayment('c1', 'p1')).resolves.toBe('failed');
  });
});

describe('Pago repartido en varios cobros: un solo correo', () => {
  it('junta los comprobantes en un PDF (una página por cobro) y los lista en el correo', async () => {
    getReceiptData
      .mockResolvedValueOnce({ ...receipt('maria@example.com'), receiptNo: 12, concept: 'Mensualidad octubre', amount: 30000 })
      .mockResolvedValueOnce({ ...receipt('maria@example.com'), receiptNo: 13, concept: 'Mensualidad noviembre', amount: 10000, chargePendingAfter: 20000 });
    sendEmail.mockResolvedValue({ status: 'sent' });
    await expect(sendBulkReceiptEmailAfterPayment('c1', ['p1', 'p2'])).resolves.toBe('sent');
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const args = sendEmail.mock.calls[0][0];
    expect(args.subject).toContain('N° 000012 a N° 000013');
    expect(args.text).toContain('$40000');
    expect(args.text).toContain('queda $20000');
    expect(args.attachments).toHaveLength(1);
    expect(args.attachments[0].filename).toBe('comprobantes-pago-000012-000013.pdf');
    const merged = await PDFDocument.load(args.attachments[0].content);
    expect(merged.getPageCount()).toBe(2);
  });

  it('con un solo cobro usa el correo de siempre', async () => {
    getReceiptData.mockResolvedValue(receipt('maria@example.com'));
    sendEmail.mockResolvedValue({ status: 'sent' });
    await expect(sendBulkReceiptEmailAfterPayment('c1', ['p1'])).resolves.toBe('sent');
    expect(sendEmail.mock.calls[0][0].attachments[0].filename).toBe('comprobante-pago-000005.pdf');
  });

  it('sin correo o con fallo no lanza', async () => {
    getReceiptData.mockResolvedValue(receipt(null));
    await expect(sendBulkReceiptEmailAfterPayment('c1', ['p1', 'p2'])).resolves.toBe('no-email');
    getReceiptData.mockRejectedValue(new Error('base de datos caída'));
    await expect(sendBulkReceiptEmailAfterPayment('c1', ['p1', 'p2'])).resolves.toBe('failed');
    expect(captureException).toHaveBeenCalled();
  });
});
