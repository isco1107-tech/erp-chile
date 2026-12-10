/**
 * Correo de una campaña del club de clientes (función pura, sin datos).
 *
 * La Ley del Consumidor (19.496, art. 28 B) pide que cada correo promocional
 * indique de qué trata (el asunto), quién lo envía y una forma de pedir que no
 * le envíen más: por eso el pie con la empresa y el enlace de baja no son
 * opcionales. Todo lo que escribe la empresa va escapado.
 */
import { escapeHtml } from '@/lib/email/templates';
import { formatCurrency as formatPesos } from '@/lib/chile/tax';
import { buildDisplayMoney } from '@/lib/currency/display';

const BRAND = '#12161f';

export interface CampaignEmailProduct {
  name: string;
  /** Precio de venta con impuesto, en la unidad menor de la moneda base. */
  grossPrice: number;
  imageUrl?: string | null;
}

export interface CampaignEmailInput {
  companyName: string;
  /** Identificador tributario de la empresa (RUT en Chile), si lo tiene. */
  companyTaxId?: string | null;
  baseCurrency?: string;
  subject: string;
  intro: string;
  products: CampaignEmailProduct[];
  /** «Válido hasta el 15 de diciembre» (ya formateado), o nada. */
  validUntilLabel?: string | null;
  /** Primer nombre del socio para el saludo; vacío = saludo sin nombre. */
  firstName?: string;
  unsubscribeUrl: string;
}

function money(baseCurrency: string | undefined): (value: number) => string {
  return baseCurrency && baseCurrency !== 'CLP' ? buildDisplayMoney(baseCurrency, baseCurrency, null).formatBase : formatPesos;
}

const safeUrl = (url: string | null | undefined): string | null => (url && /^https:\/\//i.test(url) ? escapeHtml(url) : null);

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p style="margin:0 0 14px;">${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function buildCampaignEmail(input: CampaignEmailInput): { subject: string; html: string; text: string } {
  const format = money(input.baseCurrency);
  const greeting = input.firstName ? `Hola ${input.firstName}:` : 'Hola:';
  const unsubscribe = safeUrl(input.unsubscribeUrl) ?? escapeHtml(input.unsubscribeUrl);
  const sender = `${input.companyName}${input.companyTaxId ? ` (RUT ${input.companyTaxId})` : ''}`;

  const productRows = input.products
    .map((product) => {
      const image = safeUrl(product.imageUrl);
      return `<tr>
                <td style="padding:10px 0;border-top:1px solid #e2e8f0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
                    ${image ? `<td width="72" style="padding-right:12px;vertical-align:middle;"><img src="${image}" alt="" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:8px;border:1px solid #e2e8f0;"></td>` : ''}
                    <td style="vertical-align:middle;font-size:15px;color:#1f2933;">${escapeHtml(product.name)}</td>
                    <td align="right" style="vertical-align:middle;font-size:16px;font-weight:700;color:${BRAND};white-space:nowrap;padding-left:12px;">${escapeHtml(format(product.grossPrice))}</td>
                  </tr></table>
                </td>
              </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="es">
<body style="margin:0;padding:0;background:#f4f6f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:${BRAND};padding:20px 24px;">
              <p style="margin:0;color:#ffffff;font-size:18px;font-weight:700;">${escapeHtml(input.companyName)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;color:#1f2933;font-size:15px;line-height:1.6;">
              <p style="margin:0 0 14px;">${escapeHtml(greeting)}</p>
              ${paragraphs(input.intro)}
              ${productRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;">${productRows}</table>` : ''}
              ${input.validUntilLabel ? `<p style="margin:14px 0 0;color:#64748b;font-size:13px;">${escapeHtml(input.validUntilLabel)}. Precios con impuesto incluido, sujetos a stock.</p>` : productRows ? '<p style="margin:14px 0 0;color:#64748b;font-size:13px;">Precios con impuesto incluido, sujetos a stock.</p>' : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px;line-height:1.5;">
              Te escribe ${escapeHtml(sender)}. Recibes este correo porque te inscribiste en su club de clientes y aceptaste recibir ofertas por correo.<br>
              <a href="${unsubscribe}" style="color:${BRAND};">No quiero recibir más ofertas</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    greeting,
    '',
    input.intro.trim(),
    ...(input.products.length > 0 ? ['', ...input.products.map((product) => `- ${product.name}: ${format(product.grossPrice)}`)] : []),
    ...(input.validUntilLabel ? ['', `${input.validUntilLabel}. Precios con impuesto incluido, sujetos a stock.`] : []),
    '',
    '—',
    `Te escribe ${sender}. Recibes este correo porque te inscribiste en su club de clientes y aceptaste recibir ofertas por correo.`,
    `Para no recibir más ofertas: ${input.unsubscribeUrl}`,
  ].join('\n');

  return { subject: input.subject.trim(), html, text };
}
