import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { MAX_PENDING_LABELS, pendingLabelsFrom, priceChangeOf, type ListPrice } from '@/lib/inventory/price-history';

/**
 * Anota un cambio de precio de lista dentro de la MISMA transacción que lo
 * guarda: si la edición del producto falla, tampoco queda el historial, y si el
 * precio quedó igual no se anota nada.
 */
export async function recordPriceChangeTx(
  tx: Prisma.TransactionClient,
  input: { companyId: string; productId: string; before: ListPrice; after: ListPrice; userId: string | null }
): Promise<boolean> {
  const change = priceChangeOf(input.before, input.after);
  if (!change) return false;
  await tx.productPriceChange.create({
    data: { companyId: input.companyId, productId: input.productId, userId: input.userId, ...change },
  });
  return true;
}

export interface PriceHistoryRow {
  id: string;
  previousNetPrice: number;
  netPrice: number;
  previousGrossPrice: number;
  grossPrice: number;
  userName: string | null;
  labelPrintedAt: Date | null;
  createdAt: Date;
}

export async function listPriceHistory(companyId: string, productId: string, take = 50): Promise<PriceHistoryRow[]> {
  const rows = await prisma.productPriceChange.findMany({
    where: { companyId, productId },
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      id: true,
      previousNetPrice: true,
      netPrice: true,
      previousGrossPrice: true,
      grossPrice: true,
      labelPrintedAt: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });
  return rows.map(({ user, ...row }) => ({ ...row, userName: user?.name ?? null }));
}

export interface PendingLabelProduct {
  id: string;
  sku: string;
  name: string;
  barcode: string | null;
  unit: string;
  /** Precio que hoy tiene el producto (el que se imprime). */
  grossPrice: number;
  /** Precio de la etiqueta que está en la góndola. */
  shelfGrossPrice: number;
  changedAt: Date;
}

/**
 * Productos activos cuyo precio cambió desde la última etiqueta impresa. El
 * precio a imprimir sale del producto (no del historial): si alguien lo cambió
 * por otra vía, la etiqueta igual lleva el precio vigente.
 */
export async function listPendingLabels(companyId: string): Promise<PendingLabelProduct[]> {
  const changes = await prisma.productPriceChange.findMany({
    where: { companyId, labelPrintedAt: null, product: { companyId, isActive: true } },
    select: { productId: true, grossPrice: true, previousGrossPrice: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: MAX_PENDING_LABELS * 4,
  });
  const pending = pendingLabelsFrom(changes).slice(0, MAX_PENDING_LABELS);
  if (pending.length === 0) return [];
  const products = await prisma.product.findMany({
    where: { companyId, id: { in: pending.map((item) => item.productId) } },
    select: { id: true, sku: true, name: true, barcode: true, unit: true, grossPrice: true },
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  return pending.flatMap((item) => {
    const product = byId.get(item.productId);
    return product ? [{ ...product, shelfGrossPrice: item.shelfGrossPrice, changedAt: item.changedAt }] : [];
  });
}

/**
 * Marca como impresas las etiquetas pendientes de esos productos. Solo toca
 * filas de la empresa y que seguían pendientes; un cambio de precio que llegue
 * después queda en la cola para la próxima impresión.
 */
export async function markLabelsPrinted(companyId: string, productIds: string[], printedBefore: Date): Promise<number> {
  if (productIds.length === 0) return 0;
  const result = await prisma.productPriceChange.updateMany({
    where: { companyId, productId: { in: productIds }, labelPrintedAt: null, createdAt: { lte: printedBefore } },
    data: { labelPrintedAt: new Date() },
  });
  return result.count;
}
