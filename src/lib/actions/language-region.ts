'use server';

import { revalidatePath } from 'next/cache';
import { authErrorMessage, getAuthContext, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { prisma } from '@/lib/prisma';
import { captureException } from '@/lib/observability';
import { companyLanguageRegionSchema, myLocaleSchema } from '@/lib/i18n/schema';
import type { Locale } from '@/lib/i18n/locales';

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

/** Idioma predeterminado y zona horaria de la empresa (Dueño o Administrador). */
export async function saveCompanyLanguageRegionAction(input: unknown): Promise<ActionResult<{ locale: Locale; timeZone: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('settings:company');
    companyId = session.companyId;
    const parsed = companyLanguageRegionSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const { locale, timeZone } = parsed.data;
    await prisma.companySettings.upsert({
      where: { companyId: session.companyId },
      create: { companyId: session.companyId, locale, timeZone },
      update: { locale, timeZone },
    });
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CompanySettings',
      entityId: session.companyId,
      metadata: { locale, timeZone },
    });
    revalidatePath('/dashboard', 'layout');
    return { success: true, data: { locale, timeZone } };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'idioma-region', companyId });
    return { success: false, error: 'No se pudo guardar el idioma y la región' };
  }
}

/** Idioma personal del panel: cualquier persona, solo para sí misma. */
export async function saveMyLocaleAction(input: unknown): Promise<ActionResult<{ locale: Locale | null }>> {
  let companyId: string | undefined;
  try {
    const context = await getAuthContext();
    companyId = context.companyId;
    const parsed = myLocaleSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    // La fila es la de la propia persona en sesión: el id sale de la sesión, nunca del formulario.
    await prisma.user.updateMany({ where: { id: context.id }, data: { locale: parsed.data.locale } });
    await createAuditLog({
      companyId: context.companyId,
      userId: context.id,
      userEmail: context.email,
      action: 'UPDATE',
      entity: 'User',
      entityId: context.id,
      metadata: { reason: 'self_update_locale', locale: parsed.data.locale },
    });
    revalidatePath('/dashboard', 'layout');
    return { success: true, data: { locale: parsed.data.locale } };
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return { success: false, error: authMessage };
    captureException(error, { module: 'idioma-region', companyId });
    return { success: false, error: 'No se pudo guardar el idioma' };
  }
}
