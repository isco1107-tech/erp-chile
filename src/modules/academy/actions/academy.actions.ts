'use server';

import { revalidatePath } from 'next/cache';
import QRCode from 'qrcode';
import { authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { getAppUrl } from '@/lib/email/mailer';
import { approveApplicationSchema, attendanceSchema, groupSchema, monthPaymentSchema, moveStudentSchema, periodSchema, chargePeriodSchema, studentSchema, isoDay } from '../schema';
import * as service from '../services/academy.service';
import * as payments from '../services/academy-payment.service';
import * as enrollment from '../services/academy-enrollment.service';
import * as siteService from '../services/academy-site.service';
import * as domains from '../services/academy-domain.service';
import type { DomainView } from '@/lib/hosting/domain-lifecycle';
import { z } from 'zod';
import { academySiteInputSchema } from '@/lib/academy/site';
import type { AcademySiteEditorData } from '../services/academy-site.service';
import type { ApplicationRow } from '../services/academy-enrollment.service';
import type { AttendanceSheetRow, GroupRow, PaymentBoardRow, StudentDetail, StudentRow } from '../services/academy.service';

export type ActionResult<T> = { success: true; data: T; message?: string } | { success: false; error: string };

function fail(error: unknown, companyId?: string, extra?: Record<string, unknown>): { success: false; error: string } {
  const authMessage = authErrorMessage(error);
  if (authMessage) return { success: false, error: authMessage };
  if (error instanceof service.AcademyError) return { success: false, error: error.message };
  captureException(error, { module: 'academia', companyId, extra });
  return { success: false, error: 'No se pudo completar la operación. Intenta de nuevo' };
}

const firstIssue = (issues: Array<{ message: string }>) => issues[0]?.message ?? 'Datos inválidos';

function revalidate(): void {
  revalidatePath('/dashboard/academy');
}

export async function listGroupsAction(): Promise<ActionResult<GroupRow[]>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    return { success: true, data: await service.listGroups(session.companyId) };
  } catch (error) {
    return fail(error);
  }
}

export async function saveGroupAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const saved = await service.saveGroup(session.companyId, id, parsed.data);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: id ? 'UPDATE' : 'CREATE', entity: 'AcademyGroup', entityId: saved.id, metadata: { name: parsed.data.name } });
    revalidate();
    return { success: true, data: saved, message: 'Grupo guardado' };
  } catch (error) {
    return fail(error, companyId, { action: 'saveGroup' });
  }
}

export async function setGroupActiveAction(id: string, isActive: boolean): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    await service.setGroupActive(session.companyId, String(id), Boolean(isActive));
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyGroup', entityId: String(id), metadata: { isActive: Boolean(isActive) } });
    revalidate();
    return { success: true, data: null, message: isActive ? 'Grupo reactivado' : 'Grupo desactivado' };
  } catch (error) {
    return fail(error, companyId, { action: 'setGroupActive' });
  }
}

export async function listStudentsAction(filter: { groupId?: string; search?: string; includeInactive?: boolean } = {}): Promise<ActionResult<StudentRow[]>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    return {
      success: true,
      data: await service.listStudents(session.companyId, {
        groupId: typeof filter.groupId === 'string' && filter.groupId ? filter.groupId : undefined,
        search: typeof filter.search === 'string' ? filter.search.slice(0, 80) : undefined,
        includeInactive: filter.includeInactive === true,
      }),
    };
  } catch (error) {
    return fail(error);
  }
}

export async function getStudentAction(id: string): Promise<ActionResult<StudentDetail>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    const student = await service.getStudent(session.companyId, String(id));
    if (!student) return { success: false, error: 'La alumna no existe' };
    return { success: true, data: student };
  } catch (error) {
    return fail(error);
  }
}

export async function saveStudentAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const parsed = studentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    let savedId: string;
    if (id) {
      await service.updateStudent(session.companyId, String(id), parsed.data);
      savedId = String(id);
    } else {
      savedId = (await service.createStudent(session.companyId, parsed.data)).id;
    }
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: id ? 'UPDATE' : 'CREATE', entity: 'AcademyStudent', entityId: savedId });
    revalidate();
    return { success: true, data: { id: savedId }, message: id ? 'Ficha actualizada' : 'Alumna creada' };
  } catch (error) {
    return fail(error, companyId, { action: 'saveStudent' });
  }
}

