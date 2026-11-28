import { prisma } from '@/lib/prisma';
import type { Contact, GoodsReceipt, GoodsReceiptItem, PurchaseOrder, Warehouse } from '@prisma/client';
import { applyStockIn, applyStockOut, lockProductsInOrder } from '@/modules/inventory/services/stock.service';
import { assertProductsNotConsigned } from '@/modules/inventory/services/consignment-guards';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { emitWorkflowEvent } from '@/lib/workflows/engine';
import type { GoodsReceiptCreateInput } from '../schema';
import { normalizeLotNumber, parseExpiryDate } from '@/lib/inventory/lots';
import { parseSerialList } from '@/lib/inventory/traceability';
import { registerReceiptSerialsTx, removeReceiptSerialsTx } from '@/modules/inventory/services/serial-flow.service';

export type GoodsReceiptWithItems = GoodsReceipt & { items: GoodsReceiptItem[] };
export type GoodsReceiptWithRelations = GoodsReceiptWithItems & {
  order: PurchaseOrder & { contact: Contact };
  warehouse: Warehouse;
};

/** Tolerancia para comparar cantidades `Float` acumuladas por sucesivas recepciones/facturas parciales — nunca igualdad estricta. */
export const QUANTITY_EPSILON = 0.0001;

export async function createGoodsReceipt(
  companyId: string,
  input: GoodsReceiptCreateInput
): Promise<GoodsReceiptWithItems> {
  let fullyReceived = false;
  const receipt = await prisma.$transaction(async (tx) => {
    // Lock sobre la OC: sin esto, dos recepciones concurrentes contra la
    // misma orden podrían ambas leer el mismo `receivedQuantity` "antes" y
    // sobre-recibir más de lo pactado.
    await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${input.orderId} AND "companyId" = ${companyId} FOR UPDATE`;

    const order = await tx.purchaseOrder.findFirst({ where: { id: input.orderId, companyId }, include: { items: true } });
    if (!order) throw new Error('Orden de compra no encontrada');
    if (order.status === 'DRAFT') throw new Error('Envíe la orden de compra antes de registrar una recepción');
    if (order.status === 'CANCELLED' || order.status === 'CLOSED') throw new Error('Esta orden está cerrada o anulada');

    const warehouse = await tx.warehouse.findFirst({ where: { id: input.warehouseId, companyId } });
    if (!warehouse) throw new Error('Bodega no encontrada');

    const itemsById = new Map(order.items.map((item) => [item.id, item]));

    // Varias líneas de la misma recepción pueden apuntar al mismo ítem de la
    // OC (p. ej. el mismo producto en dos bultos distintos del mismo camión):
    // hay que sumar la cantidad recibida por ítem de OC antes de comparar
    // contra lo pendiente, no validar cada línea por separado contra el
    // mismo saldo — si no, dos líneas de 50 c/u contra un saldo de 80
    // pasaban ambas el chequeo individual y sobre-recibían la OC.
    const receivedQuantityByOrderItem = new Map<string, number>();
    for (const line of input.items) {
      receivedQuantityByOrderItem.set(
        line.orderItemId,
        (receivedQuantityByOrderItem.get(line.orderItemId) ?? 0) + line.quantity
      );
    }

    for (const [orderItemId, totalQuantity] of receivedQuantityByOrderItem) {
      const orderItem = itemsById.get(orderItemId);
      if (!orderItem) throw new Error('Una de las líneas no pertenece a esta orden de compra');
      const remaining = orderItem.quantity - orderItem.receivedQuantity;
      if (totalQuantity > remaining + QUANTITY_EPSILON) {
        throw new Error(
          `No se puede recibir ${totalQuantity} de "${orderItem.description}": quedan ${remaining} unidades pendientes`
        );
      }
    }

    const seq = await tx.internalDocumentSequence.upsert({
      where: { companyId_kind: { companyId, kind: 'GOODS_RECEIPT' } },
      update: { currentFolio: { increment: 1 } },
      create: { companyId, kind: 'GOODS_RECEIPT', currentFolio: 1 },
    });

    const receipt = await tx.goodsReceipt.create({
      data: {
        companyId,
        orderId: input.orderId,
        warehouseId: input.warehouseId,
        folio: seq.currentFolio,
        notes: input.notes,
        items: {
          create: input.items.map((line) => {
            const orderItem = itemsById.get(line.orderItemId)!;
            return {
              companyId,
              orderItemId: line.orderItemId,
              productId: orderItem.productId,
              description: orderItem.description,
              quantity: line.quantity,
              // Copiado de la OC, no tecleado de nuevo: el matching de 3 vías
              // compara contra este mismo número más adelante.
              unitCost: orderItem.unitCost,
            };
          }),
        },
      },
      include: { items: true },
    });

    // Acá es donde realmente se mueve stock/PMP en el flujo de 3 vías — la
    // factura que llegue después y referencie esta OC ya no lo hará de nuevo.
    // Se recorre lo ingresado (no `receipt.items`, cuyo orden no está
    // garantizado) para que cada línea lleve su propio lote y vencimiento.
    await lockProductsInOrder(tx, companyId, input.items.map((line) => itemsById.get(line.orderItemId)?.productId));
    for (const line of input.items) {
      const orderItem = itemsById.get(line.orderItemId)!;
      if (!orderItem.productId) continue;
      const product = await tx.product.findFirst({ where: { id: orderItem.productId, companyId } });
      if (!product) throw new Error(`Producto no encontrado: ${orderItem.description}`);
      if (!product.isTrackable) continue;

      await applyStockIn(tx, companyId, {
        productId: orderItem.productId,
        warehouseId: input.warehouseId,
        type: 'PURCHASE_IN',
        quantity: line.quantity,
        unitCost: orderItem.unitCost,
        reference: `Recepción #${receipt.folio} (OC #${order.folio})`,
        source: { kind: 'GOODS_RECEIPT', id: receipt.id },
        lots:
          line.lotNumber || line.expiryDate
            ? [{ lotNumber: normalizeLotNumber(line.lotNumber), expiryDate: parseExpiryDate(line.expiryDate), quantity: line.quantity }]
            : undefined,
      });

      // Series: una por unidad recibida. Un producto que se controla por serie las exige.
      const parsedSerials = parseSerialList(line.serialsText ?? '');
      if (parsedSerials.invalid.length) throw new Error(`Series no válidas en «${orderItem.description}»: ${parsedSerials.invalid.slice(0, 3).join(', ')}`);
      if (parsedSerials.duplicates.length) throw new Error(`Series repetidas en «${orderItem.description}»: ${parsedSerials.duplicates.slice(0, 3).join(', ')}`);
      if (product.tracksSerials || parsedSerials.serials.length > 0) {
        await registerReceiptSerialsTx(tx, companyId, null, {
          productId: orderItem.productId,
          productName: product.name,
          warehouseId: input.warehouseId,
          quantity: line.quantity,
          serials: parsedSerials.serials,
          goodsReceiptId: receipt.id,
          supplierId: order.contactId,
          lotNumber: line.lotNumber ? normalizeLotNumber(line.lotNumber) : null,
          reference: `Recepción #${receipt.folio} (OC #${order.folio})`,
        });
      }
    }

    for (const line of input.items) {
      await tx.purchaseOrderItem.updateMany({
        where: { id: line.orderItemId, companyId },
        data: { receivedQuantity: { increment: line.quantity } },
      });
    }

    const updatedItems = await tx.purchaseOrderItem.findMany({ where: { orderId: input.orderId } });
    fullyReceived = updatedItems.every((item) => item.receivedQuantity >= item.quantity - QUANTITY_EPSILON);
    await tx.purchaseOrder.updateMany({
      where: { id: input.orderId, companyId },
      data: { status: fullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
    });

    return receipt;
  }, LOCKING_TX_OPTIONS);

  // Después de confirmar la recepción: avisar nunca puede deshacer el ingreso a bodega.
  void emitWorkflowEvent(companyId, 'GOODS_RECEIPT_CREATED', {
    receiptId: receipt.id,
    folio: receipt.folio,
    orderId: receipt.orderId,
    itemCount: receipt.items.length,
    fullyReceived,
  });
  return receipt;
}

