'use server';

import { z } from 'zod';
import { requireAuthWithPermission, authErrorMessage } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { isEntityId } from '@/lib/security/entity-id';
import { captureException } from '@/lib/observability';
import { scheduleEffectiveAt } from '@/lib/inventory/price-schedule';
import * as scheduleService from '../services/price-schedule.service';
import type { PriceScheduleRow } from '../services/price-schedule.service';

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

/** Cambios de precio programados de un producto. */
export async function listPriceSchedulesAction(productId: string): Promise<ActionResult<PriceScheduleRow[]>> {
  try {
    if (!isEntityId(productId)) return { success: false, error: 'Producto no válido' };
    const session = await requireAuthWithPermission('products:read');
    return { success: true, data: await scheduleService.listPriceSchedules(session.companyId, productId) };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'inventario', extra: { action: 'listPriceSchedules' } });
    return { success: false, error: 'No se pudieron cargar los cambios programados' };
  }
}

const createSchema = z.object({
  productId: z.string().refine(isEntityId, 'Producto no válido'),
  netPrice: z.number().int('El precio debe ser un número entero').min(0, 'El precio no puede ser negativo').max(999_999_999_999),
  date: z.string(),
});

/**
 * Programa el precio neto de lista para un día (desde mañana). Se aplica a la
 * medianoche de Santiago de ese día con el bruto calculado entonces.
 */
export async function createPriceScheduleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('products:write');
    companyId = session.companyId;
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const when = scheduleEffectiveAt(parsed.data.date);
    if (!when.ok) return { success: false, error: when.error };
    const created = await scheduleService.createPriceSchedule(
      session.companyId,
      { productId: parsed.data.productId, netPrice: parsed.data.netPrice, effectiveAt: when.effectiveAt },
      session.id
    );
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'ProductPriceSchedule',
      entityId: created.id,
      metadata: { productId: parsed.data.productId, netPrice: parsed.data.netPrice, date: parsed.data.date },
    });
    return { success: true, data: created, message: 'Cambio de precio programado' };
  } catch (error) {
    if (error instanceof scheduleService.PriceScheduleError) return { success: false, error: error.message };
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'inventario', companyId, extra: { action: 'createPriceSchedule' } });
    return { success: false, error: 'No se pudo programar el cambio de precio' };
  }
}

export async function cancelPriceScheduleAction(id: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    if (!isEntityId(id)) return { success: false, error: 'Cambio no válido' };
    const session = await requireAuthWithPermission('products:write');
    companyId = session.companyId;
    const cancelled = await scheduleService.cancelPriceSchedule(session.companyId, id);
    if (!cancelled) return { success: false, error: 'Ese cambio ya no está pendiente' };
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'ProductPriceSchedule',
      entityId: id,
      metadata: { status: 'CANCELLED' },
    });
    return { success: true, data: null, message: 'Cambio programado cancelado' };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'inventario', companyId, extra: { action: 'cancelPriceSchedule' } });
    return { success: false, error: 'No se pudo cancelar el cambio programado' };
  }
}
