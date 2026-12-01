'use server';

import { revalidatePath } from 'next/cache';
import { assertChile, authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { siiConfigSchema, MAX_CERTIFICATE_BYTES, resolveUnconfirmedSchema } from '../schema';
import * as certificateService from '../services/certificate.service';
import {
  isUserFacingSiiError,
  refreshSalesDocumentStatus,
  resolveUnconfirmedSubmission,
  submitSalesDocument,
  type SubmissionOutcome,
} from '../services/sii-submission.service';

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

const SETTINGS_PATH = '/dashboard/settings/folios';

function toErrorMessage(error: unknown, fallback: string, context: Record<string, unknown>): string {
  const authMessage = authErrorMessage(error);
  if (authMessage) return authMessage;
  if (isUserFacingSiiError(error)) return error.message;
  captureException(error, { module: 'dte', extra: context });
  return fallback;
}

/** Estado del certificado y de la configuración del envío (sin nada secreto). */
export async function getSiiSetupAction(): Promise<ActionResult<certificateService.SiiSetup>> {
  try {
    const session = await requireAuthWithPermission('dte:manage_caf');
    assertChile(session);
    return { success: true, data: await certificateService.getSiiSetup(session.companyId) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'No se pudo leer la configuración del SII', { action: 'getSiiSetup' }) };
  }
}

/**
 * Carga el certificado (.pfx/.p12). La contraseña solo se usa para abrirlo en
 * esta llamada: no se guarda, no se registra y no vuelve al navegador.
 */
export async function uploadCertificateAction(formData: FormData): Promise<ActionResult<certificateService.CertificateSummary>> {
  try {
    const session = await requireAuthWithPermission('dte:manage_caf');
    assertChile(session);
    const file = formData.get('file');
    const password = formData.get('password');
    const holderRut = formData.get('holderRut');
    if (!(file instanceof File) || file.size === 0) return { success: false, error: 'Adjunta el archivo .pfx o .p12 del certificado' };
    if (file.size > MAX_CERTIFICATE_BYTES) return { success: false, error: 'El archivo es demasiado grande para ser un certificado digital' };
    if (typeof password !== 'string' || password.length === 0) return { success: false, error: 'Escribe la contraseña del certificado' };
    if (password.length > 200) return { success: false, error: 'La contraseña es demasiado larga' };

    const saved = await certificateService.uploadCertificate(session.companyId, session.id, {
      pfx: Buffer.from(await file.arrayBuffer()),
      password,
      holderRut: typeof holderRut === 'string' ? holderRut.slice(0, 20) : undefined,
    });

    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'DteCertificate',
      entityId: saved.id,
      metadata: { holderRut: saved.holderRut, notAfter: saved.notAfter.toISOString(), fingerprintSha1: saved.fingerprintSha1 },
    });
    revalidatePath(SETTINGS_PATH);
    return { success: true, data: saved, message: `Certificado de ${saved.holderName} cargado` };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'No se pudo cargar el certificado', { action: 'uploadCertificate' }) };
  }
}

export async function revokeCertificateAction(): Promise<ActionResult<null>> {
  try {
    const session = await requireAuthWithPermission('dte:manage_caf');
    assertChile(session);
    const revokedId = await certificateService.revokeCertificate(session.companyId);
    if (!revokedId) return { success: false, error: 'No hay un certificado vigente' };
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'DteCertificate',
      entityId: revokedId,
      metadata: { revoked: true },
    });
    revalidatePath(SETTINGS_PATH);
    return { success: true, data: null, message: 'Certificado quitado: no se enviarán documentos hasta cargar otro' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'No se pudo quitar el certificado', { action: 'revokeCertificate' }) };
  }
}