export async function setStudentActiveAction(id: string, isActive: boolean): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    await service.setStudentActive(session.companyId, String(id), Boolean(isActive));
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyStudent', entityId: String(id), metadata: { isActive: Boolean(isActive) } });
    revalidate();
    return { success: true, data: null, message: isActive ? 'Alumna reactivada' : 'Alumna dada de baja' };
  } catch (error) {
    return fail(error, companyId, { action: 'setStudentActive' });
  }
}

export async function moveStudentToGroupAction(input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const parsed = moveStudentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    await service.moveStudentToGroup(session.companyId, parsed.data.studentId, parsed.data.groupId);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyStudent', entityId: parsed.data.studentId, metadata: { groupId: parsed.data.groupId } });
    revalidate();
    return { success: true, data: null, message: parsed.data.groupId ? 'Alumna movida de grupo' : 'Alumna sin grupo' };
  } catch (error) {
    return fail(error, companyId, { action: 'moveStudentToGroup' });
  }
}

export async function deleteStudentAction(id: string): Promise<ActionResult<{ keptPayments: number }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const result = await service.deleteStudent(session.companyId, String(id));
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'DELETE', entity: 'AcademyStudent', entityId: String(id), metadata: { keptPayments: result.keptPayments } });
    revalidate();
    return { success: true, data: result, message: result.keptPayments > 0 ? `Alumna eliminada. Sus ${result.keptPayments} pagos quedan registrados` : 'Alumna eliminada' };
  } catch (error) {
    return fail(error, companyId, { action: 'deleteStudent' });
  }
}

export async function getAttendanceSheetAction(groupId: string, date: string): Promise<ActionResult<AttendanceSheetRow[]>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    const day = isoDay.safeParse(date);
    if (!day.success) return { success: false, error: 'Fecha inválida' };
    return { success: true, data: await service.getAttendanceSheet(session.companyId, String(groupId), day.data) };
  } catch (error) {
    return fail(error);
  }
}

export async function saveAttendanceAction(input: unknown): Promise<ActionResult<{ saved: number }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const parsed = attendanceSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const result = await service.saveAttendance(session.companyId, parsed.data);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyAttendance', entityId: parsed.data.groupId, metadata: { date: parsed.data.date, marked: result.saved } });
    revalidate();
    return { success: true, data: result, message: 'Lista guardada' };
  } catch (error) {
    return fail(error, companyId, { action: 'saveAttendance' });
  }
}

export async function getPaymentBoardAction(period: string, groupId?: string): Promise<ActionResult<PaymentBoardRow[]>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    const parsed = chargePeriodSchema.safeParse(period);
    if (!parsed.success) return { success: false, error: 'Mes inválido' };
    return { success: true, data: await service.getPaymentBoard(session.companyId, parsed.data, groupId || undefined) };
  } catch (error) {
    return fail(error);
  }
}

export async function setMonthPaidAction(input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const parsed = monthPaymentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    await service.setMonthPaid(session.companyId, parsed.data);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: parsed.data.paid ? 'CREATE' : 'DELETE', entity: 'AcademyMonthlyPayment', entityId: parsed.data.studentId, metadata: { period: parsed.data.period, amount: parsed.data.amount ?? null } });
    revalidate();
    return { success: true, data: null, message: parsed.data.paid ? 'Mensualidad marcada como pagada' : 'Pago desmarcado' };
  } catch (error) {
    return fail(error, companyId, { action: 'setMonthPaid' });
  }
}

export async function shareAcademyPaymentLinkAction(studentId: string): Promise<ActionResult<string>> {
  try {
    const session = await requireAuthWithPermission('academy:write');
    return { success: true, data: await payments.getOrCreateAcademyPaymentLink(session.companyId, studentId) };
  } catch (error) {
    return fail(error);
  }
}

export async function listAcademyTransfersAction(): Promise<ActionResult<payments.AcademyTransferRow[]>> {
  try {
    const session = await requireAuthWithPermission('academy:write');
    return { success: true, data: await payments.listAcademyTransfers(session.companyId) };
  } catch (error) {
    return fail(error);
  }
}

const transferReviewSchema = z.discriminatedUnion('approve', [
  z.object({ id: z.string().min(1).max(64), approve: z.literal(true) }),
  z.object({ id: z.string().min(1).max(64), approve: z.literal(false), note: z.string().trim().min(1, 'Indica por qué no se pudo aprobar el comprobante').max(200) }),
]);

