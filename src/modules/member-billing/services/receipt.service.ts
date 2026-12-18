import 'server-only';

import { sendEmail } from '@/lib/email/mailer';
import { captureException } from '@/lib/observability';
import { baseMoneyFormatter } from '@/modules/currency/company-money';
import { buildBillingReceiptPdf, formatReceiptNo, mergeReceiptPdfs, receiptFilename, receiptsFilename, type ReceiptPdfData } from '@/lib/member-billing/receipt-pdf';
import { PAYMENT_METHOD_LABELS } from '../schema';
import { BillingError, getReceiptData, type BillingReceiptData } from './member-billing.service';

const isoToLabel = (iso: string) => iso.split('-').reverse().join('-');
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

function toPdfData(data: BillingReceiptData): ReceiptPdfData {
  const money = baseMoneyFormatter(data.baseCurrency);
  return {
    receiptNo: data.receiptNo,
    companyName: data.companyName,
    companyRut: data.companyRut,
    personName: data.personName,
    personRut: data.personRut,
    concept: data.concept,
    installmentLabel: data.installmentLabel,
    paidOnLabel: isoToLabel(data.paidOnIso),
    methodLabel: PAYMENT_METHOD_LABELS[data.method as keyof typeof PAYMENT_METHOD_LABELS] ?? data.method,
    amountLabel: money(data.amount),
    chargeAmountLabel: money(data.chargeAmount),
    pendingAfterLabel: money(data.chargePendingAfter),
    isFullyPaid: data.chargePendingAfter === 0,
    operationRef: data.operationRef,
    bankAccountLabel: data.bankAccountLabel,
    note: data.note,
  };
}

/** PDF del comprobante de un pago de la empresa; `null` si el pago no existe. */
export async function buildReceiptForPayment(companyId: string, paymentId: string): Promise<{ pdf: Uint8Array; filename: string; data: BillingReceiptData } | null> {
  const data = await getReceiptData(companyId, paymentId);
  if (!data) return null;
  return { pdf: await buildBillingReceiptPdf(toPdfData(data)), filename: receiptFilename(data.receiptNo), data };
}

/** Envía el comprobante (PDF adjunto) al correo de la persona. */
export async function sendReceiptEmail(companyId: string, paymentId: string): Promise<void> {
  const built = await buildReceiptForPayment(companyId, paymentId);
  if (!built) throw new BillingError('El pago no existe');
  if (!built.data.personEmail) throw new BillingError('La persona no tiene correo anotado');
  await deliverReceipt(companyId, built);
}

/**
 * Envío automático al registrar un pago. NUNCA lanza: el pago ya está guardado y un
 * correo (I/O externo) no puede influir en eso. `no-email` = la persona no tiene correo.
 */
export async function sendReceiptEmailAfterPayment(companyId: string, paymentId: string): Promise<'sent' | 'no-email' | 'failed'> {
  try {
    const built = await buildReceiptForPayment(companyId, paymentId);
    if (!built) return 'failed';
    if (!built.data.personEmail) return 'no-email';
    await deliverReceipt(companyId, built);
    return 'sent';
  } catch (error) {
    captureException(error, { module: 'socios-cobros', companyId, extra: { action: 'autoSendReceipt', paymentId } });
    return 'failed';
  }
}

/**
 * Envío automático tras un pago repartido en varios cobros: UN correo con todos
 * los comprobantes juntos en un PDF (una página por cobro). Nunca lanza, igual
 * que `sendReceiptEmailAfterPayment`.
 */