export async function updateSiiConfigAction(input: unknown): Promise<ActionResult<null>> {
  try {
    const session = await requireAuthWithPermission('dte:manage_caf');
    assertChile(session);
    const parsed = siiConfigSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    await certificateService.updateSiiConfig(session.companyId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CompanySettings',
      entityId: session.companyId,
      metadata: { siiEnvironment: parsed.data.environment, siiAutoSend: parsed.data.autoSend },
    });
    revalidatePath(SETTINGS_PATH);
    return { success: true, data: null, message: 'Configuración del envío al SII guardada' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'No se pudo guardar la configuración', { action: 'updateSiiConfig' }) };
  }
}

const OUTCOME_MESSAGE: Record<SubmissionOutcome['status'], string> = {
  PENDING: 'El documento sigue pendiente de envío',
  SENT: 'Enviado al SII. El resultado suele estar en unos minutos',
  ACCEPTED: 'El SII aceptó el documento',
  ACCEPTED_WITH_OBJECTIONS: 'El SII aceptó el documento con reparos',
  REJECTED: 'El SII rechazó el documento',
  UNCONFIRMED: 'No sabemos si el SII recibió el documento: revísalo en sii.cl',
};

export async function submitSalesDocumentToSiiAction(documentId: string): Promise<ActionResult<SubmissionOutcome>> {
  try {
    const session = await requireAuthWithPermission('sales:write');
    assertChile(session);
    if (typeof documentId !== 'string' || documentId.length === 0 || documentId.length > 64) {
      return { success: false, error: 'Documento inválido' };
    }
    const outcome = await submitSalesDocument(session.companyId, documentId);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'SalesDocument',
      entityId: documentId,
      metadata: { siiEnvio: true, siiTrackId: outcome.trackId },
    });
    revalidatePath(`/dashboard/sales/${documentId}`);
    return { success: true, data: outcome, message: OUTCOME_MESSAGE[outcome.status] };
  } catch (error) {
    revalidatePath(`/dashboard/sales/${documentId}`);
    return { success: false, error: toErrorMessage(error, 'No se pudo enviar el documento al SII', { action: 'submitToSii', documentId }) };
  }
}

export async function refreshSalesDocumentSiiStatusAction(documentId: string): Promise<ActionResult<SubmissionOutcome>> {
  try {
    const session = await requireAuthWithPermission('sales:read');
    assertChile(session);
    if (typeof documentId !== 'string' || documentId.length === 0 || documentId.length > 64) {
      return { success: false, error: 'Documento inválido' };
    }
    const outcome = await refreshSalesDocumentStatus(session.companyId, documentId);
    revalidatePath(`/dashboard/sales/${documentId}`);
    return { success: true, data: outcome, message: OUTCOME_MESSAGE[outcome.status] };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'No se pudo consultar el estado en el SII', { action: 'refreshSiiStatus', documentId }) };
  }
}

/**
 * Cierra un envío sin confirmar según lo que la persona vio en sii.cl. Es una
 * decisión tributaria (marca un documento como vigente ante el SII o permite
 * reenviarlo), así que exige el permiso de administración del SII y queda en
 * la bitácora con su autor.
 */
export async function resolveUnconfirmedSubmissionAction(input: unknown): Promise<ActionResult<SubmissionOutcome>> {
  try {
    const session = await requireAuthWithPermission('dte:manage_caf');
    assertChile(session);
    const parsed = resolveUnconfirmedSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: 'Datos inválidos' };
    const { documentId, resolution } = parsed.data;
    const outcome = await resolveUnconfirmedSubmission(session.companyId, documentId, resolution, session.email);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'SalesDocument',
      entityId: documentId,
      metadata: { siiConfirmacionManual: resolution },
    });
    revalidatePath(`/dashboard/sales/${documentId}`);
    return {
      success: true,
      data: outcome,
      message: resolution === 'IN_SII' ? 'Marcado como recibido por el SII' : 'Listo: puedes volver a enviarlo',
    };
  } catch (error) {
    return { success: false, error: toErrorMessage(error, 'No se pudo registrar la revisión', { action: 'resolveUnconfirmed' }) };
  }
}