export async function reviewAcademyTransferAction(input: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const parsed = transferReviewSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const review = parsed.data;
    const result = await payments.reviewAcademyTransfer(companyId, session.id, review.id, review.approve, review.approve ? undefined : review.note);
    await createAuditLog({
      companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyPaymentAttempt', entityId: review.id,
      metadata: { ...result, status: review.approve ? 'PAID' : 'REJECTED' },
    });
    revalidate();
    return { success: true, data: null, message: review.approve ? 'Mensualidad marcada como pagada' : 'Comprobante rechazado' };
  } catch (error) {
    return fail(error, companyId, { action: 'reviewAcademyTransfer' });
  }
}

export async function getAcademyPaymentSettingsAction(): Promise<ActionResult<payments.AcademyPaymentSettings>> {
  try {
    const session = await requireAuthWithPermission('academy:manage');
    return { success: true, data: await payments.getAcademyPaymentSettings(session.companyId) };
  } catch (error) {
    return fail(error);
  }
}

export async function saveAcademyBankTransferInfoAction(value: unknown): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const parsed = z.string().trim().max(600, 'Los datos bancarios deben tener hasta 600 caracteres').safeParse(value);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    await payments.saveAcademyBankTransferInfo(companyId, parsed.data);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'CompanySettings', entityId: companyId, metadata: { academyBankTransferConfigured: Boolean(parsed.data) } });
    revalidate();
    return { success: true, data: null, message: 'Datos de transferencia guardados' };
  } catch (error) {
    return fail(error, companyId);
  }
}

// ── Inscripción pública ──────────────────────────────────────────────────────

function enrollmentUrl(token: string): string {
  return `${getAppUrl()}/academia/inscripcion/${token}`;
}

/** Idempotente: compartir el link varias veces no invalida uno que ya circula. */
export async function shareEnrollmentLinkAction(): Promise<ActionResult<string>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const token = await enrollment.getOrCreateEnrollmentToken(session.companyId);
    return { success: true, data: enrollmentUrl(token) };
  } catch (error) {
    return fail(error, companyId, { action: 'shareEnrollmentLink' });
  }
}

/** Invalida el link anterior: el que ya circuló deja de funcionar. */
export async function regenerateEnrollmentLinkAction(): Promise<ActionResult<string>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const token = await enrollment.regenerateEnrollmentToken(session.companyId);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyEnrollmentLink', entityId: 'enrollment-link', metadata: { regenerated: true } });
    return { success: true, data: enrollmentUrl(token), message: 'Link nuevo generado: el anterior ya no funciona' };
  } catch (error) {
    return fail(error, companyId, { action: 'regenerateEnrollmentLink' });
  }
}

export interface EnrollmentLinkView {
  url: string;
  /** PNG del QR del link, para mostrarlo en la sala o imprimirlo. */
  qrDataUrl: string;
}

/** Link y su QR. Crea el link si no existía (no invalida uno que ya circula). */
export async function getEnrollmentLinkAction(): Promise<ActionResult<EnrollmentLinkView>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const url = enrollmentUrl(await enrollment.getOrCreateEnrollmentToken(session.companyId));
    const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 640, errorCorrectionLevel: 'M' });
    return { success: true, data: { url, qrDataUrl } };
  } catch (error) {
    return fail(error, companyId, { action: 'getEnrollmentLink' });
  }
}

export async function getAutoApproveEnrollmentsAction(): Promise<ActionResult<boolean>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    return { success: true, data: await enrollment.getAutoApproveEnrollments(session.companyId) };
  } catch (error) {
    return fail(error);
  }
}

/** Aprobación automática: decide quién entra a la lista de alumnas sin revisión, por eso es de quien administra. */
export async function setAutoApproveEnrollmentsAction(value: boolean): Promise<ActionResult<boolean>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const parsed = z.boolean().safeParse(value);
    if (!parsed.success) return { success: false, error: 'Valor inválido' };
    const enabled = parsed.data;
    await enrollment.setAutoApproveEnrollments(session.companyId, enabled);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademyEnrollmentLink', entityId: 'enrollment-link', metadata: { autoApprove: enabled } });
    revalidate();
    return {
      success: true,
      data: enabled,
      message: enabled ? 'Las inscripciones crearán la ficha de la alumna al instante' : 'Las inscripciones quedarán pendientes hasta que las revises',
    };
  } catch (error) {
    return fail(error, companyId, { action: 'setAutoApproveEnrollments' });
  }
}

export async function listApplicationsAction(status: 'PENDING' | 'REVIEWED' = 'PENDING'): Promise<ActionResult<ApplicationRow[]>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    return { success: true, data: await enrollment.listApplications(session.companyId, status === 'REVIEWED' ? 'REVIEWED' : 'PENDING') };
  } catch (error) {
    return fail(error);
  }
}

