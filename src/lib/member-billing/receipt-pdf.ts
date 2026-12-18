/**
 * Comprobante de pago de Socios y Cobros (PDF, una página A4).
 *
 * NO es un documento tributario: no lleva folio SII ni timbre. Acredita que la
 * empresa recibió el pago y a qué cobro se aplicó. Si la persona necesita boleta
 * o factura, se emite aparte desde Ventas. Los montos llegan ya formateados
 * (la empresa puede llevar otra moneda base) y las fechas como día calendario.
 */

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface ReceiptPdfData {
  receiptNo: number;
  companyName: string;
  companyRut: string;
  personName: string;
  personRut: string | null;
  concept: string;
  installmentLabel: string | null;
  /** «05-01-2027». */
  paidOnLabel: string;
  methodLabel: string;
  amountLabel: string;
  chargeAmountLabel: string;
  pendingAfterLabel: string;
  isFullyPaid: boolean;
  operationRef: string | null;
  bankAccountLabel: string | null;
  note: string | null;
}

export const formatReceiptNo = (n: number) => `N° ${String(n).padStart(6, '0')}`;
export const receiptFilename = (n: number) => `comprobante-pago-${String(n).padStart(6, '0')}.pdf`;

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const INK = rgb(0.07, 0.086, 0.12); // #12161f
const GOLD = rgb(0.86, 0.75, 0.46); // #dbc076
const MUTED = rgb(0.4, 0.42, 0.46);
const RULE = rgb(0.85, 0.86, 0.88);

/** Las fuentes estándar solo codifican Latin-1: un emoji o comilla tipográfica haría lanzar `drawText`. */
export function pdfSafe(value: string): string {
  return value
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export async function buildBillingReceiptPdf(data: ReceiptPdfData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Comprobante de pago ${formatReceiptNo(data.receiptNo)}`);
  pdf.setAuthor(pdfSafe(data.companyName));
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 110, width: PAGE_WIDTH, height: 110, color: INK });
  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 114, width: PAGE_WIDTH, height: 4, color: GOLD });
  page.drawText(pdfSafe(data.companyName).slice(0, 48), { x: MARGIN, y: PAGE_HEIGHT - 52, size: 18, font: bold, color: rgb(1, 1, 1) });
  page.drawText(pdfSafe(`RUT ${data.companyRut}`), { x: MARGIN, y: PAGE_HEIGHT - 72, size: 10, font, color: rgb(0.8, 0.82, 0.86) });
  const title = 'COMPROBANTE DE PAGO';
  page.drawText(title, { x: PAGE_WIDTH - MARGIN - bold.widthOfTextAtSize(title, 12), y: PAGE_HEIGHT - 52, size: 12, font: bold, color: GOLD });
  const number = formatReceiptNo(data.receiptNo);
  page.drawText(number, { x: PAGE_WIDTH - MARGIN - bold.widthOfTextAtSize(number, 16), y: PAGE_HEIGHT - 74, size: 16, font: bold, color: rgb(1, 1, 1) });

  let y = PAGE_HEIGHT - 160;
  const row = (label: string, value: string) => {
    page.drawText(label, { x: MARGIN, y, size: 10, font, color: MUTED });
    page.drawText(pdfSafe(value).slice(0, 70), { x: MARGIN + 150, y, size: 10.5, font: bold, color: INK });
    y -= 20;
  };

  row('Fecha de pago', data.paidOnLabel);
  row('Recibido de', data.personName);
  if (data.personRut) row('RUT', data.personRut);
  row('Medio de pago', data.methodLabel);
  if (data.bankAccountLabel) row('Cuenta de destino', data.bankAccountLabel);
  if (data.operationRef) row('N° de operación', data.operationRef);

  y -= 14;
  page.drawText('Detalle', { x: MARGIN, y, size: 12, font: bold, color: INK });
  y -= 18;
  page.drawLine({ start: { x: MARGIN, y: y + 6 }, end: { x: PAGE_WIDTH - MARGIN, y: y + 6 }, thickness: 1, color: RULE });
  page.drawText('Concepto', { x: MARGIN, y: y - 8, size: 9, font: bold, color: MUTED });
  page.drawText('Monto', { x: PAGE_WIDTH - MARGIN - bold.widthOfTextAtSize('Monto', 9), y: y - 8, size: 9, font: bold, color: MUTED });
  y -= 28;

  const concept = data.installmentLabel ? `${data.concept} (${data.installmentLabel})` : data.concept;
  page.drawText(pdfSafe(concept).slice(0, 70), { x: MARGIN, y, size: 10.5, font, color: INK });
  page.drawText(pdfSafe(data.amountLabel), { x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(pdfSafe(data.amountLabel), 10.5), y, size: 10.5, font, color: INK });
  y -= 20;
  page.drawLine({ start: { x: MARGIN, y: y + 8 }, end: { x: PAGE_WIDTH - MARGIN, y: y + 8 }, thickness: 1, color: RULE });
  y -= 12;
  const total = pdfSafe(data.amountLabel);
  page.drawText('Total pagado', { x: MARGIN, y, size: 12, font: bold, color: INK });
  page.drawText(total, { x: PAGE_WIDTH - MARGIN - bold.widthOfTextAtSize(total, 14), y, size: 14, font: bold, color: INK });
  y -= 30;

  page.drawText(`Valor del cobro: ${pdfSafe(data.chargeAmountLabel)}`, { x: MARGIN, y, size: 10, font, color: MUTED });
  y -= 15;
  page.drawText(data.isFullyPaid ? 'Cobro pagado en su totalidad.' : `Saldo pendiente de este cobro: ${pdfSafe(data.pendingAfterLabel)}`, { x: MARGIN, y, size: 10, font: bold, color: INK });
  y -= 22;
  if (data.note) {
    page.drawText(`Nota: ${pdfSafe(data.note).slice(0, 90)}`, { x: MARGIN, y, size: 9.5, font, color: MUTED });
  }

  const footer = ['Este comprobante acredita la recepción del pago indicado.', 'No es un documento tributario (boleta o factura).'];
  let footerY = MARGIN + 14;
  for (const line of footer) {
    page.drawText(line, { x: MARGIN, y: footerY, size: 8.5, font, color: MUTED });
    footerY -= 12;
  }
  return pdf.save();
}

/** Nombre del archivo que junta varios comprobantes de un mismo pago repartido. */
export const receiptsFilename = (first: number, last: number) =>
  first === last ? receiptFilename(first) : `comprobantes-pago-${String(first).padStart(6, '0')}-${String(last).padStart(6, '0')}.pdf`;

/** Une varios comprobantes (cada uno su página) en un solo PDF, en el orden dado. */
export async function mergeReceiptPdfs(pdfs: readonly Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const bytes of pdfs) {
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  return merged.save();
}
