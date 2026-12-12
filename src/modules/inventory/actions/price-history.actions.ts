'use server';

import { z } from 'zod';
import { requireAuthWithPermission, authErrorMessage } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { isEntityId } from '@/lib/security/entity-id';
import { captureException } from '@/lib/observability';
import { MAX_PENDING_LABELS } from '@/lib/inventory/price-history';
import * as priceHistoryService from '../services/price-history.service';
import type { PendingLabelProduct, PriceHistoryRow } from '../services/price-history.service';

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

/** Historial del precio de lista de un producto (el más reciente primero). */
export async function getPriceHistoryAction(productId: string): Promise<ActionResult<PriceHistoryRow[]>> {
  try {
    if (!isEntityId(productId)) return { success: false, error: 'Producto no válido' };
    const session = await requireAuthWithPermission('products:read');
    return { success: true, data: await priceHistoryService.listPriceHistory(session.companyId, productId) };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'inventario', extra: { action: 'getPriceHistory' } });
    return { success: false, error: 'No se pudo cargar el historial de precios' };
  }
}

/** Productos cuyo precio cambió desde la última etiqueta impresa. */
export async function listPendingLabelsAction(): Promise<ActionResult<{ products: PendingLabelProduct[]; loadedAt: string }>> {
  try {
    const session = await requireAuthWithPermission('products:read');
    const loadedAt = new Date().toISOString();
    const products = await priceHistoryService.listPendingLabels(session.companyId);
    return { success: true, data: { products, loadedAt } };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'inventario', extra: { action: 'listPendingLabels' } });
    return { success: false, error: 'No se pudo cargar la cola de etiquetas' };
  }
}

const markSchema = z.object({
  productIds: z.array(z.string().refine(isEntityId, 'Producto no válido')).min(1, 'No hay etiquetas por marcar').max(MAX_PENDING_LABELS),
  loadedAt: z.string().datetime(),
});

/**
 * Saca de la cola los productos cuya etiqueta ya se imprimió. Solo marca los
 * cambios que existían cuando se cargó la cola (`loadedAt`, nunca en el futuro):
 * un precio que cambie mientras tanto sigue pendiente.
 */
export async function markLabelsPrintedAction(input: unknown): Promise<ActionResult<{ marked: number }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('products:write');
    companyId = session.companyId;
    const parsed = markSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const now = new Date();
    const loadedAt = new Date(parsed.data.loadedAt);
    const printedBefore = loadedAt > now ? now : loadedAt;
    const productIds = [...new Set(parsed.data.productIds)];
    const marked = await priceHistoryService.markLabelsPrinted(session.companyId, productIds, printedBefore);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'ProductPriceChange',
      entityId: 'labels',
      metadata: { labelsPrinted: productIds.length, changesMarked: marked },
    });
    return { success: true, data: { marked }, message: `${productIds.length} etiqueta(s) marcadas como impresas` };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'inventario', companyId, extra: { action: 'markLabelsPrinted' } });
    return { success: false, error: 'No se pudieron marcar las etiquetas' };
  }
}
