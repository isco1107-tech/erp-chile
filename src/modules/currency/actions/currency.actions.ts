'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { assertModuleEnabled, authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { currencyCodeSchema, manualRateSchema } from '../schema';
import { DISPLAY_CURRENCY_COOKIE } from '../display';
import { clearManualRate, getRateBook, refreshExchangeRates, setManualRate } from '../services/rates.service';
import { moduleEnabled } from '@/lib/auth/modules';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

function fail(error: unknown, companyId?: string): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  captureException(error, { module: 'multimoneda', companyId });
  return { success: false, error: 'No se pudo guardar el cambio' };
}

/** Elige la moneda en que esta persona ve los montos. Es una preferencia de pantalla: no cambia ningún dato. */
export async function setDisplayCurrencyAction(code: string): Promise<ActionResult<{ currency: string }>> {
  try {
    const session = await requireAuthWithPermission('treasury:read');
    assertModuleEnabled(session, 'hasMultiCurrency');
    const parsed = currencyCodeSchema.safeParse(code);
    if (!parsed.success) return { success: false, error: 'Moneda no reconocida' };
    const store = await cookies();
    if (parsed.data === session.baseCurrency) {
      store.delete(DISPLAY_CURRENCY_COOKIE);
    } else {
      store.set(DISPLAY_CURRENCY_COOKIE, parsed.data, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    revalidatePath('/dashboard', 'layout');
    return { success: true, data: { currency: parsed.data } };
  } catch (error) {
    return fail(error);
  }
}

/** Fija a mano el tipo de cambio de una moneda para esta empresa (pisa al automático). */
export async function setManualRateAction(input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:write');
    assertModuleEnabled(session, 'hasMultiCurrency');
    companyId = session.companyId;
    const parsed = manualRateSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    if (parsed.data.currency === session.baseCurrency) return { success: false, error: 'Esa es la moneda base de tu empresa: su valor siempre es 1' };
    await setManualRate(session.companyId, session.baseCurrency, parsed.data.currency, parsed.data.ratePerUnit);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CompanyExchangeRate',
      entityId: parsed.data.currency,
      metadata: { currency: parsed.data.currency, ratePerUnit: parsed.data.ratePerUnit, base: session.baseCurrency },
    });
    revalidatePath('/dashboard/treasury/currency');
    return { success: true, data: null, message: `Tipo de cambio de ${parsed.data.currency} fijado` };
  } catch (error) {
    return fail(error, companyId);
  }
}

/** Devuelve una moneda al tipo de cambio automático. */
export async function clearManualRateAction(code: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:write');
    assertModuleEnabled(session, 'hasMultiCurrency');
    companyId = session.companyId;
    const parsed = currencyCodeSchema.safeParse(code);
    if (!parsed.success) return { success: false, error: 'Moneda no reconocida' };
    await clearManualRate(session.companyId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'DELETE',
      entity: 'CompanyExchangeRate',
      entityId: parsed.data,
      metadata: { currency: parsed.data },
    });
    revalidatePath('/dashboard/treasury/currency');
    return { success: true, data: null, message: `${parsed.data} vuelve al tipo de cambio automático` };
  } catch (error) {
    return fail(error, companyId);
  }
}

/** Pide ahora mismo los tipos de cambio al proveedor (además de la lectura diaria automática). */
export async function refreshRatesAction(): Promise<ActionResult<{ currencies: number }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:write');
    assertModuleEnabled(session, 'hasMultiCurrency');
    companyId = session.companyId;
    let result;
    try {
      result = await refreshExchangeRates();
    } catch (error) {
      captureException(error, { module: 'multimoneda', companyId });
      return { success: false, error: 'No pudimos consultar los tipos de cambio ahora. Intenta de nuevo en unos minutos; mientras tanto se siguen usando los últimos guardados.' };
    }
    revalidatePath('/dashboard', 'layout');
    return { success: true, data: { currencies: result.currencies }, message: `Tipos de cambio actualizados (${result.currencies} monedas)` };
  } catch (error) {
    return fail(error, companyId);
  }
}

export interface DocumentCurrencyOptions {
  /** Moneda base de la empresa. */
  base: string;
  /** Unidades base por unidad de cada moneda con tipo de cambio vigente. */
  rates: Record<string, number>;
}

/** Monedas en que se puede emitir un documento. `null` si la empresa no tiene Multimoneda (se emite solo en la base). */
export async function getDocumentCurrencyOptionsAction(): Promise<ActionResult<DocumentCurrencyOptions | null>> {
  try {
    const session = await requireAuthWithPermission('sales:write');
    if (!moduleEnabled(session.features, 'hasMultiCurrency')) return { success: true, data: null };
    const book = await getRateBook(session.companyId, session.baseCurrency);
    return { success: true, data: { base: session.baseCurrency, rates: book.ratePerUnit } };
  } catch (error) {
    return fail(error);
  }
}
