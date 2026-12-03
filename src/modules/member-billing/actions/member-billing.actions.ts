'use server';

import { revalidatePath } from 'next/cache';
import { assertModuleEnabled, authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { chargesSchema, groupSchema, paymentSchema, personSchema, settingsSchema, subscriptionSchema } from '../schema';
import * as service from '../services/member-billing.service';
import { sendReceiptEmail, sendReceiptEmailAfterPayment } from '../services/receipt.service';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

const firstIssue = (issues: Array<{ message: string }>) => issues[0]?.message ?? 'Datos inválidos';

function fail(error: unknown, companyId?: string, extra?: Record<string, unknown>): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  if (error instanceof service.BillingError) return { success: false, error: error.message };
  captureException(error, { module: 'socios-cobros', companyId, extra });
  return { success: false, error: 'No se pudo completar la operación. Intenta de nuevo' };
}

/** Permiso + módulo contratado, siempre en ese orden. */
async function guard(permission: 'memberbilling:read' | 'memberbilling:write') {
  const session = await requireAuthWithPermission(permission);
  assertModuleEnabled(session, 'hasMemberBilling');
  return session;
}

const revalidate = (personId?: string) => {
  revalidatePath('/dashboard/member-billing');
  if (personId) revalidatePath(`/dashboard/member-billing/${personId}`);
};

export async function createPersonAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = personSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const created = await service.createPerson(session.companyId, parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingPerson', entityId: created.id });
    revalidate();
    return { success: true, data: created, message: 'Persona anotada' };
  } catch (error) {
    return fail(error, companyId, { action: 'createPerson' });
  }
}

export async function updatePersonAction(id: string, input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = personSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    await service.updatePerson(session.companyId, String(id), parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingPerson', entityId: String(id) });
    revalidate(String(id));
    return { success: true, data: null, message: 'Ficha actualizada' };
  } catch (error) {
    return fail(error, companyId, { action: 'updatePerson' });
  }
}

export async function setPersonActiveAction(id: string, isActive: boolean): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    await service.setPersonActive(session.companyId, String(id), Boolean(isActive));
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingPerson', entityId: String(id), metadata: { isActive: Boolean(isActive) } });
    revalidate(String(id));
    return { success: true, data: null, message: isActive ? 'Persona reactivada' : 'Persona dada de baja: ya no se le generan cobros ni recordatorios' };
  } catch (error) {
    return fail(error, companyId, { action: 'setPersonActive' });
  }
}

export async function createChargesAction(personId: string, input: unknown): Promise<ActionResult<{ count: number }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = chargesSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const count = await service.createCharges(session.companyId, String(personId), parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingCharge', entityId: String(personId), metadata: { kind: parsed.data.kind, count } });
    revalidate(String(personId));
    return { success: true, data: { count }, message: count === 1 ? 'Cobro creado' : `${count} cuotas creadas` };
  } catch (error) {
    return fail(error, companyId, { action: 'createCharges' });
  }
}

export async function createSubscriptionAction(personId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = subscriptionSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const created = await service.createSubscription(session.companyId, String(personId), parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingSubscription', entityId: created.id, metadata: { amount: parsed.data.amount } });
    revalidate(String(personId));
    return { success: true, data: { id: created.id }, message: 'Mensualidad creada: cada mes se generará sola su cobro' };
  } catch (error) {
    return fail(error, companyId, { action: 'createSubscription' });
  }
}

export async function setSubscriptionActiveAction(personId: string, id: string, isActive: boolean): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    await service.updateSubscription(session.companyId, String(id), { isActive: Boolean(isActive) });
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingSubscription', entityId: String(id), metadata: { isActive: Boolean(isActive) } });
    revalidate(String(personId));
    return { success: true, data: null, message: isActive ? 'Mensualidad reanudada' : 'Mensualidad pausada: no se generan más cobros' };
  } catch (error) {
    return fail(error, companyId, { action: 'setSubscriptionActive' });
  }
}

export async function cancelChargeAction(personId: string, id: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    await service.cancelCharge(session.companyId, String(id));
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingCharge', entityId: String(id), metadata: { cancelled: true } });
    revalidate(String(personId));
    return { success: true, data: null, message: 'Cobro anulado' };
  } catch (error) {
    return fail(error, companyId, { action: 'cancelCharge' });
  }
}

