import type { Prisma } from '@prisma/client';
import { registerSalesPayment, registerPurchasePayment } from '@/modules/treasury/services/treasury.service';
import type { CreateAuditLogInput } from '@/lib/auth/audit';
import { paymentConfirmedEventSchema, type PaymentConfirmedEvent } from '../schema';
import { NON_RECEIVABLE_DTE_TYPES } from '@/modules/sales/schema';
import { cleanRut } from '@/lib/chile/rut';

export class UnhandledEventTypeError extends Error {}
export class DocumentNotFoundError extends Error {}
export class InvalidEventPayloadError extends Error {}

/**
 * Ejecuta un evento entrante ya autenticado (companyId resuelto desde el
 * token, ver `n8n-secret.service.ts`) y ya reclamado como no-duplicado (ver
 * `route.ts`). Cada `case` reusa el mismo servicio de Tesorería que usaría
 * la Server Action manual (`treasury.actions.ts`) — el webhook no
 * reimplementa la lógica de negocio, solo la dispara.
 *
 * `tx` es el cliente de la transacción de Prisma abierta en `route.ts`, que
 * envuelve tanto este efecto de negocio como `markWebhookEventProcessed`:
 * si el pago se aplica pero el evento no llega a marcarse como procesado (o
 * viceversa), ambos revierten juntos — evita que un reintento con el mismo
 * `eventId` vuelva a aplicar el pago (OP-06).
 */
/**
 * La bitácora viaja en el resultado en vez de escribirse acá: el handler corre
 * dentro de la transacción del webhook, y `createAuditLog` usa su propia
 * conexión. Escribirla antes del commit dejaba registrado un pago que un
 * rollback posterior deshacía. La ruta la escribe después de confirmar.
 */
export interface N8nHandlerResult {
  summary: string;
  audit?: CreateAuditLogInput;
}

export async function handleN8nWebhookEvent(
  companyId: string,
  eventType: string,
  rawPayload: Record<string, unknown>,
  tx: Prisma.TransactionClient
): Promise<N8nHandlerResult> {
  switch (eventType) {
    case 'payment.confirmed': {
      const parsed = paymentConfirmedEventSchema.safeParse(rawPayload);
      if (!parsed.success) {
        throw new InvalidEventPayloadError(parsed.error.issues.map((i) => i.message).join('; '));
      }
      return handlePaymentConfirmed(companyId, parsed.data, tx);
    }
    default:
      throw new UnhandledEventTypeError(`No hay una acción configurada para el evento "${eventType}"`);
  }
}

async function handlePaymentConfirmed(
  companyId: string,
  data: PaymentConfirmedEvent,
  tx: Prisma.TransactionClient
): Promise<N8nHandlerResult> {
  const paymentInput = {
    amount: data.amount,
    paymentMethod: data.paymentMethod,
    paymentDate: data.paymentDate,
    referenceNumber: data.referenceNumber,
    bankAccount: data.bankAccount,
    notes: data.notes ?? 'Conciliado automáticamente vía n8n',
  };

  if (data.documentType === 'sales') {
    const folioNumber = Number(data.folio);
    if (!Number.isInteger(folioNumber) || folioNumber <= 0) throw new InvalidEventPayloadError('El folio de venta debe ser un número entero');

    // El folio se repite entre tipos (Factura #120 y Boleta #120) y antes se
    // tomaba el primero que apareciera: el cobro podía caer en el documento
    // equivocado. Solo documentos vigentes que son cuenta por cobrar.
    const candidates = await tx.salesDocument.findMany({
      where: {
        companyId,
        folio: folioNumber,
        status: 'ISSUED',
        dteType: data.dteType ? data.dteType : { notIn: [...NON_RECEIVABLE_DTE_TYPES, 'NOTA_CREDITO_61'] },
        ...(data.contactRut ? { contact: { rutClean: cleanRut(data.contactRut) } } : {}),
      },
      select: { id: true },
      take: 2,
    });
    if (candidates.length === 0) throw new DocumentNotFoundError(`No se encontró un documento de venta vigente con folio ${data.folio}`);
    if (candidates.length > 1) {
      throw new InvalidEventPayloadError(`El folio ${data.folio} corresponde a más de un documento de venta: envía también "dteType" (o "contactRut") para saber cuál se pagó`);
    }
    const doc = candidates[0]!;

    const payment = await registerSalesPayment(companyId, doc.id, paymentInput, tx);

    return {
      summary: `Cobro de ${data.amount} registrado en venta folio ${data.folio}`,
      audit: {
        companyId,
        userEmail: 'n8n-webhook',
        action: 'CREATE',
        entity: 'Payment',
        entityId: payment.id,
        metadata: { source: 'n8n', eventType: 'payment.confirmed', salesDocumentId: doc.id, folio: data.folio, amount: data.amount },
      },
    };
  }

  // El folio de compra es del proveedor: dos proveedores tienen su propia
  // factura #500. Sin el RUT el pago podía ir al proveedor equivocado; si el
  // folio calza con más de una compra vigente, se exige `contactRut`.
  const candidates = await tx.purchaseDocument.findMany({
    where: {
      companyId,
      folio: data.folio,
      status: 'ISSUED',
      documentType: { not: 'NOTA_CREDITO' },
      ...(data.contactRut ? { contact: { rutClean: cleanRut(data.contactRut) } } : {}),
    },
    select: { id: true },
    take: 2,
  });
  if (candidates.length === 0) throw new DocumentNotFoundError(`No se encontró un documento de compra vigente con folio ${data.folio}`);
  if (candidates.length > 1) {
    throw new InvalidEventPayloadError(`El folio ${data.folio} corresponde a compras de más de un proveedor: envía también "contactRut" para saber cuál se pagó`);
  }
  const doc = candidates[0]!;

  const payment = await registerPurchasePayment(companyId, doc.id, paymentInput, tx);

  return {
    summary: `Pago de ${data.amount} registrado en compra folio ${data.folio}`,
    audit: {
      companyId,
      userEmail: 'n8n-webhook',
      action: 'CREATE',
      entity: 'Payment',
      entityId: payment.id,
      metadata: { source: 'n8n', eventType: 'payment.confirmed', purchaseDocumentId: doc.id, folio: data.folio, amount: data.amount },
    },
  };
}
