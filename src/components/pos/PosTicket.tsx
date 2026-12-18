'use client';

import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { ticketHeading, type TicketData, type TicketLine } from '@/lib/pos/ticket';
import { usePosHardware } from './hardware/PosHardwareProvider';

export type { TicketData, TicketLine };

/**
 * Ticket de 80mm.
 *
 * Solo existe al imprimir: en pantalla va oculto (`hidden print:block`) y las
 * reglas de `@media print` en globals.css ocultan el resto de la aplicación.
 * El ancho de página se fija en `80mm auto` para que la impresora térmica no
 * escale el contenido a tamaño carta.
 *
 * Los mensajes propios (encabezado y pie) y las copias salen de la
 * configuración de ESTE equipo («Cajón e impresora»), igual que en ESC/POS.
 */
export default function PosTicket({ data }: { data: TicketData }) {
  const { config } = usePosHardware();
  return (
    <div className="pos-ticket hidden print:block">
      <TicketCopy data={data} header={config.ticketHeader} footer={config.ticketFooter} />
      {config.copies === 2 && (
        <div className="ticket-copy">
          <TicketCopy data={data} header={config.ticketHeader} footer={config.ticketFooter} copyLabel="COPIA" />
        </div>
      )}
    </div>
  );
}

function TicketCopy({ data, header, footer, copyLabel }: { data: TicketData; header: string; footer: string; copyLabel?: string }) {
  const { formatBase: formatCurrency } = useMoney();
  const heading = ticketHeading(data);
  const headerText = header.trim();
  const footerText = footer.trim();
  return (
    <>
      <div className="ticket-center">
        <p className="ticket-strong">{data.companyName}</p>
        <p>RUT {data.companyRut}</p>
        {data.companyAddress && <p>{data.companyAddress}</p>}
        {headerText && <p className="ticket-message">{headerText}</p>}
      </div>

      <div className="ticket-divider" />

      <div className="ticket-center">
        <p className="ticket-strong">{heading.title}</p>
        {copyLabel && <p className="ticket-total">* {copyLabel} *</p>}
        <p>N° {data.folio ?? '-'}</p>
        <p>{heading.notice}</p>
      </div>

      <div className="ticket-divider" />

      <p>Fecha: {data.issuedAt.toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>
      <p>Atiende: {data.cashierName}</p>
      <p>Cliente: {data.customerName}</p>
      <p>RUT: {data.customerRut}</p>

      <div className="ticket-divider" />

      {/*
        Precio unitario y total de línea van ambos en NETO, y el IVA se suma una
        sola vez al pie. Mezclar unitario neto con total bruto hacía que
        cantidad × precio ≠ total en el papel, y el cliente que multiplica ve un
        error que no existe.
      */}
      {data.lines.map((line, i) => (
        <div key={`${line.sku ?? line.description}-${i}`} className="ticket-line">
          <p>{line.description}</p>
          <div className="ticket-row">
            <span>
              {line.quantity} x {formatCurrency(line.unitPrice)}
              {line.isExempt ? ' (E)' : ''}
            </span>
            <span>{formatCurrency(line.subtotal)}</span>
          </div>
        </div>
      ))}

      <div className="ticket-divider" />

      <div className="ticket-row">
        <span>Neto</span>
        <span>{formatCurrency(data.netAmount)}</span>
      </div>
      {data.exemptAmount > 0 && (
        <div className="ticket-row">
          <span>Exento (E)</span>
          <span>{formatCurrency(data.exemptAmount)}</span>
        </div>
      )}
      <div className="ticket-row">
        <span>IVA 19%</span>
        <span>{formatCurrency(data.ivaAmount)}</span>
      </div>
      <div className="ticket-row ticket-total">
        <span>TOTAL</span>
        <span>{formatCurrency(data.totalAmount)}</span>
      </div>

      <div className="ticket-divider" />

      <div className="ticket-row">
        <span>Pago</span>
        <span>{data.paymentMethodLabel}</span>
      </div>
      {data.tenders && data.tenders.length > 1 && data.tenders.map((tender, i) => (
        <div key={`${tender.label}-${i}`} className="ticket-row">
          <span>&nbsp;&nbsp;{tender.label}</span>
          <span>{formatCurrency(tender.amount)}</span>
        </div>
      ))}
      {data.cashReceived !== undefined && (
        <div className="ticket-row">
          <span>Efectivo</span>
          <span>{formatCurrency(data.cashReceived)}</span>
        </div>
      )}
      {data.changeDue !== undefined && data.changeDue > 0 && (
        <div className="ticket-row ticket-strong">
          <span>Vuelto</span>
          <span>{formatCurrency(data.changeDue)}</span>
        </div>
      )}

      <div className="ticket-divider" />
      <div className="ticket-center">
        {footerText && <p className="ticket-message">{footerText}</p>}
        <p className="ticket-small">Documento emitido por sistema ERP</p>
      </div>
    </>
  );
}
