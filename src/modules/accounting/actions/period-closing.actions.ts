'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAuthWithPermission, assertModuleEnabled, authErrorMessage } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { closeAccountingPeriod, reopenAccountingPeriod, PeriodClosingError, periodLabel } from '../services/period-closing.service';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

const periodSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

const reopenSchema = periodSchema.extend({
  reason: z.string().trim().min(5, 'Escribe por qué se reabre el mes (al menos 5 caracteres)').max(500),
});

const CLOSING_PATH = '/dashboard/accounting/closing';

/** Cierra el mes: bloquea asientos nuevos en él y congela su F29 con la tasa de PPM vigente. */
export async function closeAccountingPeriodAction(input: { year: number; month: number }): Promise<ActionResult<{ determinedTax: number }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('accounting:close_period');
    assertModuleEnabled(session, 'hasAccounting');
    companyId = session.companyId;
    const parsed = periodSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Período inválido' };

    const { f29 } = await closeAccountingPeriod(session.companyId, session.id, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'AccountingPeriod',
      entityId: `${parsed.data.year}-${String(parsed.data.month).padStart(2, '0')}`,
      metadata: { change: 'close', ppmRateBasisPoints: f29.ppmRateBasisPoints, determinedTax: f29.determinedTax },
    });
    revalidatePath(CLOSING_PATH);
    return {
      success: true,
      data: { determinedTax: f29.determinedTax },
      message: `Mes ${periodLabel(parsed.data)} cerrado. Su F29 quedó congelado`,
    };
  } catch (error) {
    if (error instanceof PeriodClosingError) return { success: false, error: error.message };
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'contabilidad', companyId, extra: { reason: 'closeAccountingPeriod', year: input?.year, month: input?.month } });
    return { success: false, error: 'No se pudo cerrar el mes. Intenta de nuevo en unos minutos.' };
  }
}

/** Reabre el último mes cerrado: vuelve a admitir asientos y descongela su F29. Exige un motivo, que queda en la bitácora. */
export async function reopenAccountingPeriodAction(input: { year: number; month: number; reason: string }): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('accounting:close_period');
    assertModuleEnabled(session, 'hasAccounting');
    companyId = session.companyId;
    const parsed = reopenSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    await reopenAccountingPeriod(session.companyId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'AccountingPeriod',
      entityId: `${parsed.data.year}-${String(parsed.data.month).padStart(2, '0')}`,
      metadata: { change: 'reopen', reason: parsed.data.reason },
    });
    revalidatePath(CLOSING_PATH);
    return { success: true, data: null, message: `Mes ${periodLabel(parsed.data)} reabierto` };
  } catch (error) {
    if (error instanceof PeriodClosingError) return { success: false, error: error.message };
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'contabilidad', companyId, extra: { reason: 'reopenAccountingPeriod', year: input?.year, month: input?.month } });
    return { success: false, error: 'No se pudo reabrir el mes. Intenta de nuevo en unos minutos.' };
  }
}