/**
 * Anula una recepción por error de digitación/conteo: revierte el stock/PMP
 * que aplicó y decrementa lo recibido en la OC. Bloqueada si alguna de sus
 * líneas ya fue facturada (`invoicedQuantity > 0`) — revertir stock que una
 * factura ya validó dejaría el matching de 3 vías comparando contra un
 * "recibido" que ya no existe.
 */
export async function cancelGoodsReceipt(companyId: string, id: string): Promise<GoodsReceipt> {
  return prisma.$transaction(async (tx) => {
    const receipt = await tx.goodsReceipt.findFirst({
      where: { id, companyId },
      include: { items: { include: { orderItem: true } } },
    });
    if (!receipt) throw new Error('Recepción no encontrada');
    if (receipt.status === 'CANCELLED') throw new Error('Esta recepción ya está anulada');

    const alreadyInvoiced = receipt.items.some((line) => line.orderItem.invoicedQuantity > 0);
    if (alreadyInvoiced) {
      throw new Error('No se puede anular: uno o más productos de esta recepción ya fueron facturados');
    }

    // Las series que entraron con esta recepción salen con ella (solo si siguen en bodega).
    await removeReceiptSerialsTx(tx, companyId, receipt.id);

    await lockProductsInOrder(tx, companyId, receipt.items.map((line) => line.productId));
    for (const line of receipt.items) {
      if (line.productId) {
        const product = await tx.product.findFirst({ where: { id: line.productId, companyId } });
        if (product?.isTrackable) {
          await assertProductsNotConsigned(tx, companyId, [line.productId], 'la anulación de una recepción de compra');
          await applyStockOut(tx, companyId, {
            productId: line.productId,
            warehouseId: receipt.warehouseId,
            type: 'ADJUSTMENT_OUT',
            quantity: line.quantity,
            reference: `Anulación Recepción #${receipt.folio}`,
            notes: 'Recepción de mercadería anulada',
            source: { kind: 'GOODS_RECEIPT', id: receipt.id },
          });
        }
      }
      await tx.purchaseOrderItem.updateMany({
        where: { id: line.orderItemId, companyId },
        data: { receivedQuantity: { decrement: line.quantity } },
      });
    }

    await tx.goodsReceipt.updateMany({ where: { id, companyId }, data: { status: 'CANCELLED' } });

    // El estado de la OC puede haber bajado de RECEIVED a PARTIALLY_RECEIVED
    // (o a SENT si quedó en cero recibido) tras revertir.
    const updatedItems = await tx.purchaseOrderItem.findMany({ where: { orderId: receipt.orderId } });
    const anyReceived = updatedItems.some((item) => item.receivedQuantity > QUANTITY_EPSILON);
    const fullyReceived = updatedItems.every((item) => item.receivedQuantity >= item.quantity - QUANTITY_EPSILON);
    await tx.purchaseOrder.updateMany({
      where: { id: receipt.orderId, companyId, status: { notIn: ['CANCELLED', 'CLOSED'] } },
      data: { status: fullyReceived ? 'RECEIVED' : anyReceived ? 'PARTIALLY_RECEIVED' : 'SENT' },
    });

    return tx.goodsReceipt.findFirstOrThrow({ where: { id, companyId } });
  }, LOCKING_TX_OPTIONS);
}

export async function listGoodsReceipts(companyId: string, orderId?: string): Promise<GoodsReceiptWithRelations[]> {
  return prisma.goodsReceipt.findMany({
    where: { companyId, orderId },
    include: { order: { include: { contact: true } }, warehouse: true, items: true },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}

export async function getGoodsReceipt(companyId: string, id: string): Promise<GoodsReceiptWithRelations | null> {
  return prisma.goodsReceipt.findFirst({
    where: { id, companyId },
    include: { order: { include: { contact: true } }, warehouse: true, items: true },
  });
}