export async function sendBulkReceiptEmailAfterPayment(companyId: string, paymentIds: readonly string[]): Promise<'sent' | 'no-email' | 'failed'> {
  if (paymentIds.length === 1) return sendReceiptEmailAfterPayment(companyId, paymentIds[0]!);
  try {
    const built: NonNullable<Awaited<ReturnType<typeof buildReceiptForPayment>>>[] = [];
    for (const id of paymentIds) {
      const receipt = await buildReceiptForPayment(companyId, id);
      if (!receipt) return 'failed';
      built.push(receipt);
    }
    const first = built[0]?.data;
    if (!first) return 'failed';
    if (!first.personEmail) return 'no-email';

    const money = baseMoneyFormatter(first.baseCurrency);
    const total = built.reduce((sum, b) => sum + b.data.amount, 0);
    const numbers = built.map((b) => b.data.receiptNo);
    const lowest = Math.min(...numbers);
    const highest = Math.max(...numbers);
    const lines = built.map(({ data }) => ({
      label: `${data.concept}${data.installmentLabel ? ` (${data.installmentLabel})` : ''}`,
      detail: `${money(data.amount)} · comprobante ${formatReceiptNo(data.receiptNo)}${data.chargePendingAfter > 0 ? ` · queda ${money(data.chargePendingAfter)}` : ''}`,
    }));
    const subject = `Comprobantes de pago ${formatReceiptNo(lowest)} a ${formatReceiptNo(highest)} — ${first.companyName}`;
    const text = [
      `Hola ${first.personName}, recibimos tu pago de ${money(total)}, aplicado a ${built.length} cobros:`,
      ...lines.map((l) => `- ${l.label}: ${l.detail}`),
      'Adjuntamos los comprobantes en un solo PDF.',
    ].join('\n');
    const html = `<!doctype html><html lang="es"><body style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#12161f;">
<p>Hola ${escapeHtml(first.personName)},</p>
<p>Recibimos tu pago de <strong>${escapeHtml(money(total))}</strong>, aplicado a ${built.length} cobros:</p>
<ul>${lines.map((l) => `<li>${escapeHtml(l.label)}: ${escapeHtml(l.detail)}</li>`).join('')}</ul>
<p>Adjuntamos los comprobantes en un solo PDF.</p>
<p style="color:#64748b;font-size:12px;">${escapeHtml(first.companyName)} · RUT ${escapeHtml(first.companyRut)}</p>
</body></html>`;
    const delivery = await sendEmail({
      to: first.personEmail,
      subject,
      html,
      text,
      companyId,
      attachments: [{ filename: receiptsFilename(lowest, highest), content: Buffer.from(await mergeReceiptPdfs(built.map((b) => b.pdf))), contentType: 'application/pdf' }],
    });
    return delivery.status === 'failed' ? 'failed' : 'sent';
  } catch (error) {
    captureException(error, { module: 'socios-cobros', companyId, extra: { action: 'autoSendBulkReceipt', payments: paymentIds.length } });
    return 'failed';
  }
}

async function deliverReceipt(companyId: string, built: NonNullable<Awaited<ReturnType<typeof buildReceiptForPayment>>>): Promise<void> {
  const { data } = built;
  const money = baseMoneyFormatter(data.baseCurrency);
  const subject = `Comprobante de pago ${formatReceiptNo(data.receiptNo)} — ${data.companyName}`;
  const text = `Hola ${data.personName}, recibimos tu pago de ${money(data.amount)} por «${data.concept}». Adjuntamos el comprobante ${formatReceiptNo(data.receiptNo)}.`;
  const html = `<!doctype html><html lang="es"><body style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#12161f;">
<p>Hola ${escapeHtml(data.personName)},</p>
<p>Recibimos tu pago de <strong>${escapeHtml(money(data.amount))}</strong> por «${escapeHtml(data.concept)}».</p>
<p>Adjuntamos tu comprobante ${escapeHtml(formatReceiptNo(data.receiptNo))}.</p>
<p style="color:#64748b;font-size:12px;">${escapeHtml(data.companyName)} · RUT ${escapeHtml(data.companyRut)}</p>
</body></html>`;
  const delivery = await sendEmail({
    to: data.personEmail!,
    subject,
    html,
    text,
    companyId,
    attachments: [{ filename: built.filename, content: Buffer.from(built.pdf), contentType: 'application/pdf' }],
  });
  if (delivery.status === 'failed') throw new BillingError('No se pudo enviar el correo. Intenta de nuevo');
}
