'use server';

import { revalidatePath } from 'next/cache';
import { authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { countryCurrencySchema } from '../schema';
import { BaseCurrencyLockedError, saveCountryCurrency } from '../services/country.service';
import type { ActionResult } from './currency.actions';

/**
 * País, moneda base e impuesto de la empresa (solo Dueño o Administrador).
 * Cualquier empresa puede elegirlos: ser de otro país y trabajar en su moneda
 * no es «multimoneda». Multimoneda (`hasMultiCurrency`) sigue siendo el
 * conversor, los tipos de cambio, la moneda de visualización y los documentos
 * y pagos en una moneda distinta de la base.
 */
export async function saveCountryCurrencyAction(input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('settings:company');
    companyId = session.companyId;
    const parsed = countryCurrencySchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    await saveCountryCurrency(session.companyId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CompanySettings',
      entityId: session.companyId,
      metadata: { countryCode: parsed.data.countryCode, baseCurrency: parsed.data.baseCurrency, taxName: parsed.data.taxName, taxRatePercent: parsed.data.taxRatePercent },
    });
    revalidatePath('/dashboard', 'layout');
    return { success: true, data: null, message: 'País y moneda guardados' };
  } catch (error) {
    if (error instanceof BaseCurrencyLockedError) return { success: false, error: error.message };
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'multimoneda', companyId });
    return { success: false, error: 'No se pudo guardar el país y la moneda' };
  }
}