export async function registerPaymentAction(personId: string, chargeId: string, input: unknown): Promise<ActionResult<{ paymentStatus: 'PARTIAL' | 'PAID'; paymentId: string; receiptNo: number }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = paymentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const result = await service.registerPayment(session.companyId, session.id, String(chargeId), parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingPayment', entityId: String(chargeId), metadata: { amount: parsed.data.amount, method: parsed.data.method, comprobante: result.receiptNo } });
    // El comprobante sale solo por correo; si falla o no hay correo, el pago queda igual y se avisa.
    const receipt = await sendReceiptEmailAfterPayment(session.companyId, result.paymentId);
    if (receipt === 'sent') await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingReceiptEmail', entityId: result.paymentId, metadata: { automatico: true } });
    revalidate(String(personId));
    const base = result.paymentStatus === 'PAID' ? 'Pago registrado: cobro saldado' : 'Abono registrado';
    const receiptNote = receipt === 'sent' ? ' · comprobante enviado por correo' : receipt === 'no-email' ? ' · sin correo anotado: no se envió el comprobante' : ' · no se pudo enviar el comprobante, usa «Enviar»';
    return { success: true, data: result, message: base + receiptNote };
  } catch (error) {
    return fail(error, companyId, { action: 'registerPayment' });
  }
}

/** Envía por correo el comprobante de un pago ya registrado. */
export async function sendReceiptAction(personId: string, paymentId: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    await sendReceiptEmail(session.companyId, String(paymentId));
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingReceiptEmail', entityId: String(paymentId) });
    revalidate(String(personId));
    return { success: true, data: null, message: 'Comprobante enviado por correo' };
  } catch (error) {
    return fail(error, companyId, { action: 'sendReceipt' });
  }
}

export async function sendStatementAction(personId: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    await service.sendStatement(session.companyId, String(personId));
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingStatement', entityId: String(personId) });
    return { success: true, data: null, message: 'Estado de cuenta enviado por correo' };
  } catch (error) {
    return fail(error, companyId, { action: 'sendStatement' });
  }
}

export async function saveSettingsAction(input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    await service.saveSettings(session.companyId, parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingSettings', entityId: session.companyId });
    revalidate();
    return { success: true, data: null, message: 'Recordatorios guardados' };
  } catch (error) {
    return fail(error, companyId, { action: 'saveSettings' });
  }
}

// ─── Grupos ──────────────────────────────────────────────────────────────────

export async function createGroupAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const created = await service.createGroup(session.companyId, parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'BillingGroup', entityId: created.id });
    revalidate();
    return { success: true, data: created, message: 'Grupo creado' };
  } catch (error) {
    return fail(error, companyId, { action: 'createGroup' });
  }
}

export async function updateGroupAction(id: string, input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    await service.updateGroup(session.companyId, String(id), parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingGroup', entityId: String(id) });
    revalidate();
    return { success: true, data: null, message: 'Grupo actualizado' };
  } catch (error) {
    return fail(error, companyId, { action: 'updateGroup' });
  }
}

export async function deleteGroupAction(id: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    await service.deleteGroup(session.companyId, String(id));
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'DELETE', entity: 'BillingGroup', entityId: String(id) });
    revalidate();
    return { success: true, data: null, message: 'Grupo eliminado: sus personas quedaron sin grupo' };
  } catch (error) {
    return fail(error, companyId, { action: 'deleteGroup' });
  }
}

export async function setPersonGroupAction(personId: string, groupId: string | null): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await guard('memberbilling:write');
    companyId = session.companyId;
    const target = groupId ? String(groupId) : null;
    await service.setPersonGroup(session.companyId, String(personId), target);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'BillingPerson', entityId: String(personId), metadata: { groupId: target } });
    revalidate(String(personId));
    return { success: true, data: null, message: target ? 'Grupo asignado' : 'Persona sin grupo' };
  } catch (error) {
    return fail(error, companyId, { action: 'setPersonGroup' });
  }
}
