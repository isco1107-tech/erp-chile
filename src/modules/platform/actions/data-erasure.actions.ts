'use server';

import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { prisma } from '@/lib/prisma';
import { checkLayeredRateLimit } from '@/lib/security/durable-rate-limit';
import type { RateLimitConfig } from '@/lib/security/rate-limiter';
import { ERASURE_CATEGORIES } from '@/lib/company-erasure/categories';
import {
  DataErasureError,
  cancelDataErasureRequest,
  createDataErasureRequest,
  listDataErasureRequests,
  previewDataErasure,
  type DataErasurePreview,
  type DataErasureRequestView,
} from '../services/data-erasure.service';

/**
 * Pedir el borrado de datos por categorías (ADR 0019). Estas acciones NUNCA borran: solo calculan lo que se
 * borraría, guardan la solicitud y la retiran. Ejecutarla es de la Supersuite (órdenes `datos.borrar.*`).
 * Todo con `company:request_erasure` (Dueño y Administrador); pedirla además exige la contraseña de quien la hace,
 * como transferir la propiedad: una sesión abierta en un equipo ajeno no debe bastar.
 */

type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

const PATH = '/dashboard/settings/erase-data';
const CATEGORY_IDS = ERASURE_CATEGORIES.map((category) => category.id) as [string, ...string[]];

/** Contraseñas equivocadas: 5 por hora y por persona (una sesión robada no puede adivinarla). */
const PASSWORD_RATE_LIMIT: RateLimitConfig = { prefix: 'data-erasure-password', limit: 5, windowMs: 60 * 60_000 };

const categoriesSchema = z.array(z.enum(CATEGORY_IDS)).min(1, 'Elige al menos una categoría de datos').max(CATEGORY_IDS.length);

const requestSchema = z.object({
  categories: categoriesSchema,
  reason: z.string().trim().max(500, 'El motivo admite hasta 500 caracteres').optional(),
  password: z.string().min(1, 'Ingresa tu contraseña para confirmar'),
});

function failure(error: unknown, fallback: string, companyId?: string): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  if (error instanceof DataErasureError) return { success: false, error: error.message };
  captureException(error, { module: 'plataforma', companyId, extra: { step: 'data-erasure' } });
  return { success: false, error: fallback };
}

/** Lo que se borraría con estas categorías, con las filas de hoy y lo que arrastran. No guarda nada. */
export async function previewDataErasureAction(input: { categories: string[] }): Promise<ActionResult<DataErasurePreview>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('company:request_erasure');
    companyId = session.companyId;
    const parsed = categoriesSchema.safeParse(input.categories);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    return { success: true, data: await previewDataErasure(session.companyId, parsed.data) };
  } catch (error) {
    return failure(error, 'No se pudo calcular lo que se borraría', companyId);
  }
}

/** Crea la solicitud (no borra nada) y avisa a la Supersuite. */
export async function requestDataErasureAction(input: { categories: string[]; reason?: string; password: string }): Promise<ActionResult<{ id: string; rows: number }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('company:request_erasure');
    companyId = session.companyId;
    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    const limit = await checkLayeredRateLimit(`${session.companyId}:${session.id}`, PASSWORD_RATE_LIMIT);
    if (!limit.allowed) return { success: false, error: 'Demasiados intentos. Espera un rato antes de volver a pedirlo.' };
    const user = await prisma.user.findFirst({ where: { id: session.id, companyId: session.companyId }, select: { passwordHash: true } });
    if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return { success: false, error: 'Contraseña incorrecta' };

    const created = await createDataErasureRequest({
      companyId: session.companyId,
      actor: { userId: session.id, name: session.name, email: session.email },
      requested: parsed.data.categories,
      reason: parsed.data.reason,
    });
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'DataErasureRequest',
      entityId: created.id,
      metadata: { operacion: 'pedir_borrado_de_datos', categorias: created.preview.categories, filas: created.preview.rows },
    });
    revalidatePath(PATH);
    return {
      success: true,
      data: { id: created.id, rows: created.preview.rows },
      message: 'Solicitud enviada. No se borra nada hasta que la plataforma la revise y la apruebe; te avisaremos aquí.',
    };
  } catch (error) {
    return failure(error, 'No se pudo enviar la solicitud', companyId);
  }
}

/** Retira una solicitud que todavía no se decidió. */
export async function cancelDataErasureAction(requestId: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('company:request_erasure');
    companyId = session.companyId;
    if (!requestId) return { success: false, error: 'Falta la solicitud' };
    const cancelled = await cancelDataErasureRequest({ companyId: session.companyId, requestId });
    if (!cancelled) return { success: false, error: 'Esa solicitud ya se decidió o no existe: no se puede retirar.' };
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'DataErasureRequest',
      entityId: requestId,
      metadata: { operacion: 'retirar_solicitud_de_borrado' },
    });
    revalidatePath(PATH);
    return { success: true, data: null, message: 'Solicitud retirada.' };
  } catch (error) {
    return failure(error, 'No se pudo retirar la solicitud', companyId);
  }
}

/** Para la pantalla: las últimas solicitudes de la empresa. */
export async function listDataErasureRequestsAction(): Promise<ActionResult<DataErasureRequestView[]>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('company:request_erasure');
    companyId = session.companyId;
    return { success: true, data: await listDataErasureRequests(session.companyId) };
  } catch (error) {
    return failure(error, 'No se pudieron cargar las solicitudes', companyId);
  }
}
