'use server';

import { revalidatePath } from 'next/cache';
import { authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { moduleEnabled } from '@/lib/auth/modules';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { outflowSchema, voidOutflowSchema } from '../schema';
import * as service from '../services/outflows.service';
import { JournalError } from '@/modules/accounting/services/journal.service';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

function fail(error: unknown, companyId?: string, extra?: Record<string, unknown>): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  if (error instanceof service.OutflowError || error instanceof JournalError) return { success: false, error: error.message };
  captureException(error, { module: 'tesoreria', companyId, extra });
  return { success: false, error: 'No se pudo completar la operación. Intenta de nuevo' };
}

const revalidate = () => revalidatePath('/dashboard/treasury/outflows');

export async function createOutflowAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:write');
    companyId = session.companyId;
    const parsed = outflowSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    // La trazabilidad apunta a cobros de Socios y Cobros: solo si la empresa tiene ese módulo y el permiso de verlos.
    if (parsed.data.sources.length > 0 && !(moduleEnabled(session.features, 'hasMemberBilling') && session.permissions.includes('memberbilling:read'))) {
      return { success: false, error: 'No tienes acceso a los cobros de Socios y Cobros para trazarlos' };
    }
    const created = await service.createOutflow(session.companyId, session.id, parsed.data);
    await createAuditLog({
      companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'TreasuryOutflow',
      entityId: created.id,
      metadata: { tipo: parsed.data.kind, monto: parsed.data.amount, cobrosTrazados: parsed.data.sources.length, asiento: created.journalEntryId !== null },
    });
    revalidate();
    return { success: true, data: { id: created.id }, message: 'Egreso registrado' };
  } catch (error) {
    return fail(error, companyId, { action: 'createOutflow' });
  }
}

export async function voidOutflowAction(id: string, input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:write');
    companyId = session.companyId;
    const parsed = voidOutflowSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    await service.voidOutflow(session.companyId, session.id, String(id), parsed.data.reason);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'TreasuryOutflow', entityId: String(id), metadata: { anulado: true } });
    revalidate();
    return { success: true, data: null, message: 'Egreso anulado' };
  } catch (error) {
    return fail(error, companyId, { action: 'voidOutflow' });
  }
}