export async function countPendingApplicationsAction(): Promise<ActionResult<number>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    return { success: true, data: await enrollment.countPendingApplications(session.companyId) };
  } catch (error) {
    return fail(error);
  }
}

export async function approveApplicationAction(id: string, input: unknown): Promise<ActionResult<{ studentId: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    const parsed = approveApplicationSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const result = await enrollment.approveApplication(session.companyId, String(id), parsed.data);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'CREATE', entity: 'AcademyStudent', entityId: result.studentId, metadata: { fromApplication: String(id) } });
    revalidate();
    return { success: true, data: result, message: 'Inscripción aprobada: la ficha de la alumna ya está creada' };
  } catch (error) {
    return fail(error, companyId, { action: 'approveApplication' });
  }
}

export async function rejectApplicationAction(id: string): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:write');
    companyId = session.companyId;
    await enrollment.rejectApplication(session.companyId, String(id));
    revalidate();
    return { success: true, data: null, message: 'Inscripción rechazada' };
  } catch (error) {
    return fail(error, companyId, { action: 'rejectApplication' });
  }
}

// ---------------------------------------------------------------------------
// Sitio web de la academia
// ---------------------------------------------------------------------------

export async function getAcademySiteAction(): Promise<ActionResult<AcademySiteEditorData>> {
  try {
    const session = await requireAuthWithPermission('academy:read');
    return { success: true, data: await siteService.getAcademySiteForEditor(session.companyId) };
  } catch (error) {
    return fail(error);
  }
}

export async function saveAcademySiteAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const parsed = academySiteInputSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const saved = await siteService.saveAcademySite(session.companyId, parsed.data);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademySite', entityId: saved.id, metadata: { slug: parsed.data.slug } });
    revalidate();
    revalidatePath(`/academia/${parsed.data.slug}`);
    if (saved.previousSlug && saved.previousSlug !== parsed.data.slug) revalidatePath(`/academia/${saved.previousSlug}`);
    return { success: true, data: { id: saved.id }, message: 'Sitio guardado' };
  } catch (error) {
    return fail(error, companyId, { action: 'saveAcademySite' });
  }
}

export async function setAcademySitePublishedAction(publish: boolean): Promise<ActionResult<null>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const { id, slug } = await siteService.setAcademySitePublished(session.companyId, publish === true);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademySite', entityId: id, metadata: { slug, isPublished: publish === true } });
    revalidate();
    revalidatePath(`/academia/${slug}`);
    return { success: true, data: null, message: publish ? 'Sitio publicado' : 'Sitio despublicado' };
  } catch (error) {
    return fail(error, companyId, { action: 'setAcademySitePublished' });
  }
}

// ---------------------------------------------------------------------------
// Dominio propio del sitio de la academia
// ---------------------------------------------------------------------------

const academyDomainSchema = z.object({ domain: z.string().trim().min(1, 'Escribe el dominio, por ejemplo miacademia.cl').max(253) });

export async function getAcademyDomainAction(): Promise<ActionResult<DomainView>> {
  let companyId: string | undefined;
  try {
    // Consultar el estado puede registrar el dominio en el servidor y marcarlo verificado: es de quien administra.
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    return { success: true, data: await domains.refreshAcademyDomain(session.companyId) };
  } catch (error) {
    return fail(error, companyId, { action: 'getAcademyDomain' });
  }
}

export async function setAcademyDomainAction(input: unknown): Promise<ActionResult<DomainView>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const parsed = academyDomainSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: firstIssue(parsed.error.issues) };
    const view = await domains.setAcademyDomain(session.companyId, parsed.data.domain);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademySite', entityId: session.companyId, metadata: { customDomain: view.domain } });
    revalidate();
    return { success: true, data: view, message: 'Dominio guardado' };
  } catch (error) {
    return fail(error, companyId, { action: 'setAcademyDomain' });
  }
}

export async function removeAcademyDomainAction(): Promise<ActionResult<DomainView>> {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('academy:manage');
    companyId = session.companyId;
    const view = await domains.removeAcademyDomain(session.companyId);
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'AcademySite', entityId: session.companyId, metadata: { customDomain: null } });
    revalidate();
    return { success: true, data: view, message: 'Dominio quitado' };
  } catch (error) {
    return fail(error, companyId, { action: 'removeAcademyDomain' });
  }
}
