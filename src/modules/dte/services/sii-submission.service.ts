import type { DteType, SiiSubmissionStatus } from '@prisma/client';
import { after } from 'next/server';
import { prisma } from '@/lib/prisma';
import { captureException } from '@/lib/observability';
import { isDte, siiCode } from '@/lib/chile/dte/codes';
import { XmlSignatureError } from '@/lib/chile/dte/signature';
import { getToken, queryUploadStatus, SiiServiceError, SiiUploadRejectedError, uploadEnvioDte, type FetchLike } from '@/lib/chile/dte/sii-client';
import { cafEnvironmentOf, canSubmitBySiiCode, documentStatusFromUpload, prepareEnvio } from '@/lib/chile/dte/submission';
import { SII_SUBMIT_CLAIM_TTL_MS } from '@/modules/sales/cancellation';
import { loadSubmissionContext, SiiSetupError, type SubmissionContext } from './certificate.service';

/**
 * Envío de documentos de venta al SII y consulta de su resultado.
 *
 * Reglas que sostienen esto:
 * - Nunca dentro de la transacción de la venta: el SII es I/O externo y puede
 *   estar caído. La venta ya está confirmada cuando se llega acá.
 * - Un documento se reserva (`siiSubmitClaimedAt`, solo si sigue ISSUED y
 *   PENDING) antes de subirse: dos clics, el cron y un clic, o una anulación
 *   simultánea no lo suben dos veces ni lo dejan anulado y vigente en el SII.
 * - El DTE se firma UNA vez y esa versión se guarda antes de subir: los
 *   reintentos reenvían los mismos bytes, nunca una firma nueva.
 * - Si la subida se corta sin respuesta del SII, el documento queda
 *   `UNCONFIRMED`: el SII puede tenerlo. No se reenvía ni se anula hasta que
 *   una persona lo confirme en sii.cl (`resolveUnconfirmedSubmission`).
 * - Solo se reintenta lo que el SII dijo explícitamente que NO recibió.
 */

export class SiiSubmissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SiiSubmissionError';
  }
}

/** Errores cuyo mensaje ya está escrito para el usuario. */
export function isUserFacingSiiError(error: unknown): error is Error {
  return (
    error instanceof SiiSubmissionError ||
    error instanceof SiiSetupError ||
    error instanceof SiiServiceError ||
    error instanceof XmlSignatureError
  );
}

/** Sesión con el SII: el token se pide una vez por tanda y se reutiliza. */
export class SiiSession {
  private token: string | null = null;

  constructor(
    readonly context: SubmissionContext,
    private readonly fetchImpl: FetchLike = fetch
  ) {}

  async getToken(): Promise<string> {
    this.token ??= await getToken(this.context.environment, this.context.credentials, this.fetchImpl);
    return this.token;
  }

  get fetch(): FetchLike {
    return this.fetchImpl;
  }
}

export interface SubmissionOutcome {
  status: SiiSubmissionStatus;
  trackId: string | null;
  detail: string | null;
}

/** Tipos que se envían por EnvioDTE (todo DTE menos las boletas). */
export const SUBMITTABLE_TYPES: DteType[] = ['FACTURA_33', 'FACTURA_EXENTA_34', 'GUIA_DESPACHO_52', 'NOTA_DEBITO_56', 'NOTA_CREDITO_61'];

/** Intentos fallidos tras los cuales el cron deja de reintentar solo. */
export const MAX_AUTOMATIC_ATTEMPTS = 3;

const UNCONFIRMED_DETAIL =
  'La conexión con el SII se cortó durante la subida y no sabemos si recibió el documento. Revísalo en sii.cl antes de volver a enviarlo o anularlo.';

/** Sube un documento emitido al SII. Lanza errores con mensaje para el usuario. */
export async function submitSalesDocument(companyId: string, documentId: string, session?: SiiSession): Promise<SubmissionOutcome> {
  const doc = await prisma.salesDocument.findFirst({
    where: { id: documentId, companyId },
    select: { id: true, dteType: true, folio: true, status: true, signedXml: true, siiStatus: true, siiTrackId: true },
  });
  if (!doc) throw new SiiSubmissionError('El documento no existe o no pertenece a tu empresa');
  if (doc.status !== 'ISSUED') throw new SiiSubmissionError('Solo se envían documentos emitidos');
  if (!isDte(doc.dteType)) throw new SiiSubmissionError('Este documento no es tributario: no se envía al SII');
  const code = siiCode(doc.dteType);
  if (!canSubmitBySiiCode(code)) throw new SiiSubmissionError('Las boletas se informan al SII por otro canal, todavía no disponible en Aether');
  if (!doc.signedXml || doc.folio === null) {
    throw new SiiSubmissionError('Este documento se emitió sin folio autorizado (CAF), así que no tiene timbre y no se puede enviar');
  }
  if (doc.siiStatus === 'UNCONFIRMED') {
    throw new SiiSubmissionError('No sabemos si el SII ya tiene este documento. Revísalo en sii.cl y marca el resultado antes de volver a enviarlo');
  }
  if (doc.siiTrackId || doc.siiStatus !== 'PENDING') throw new SiiSubmissionError('Este documento ya fue enviado al SII');

  const sii = session ?? new SiiSession(await loadSubmissionContext(companyId));
  const ctx = sii.context;

  const cafEnvironment = cafEnvironmentOf(doc.signedXml);
  if (cafEnvironment && cafEnvironment !== ctx.environment) {
    throw new SiiSubmissionError(
      cafEnvironment === 'certificacion'
        ? 'Este documento se timbró con folios de certificación (pruebas): no se puede enviar a producción. Anúlalo y emítelo de nuevo con un CAF de producción'
        : 'Este documento se timbró con folios de producción y la empresa está configurada en certificación: cambia el ambiente a producción para enviarlo'
    );
  }

  const now = new Date();
  const claimed = await prisma.salesDocument.updateMany({
    where: {
      id: doc.id,
      companyId,
      status: 'ISSUED',
      siiStatus: 'PENDING',
      siiTrackId: null,
      OR: [{ siiSubmitClaimedAt: null }, { siiSubmitClaimedAt: { lt: new Date(now.getTime() - SII_SUBMIT_CLAIM_TTL_MS) } }],
    },
    data: { siiSubmitClaimedAt: now, siiSubmitAttempts: { increment: 1 } },
  });
  if (claimed.count === 0) throw new SiiSubmissionError('Este documento ya se está enviando al SII o cambió de estado; recarga la página');

  /** `true` desde que se empieza a subir: un error de ahí en adelante puede haber llegado al SII. */
  let uploading = false;
  let trackId: string | null = null;
  try {
    const envioInput = {
      siiCode: code,
      folio: doc.folio,
      issuerRut: ctx.companyRut,
      senderRut: ctx.senderRut,
      resolutionDate: ctx.resolutionDate,
      resolutionNumber: ctx.resolutionNumber,
      credentials: ctx.credentials,
      now,
    };
    let prepared = prepareEnvio({ ...envioInput, storedXml: doc.signedXml });
    if (prepared.newlySigned) {
      // Solo si nadie lo firmó antes: la primera firma guardada es la definitiva.
      const saved = await prisma.salesDocument.updateMany({
        where: { id: doc.id, companyId, signedXml: doc.signedXml },
        data: { signedXml: prepared.signedDteXml },
      });
      if (saved.count === 0) {
        // Otro proceso lo firmó entre medio: se sube SU versión, la guardada.
        const current = await prisma.salesDocument.findFirst({ where: { id: doc.id, companyId }, select: { signedXml: true } });
        if (!current?.signedXml) throw new SiiSubmissionError('El documento cambió mientras se enviaba; recarga la página');
        prepared = prepareEnvio({ ...envioInput, storedXml: current.signedXml });
      }
    }

    const token = await sii.getToken();
    uploading = true;
    trackId = await uploadEnvioDte(
      ctx.environment,
      { token, senderRut: ctx.senderRut, companyRut: ctx.companyRut, xml: prepared.envioXml },
      sii.fetch
    );

    await saveSent(companyId, doc.id, trackId);
    return { status: 'SENT', trackId, detail: null };
  } catch (error) {
    if (trackId) {
      // El SII lo recibió pero no se pudo guardar el Track ID: un reintento
      // inmediato, y si tampoco resulta, queda en observabilidad. La reserva
      // NO se libera, así que nadie lo reenvía mientras tanto.
      try {
        await saveSent(companyId, doc.id, trackId);
        return { status: 'SENT', trackId, detail: null };
      } catch (retryError) {
        captureException(retryError, { module: 'dte', companyId, extra: { documentId: doc.id, trackId, etapa: 'guardar-track-id' } });
        throw new SiiSubmissionError(`El SII recibió el documento (Track ID ${trackId}), pero no se pudo registrar. Avísale a soporte con ese número.`);
      }
    }

    const notReceived = !uploading || error instanceof SiiUploadRejectedError;
    const detail = notReceived ? (isUserFacingSiiError(error) ? error.message : 'Error inesperado al preparar el envío') : UNCONFIRMED_DETAIL;
    if (!isUserFacingSiiError(error)) captureException(error, { module: 'dte', companyId, extra: { documentId: doc.id, etapa: uploading ? 'subida' : 'preparacion' } });
    await prisma.salesDocument
      .updateMany({
        where: { id: doc.id, companyId },
        data: notReceived
          ? { siiSubmitClaimedAt: null, siiStatusDetail: detail.slice(0, 500) }
          : { siiSubmitClaimedAt: null, siiStatus: 'UNCONFIRMED', siiStatusAt: new Date(), siiStatusDetail: detail },
      })
      .catch((releaseError: unknown) => captureException(releaseError, { module: 'dte', companyId, extra: { documentId: doc.id } }));
    if (!notReceived) throw new SiiSubmissionError(UNCONFIRMED_DETAIL);
    throw error;
  }
}

async function saveSent(companyId: string, documentId: string, trackId: string): Promise<void> {
  await prisma.salesDocument.updateMany({
    where: { id: documentId, companyId },
    data: { siiTrackId: trackId, siiStatus: 'SENT', siiStatusAt: new Date(), siiStatusDetail: null, siiSubmitClaimedAt: null },
  });
}

/** No se vuelve a preguntar al SII por un mismo documento antes de esto. */
const MIN_REFRESH_INTERVAL_MS = 60 * 1000;

/** Consulta al SII el resultado de un documento ya enviado y lo guarda. */
export async function refreshSalesDocumentStatus(
  companyId: string,
  documentId: string,
  session?: SiiSession,
  options: { force?: boolean } = {}
): Promise<SubmissionOutcome> {
  const doc = await prisma.salesDocument.findFirst({
    where: { id: documentId, companyId },
    select: { id: true, siiTrackId: true, siiStatus: true, siiStatusDetail: true, siiStatusAt: true, updatedAt: true },
  });
  if (!doc) throw new SiiSubmissionError('El documento no existe o no pertenece a tu empresa');
  if (!doc.siiTrackId) throw new SiiSubmissionError('Este documento todavía no se ha enviado al SII');
  const current = { status: doc.siiStatus ?? 'SENT', trackId: doc.siiTrackId, detail: doc.siiStatusDetail };
  // Aceptado, rechazado o sin confirmar ya no cambian por consultar el Track ID.
  if (doc.siiStatus !== 'SENT') return current;
  // Límite por documento: cada consulta pide semilla y token al SII.
  if (!options.force && Date.now() - doc.updatedAt.getTime() < MIN_REFRESH_INTERVAL_MS) return current;

  const sii = session ?? new SiiSession(await loadSubmissionContext(companyId));
  const result = await queryUploadStatus(
    sii.context.environment,
    { token: await sii.getToken(), companyRut: sii.context.companyRut, trackId: doc.siiTrackId },
    sii.fetch
  );
  const update = documentStatusFromUpload(result);

  if (update.kind === 'back-to-pending') {
    // El sobre no entró: el documento vuelve a pendiente, sin Track ID.
    await prisma.salesDocument.updateMany({
      where: { id: doc.id, companyId, siiTrackId: doc.siiTrackId },
      data: { siiStatus: 'PENDING', siiTrackId: null, siiStatusAt: new Date(), siiStatusDetail: update.detail.slice(0, 500) },
    });
    return { status: 'PENDING', trackId: null, detail: update.detail };
  }
  if (update.status === 'SENT') {
    // Sin novedad: `siiStatusAt` se queda en la fecha del envío, que es la
    // que acota hasta cuándo el cron sigue preguntando.
    await prisma.salesDocument.updateMany({ where: { id: doc.id, companyId, siiTrackId: doc.siiTrackId }, data: { siiStatusDetail: update.detail } });
    return { status: 'SENT', trackId: doc.siiTrackId, detail: update.detail };
  }
  await prisma.salesDocument.updateMany({
    where: { id: doc.id, companyId, siiTrackId: doc.siiTrackId },
    data: { siiStatus: update.status, siiStatusAt: new Date(), siiStatusDetail: update.detail?.slice(0, 500) ?? null },
  });
  return { status: update.status, trackId: doc.siiTrackId, detail: update.detail };
}

/**
 * Resultado de revisar en sii.cl un envío sin confirmar: o el SII lo tiene
 * (queda aceptado, con la constancia de quién lo verificó) o no lo tiene
 * (vuelve a pendiente y se puede enviar de nuevo).
 */
export async function resolveUnconfirmedSubmission(
  companyId: string,
  documentId: string,
  resolution: 'IN_SII' | 'NOT_IN_SII',
  userEmail: string
): Promise<SubmissionOutcome> {
  const data =
    resolution === 'IN_SII'
      ? { siiStatus: 'ACCEPTED' as const, siiStatusAt: new Date(), siiStatusDetail: `Confirmado en sii.cl por ${userEmail}`.slice(0, 500) }
      : { siiStatus: 'PENDING' as const, siiTrackId: null, siiStatusAt: new Date(), siiStatusDetail: `Revisado en sii.cl por ${userEmail}: el SII no lo tenía`.slice(0, 500) };
  const updated = await prisma.salesDocument.updateMany({ where: { id: documentId, companyId, siiStatus: 'UNCONFIRMED' }, data });
  if (updated.count === 0) throw new SiiSubmissionError('Este documento no está pendiente de confirmación');
  return { status: data.siiStatus, trackId: null, detail: data.siiStatusDetail };
}

/**
 * Después de emitir: si la empresa tiene la facturación encendida y pidió
 * envío automático, sube el documento. Nunca lanza: la venta ya está hecha y
 * lo que no salga ahora lo reintenta el cron o el botón del documento.
 */
export async function autoSubmitAfterIssue(companyId: string, documentId: string): Promise<void> {
  try {
    const settings = await prisma.companySettings.findFirst({
      where: { companyId, company: { features: { hasDteBilling: true } } },
      select: { siiAutoSend: true, siiEnvironment: true },
    });
    if (!settings?.siiAutoSend || !settings.siiEnvironment) return;
    const doc = await prisma.salesDocument.findFirst({
      where: { id: documentId, companyId, status: 'ISSUED', siiStatus: 'PENDING', dteType: { in: SUBMITTABLE_TYPES } },
      select: { id: true },
    });
    if (!doc) return;
    await submitSalesDocument(companyId, doc.id);
  } catch (error) {
    if (isUserFacingSiiError(error)) return; // ya quedó en `siiStatusDetail`
    captureException(error, { module: 'dte', companyId, extra: { documentId, etapa: 'envio-automatico' } });
  }
}

/**
 * Programa `autoSubmitAfterIssue` para DESPUÉS de responder (Ventas, POS,
 * Tienda en línea). Fuera de una petición (un script, una prueba) `after()`
 * no existe: no pasa nada y el cron lo toma en su próxima vuelta.
 */
export function scheduleSiiAutoSubmit(companyId: string, document: { id: string; status: string; siiStatus: SiiSubmissionStatus | null; dteType: DteType }): void {
  if (document.status !== 'ISSUED' || document.siiStatus !== 'PENDING' || !SUBMITTABLE_TYPES.includes(document.dteType)) return;
  try {
    after(() => autoSubmitAfterIssue(companyId, document.id));
  } catch {
    // Sin contexto de petición: queda para el cron.
  }
}

export interface SyncSummary {
  companies: number;
  submitted: number;
  refreshed: number;
  failed: number;
  /** `true` si se cortó por tiempo y quedaron documentos para la próxima vuelta. */
  truncated: boolean;
}

/** Días desde el envío en que se sigue consultando un documento sin respuesta. */
const REFRESH_WINDOW_DAYS = 30;

/**
 * Tanda del cron: por cada empresa con la facturación encendida y el envío
 * configurado, consulta los enviados sin respuesta y, si tiene envío
 * automático, sube los pendientes que no hayan fallado ya varias veces. Un
 * problema en una empresa no frena a las demás. Deja de tomar documentos
 * nuevos al agotar `budgetMs`, para no cortarse a mitad de una subida.
 */
export async function syncSiiSubmissions(
  options: { perCompany?: number; budgetMs?: number; fetchImpl?: FetchLike; now?: () => number } = {}
): Promise<SyncSummary> {
  const perCompany = options.perCompany ?? 20;
  const clock = options.now ?? Date.now;
  const deadline = clock() + (options.budgetMs ?? 200_000);
  const summary: SyncSummary = { companies: 0, submitted: 0, refreshed: 0, failed: 0, truncated: false };
  const outOfTime = () => {
    if (clock() < deadline) return false;
    summary.truncated = true;
    return true;
  };

  const companies = await prisma.companySettings.findMany({
    where: {
      siiEnvironment: { not: null },
      company: { status: { in: ['ACTIVE', 'TRIAL'] }, features: { hasDteBilling: true }, dteCertificates: { some: { revokedAt: null } } },
    },
    select: { companyId: true, siiAutoSend: true },
  });

  for (const { companyId, siiAutoSend } of companies) {
    if (outOfTime()) break;
    summary.companies += 1;
    let session: SiiSession;
    try {
      session = new SiiSession(await loadSubmissionContext(companyId), options.fetchImpl);
    } catch (error) {
      if (!(error instanceof SiiSetupError)) captureException(error, { module: 'dte', companyId, extra: { etapa: 'cron-contexto' } });
      continue;
    }

    const since = new Date(clock() - REFRESH_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const sent = await prisma.salesDocument.findMany({
      where: { companyId, siiStatus: 'SENT', siiTrackId: { not: null }, siiStatusAt: { gte: since } },
      select: { id: true },
      orderBy: { siiStatusAt: 'asc' },
      take: perCompany,
    });
    for (const doc of sent) {
      if (outOfTime()) break;
      try {
        await refreshSalesDocumentStatus(companyId, doc.id, session, { force: true });
        summary.refreshed += 1;
      } catch (error) {
        summary.failed += 1;
        if (!isUserFacingSiiError(error)) captureException(error, { module: 'dte', companyId, extra: { documentId: doc.id, etapa: 'cron-consulta' } });
      }
    }

    if (!siiAutoSend) continue;
    const pending = await prisma.salesDocument.findMany({
      where: {
        companyId,
        status: 'ISSUED',
        siiStatus: 'PENDING',
        siiTrackId: null,
        signedXml: { not: null },
        dteType: { in: SUBMITTABLE_TYPES },
        siiSubmitAttempts: { lt: MAX_AUTOMATIC_ATTEMPTS },
      },
      select: { id: true },
      // Por fecha de emisión: una nota de crédito sale después de su factura.
      orderBy: [{ issueDate: 'asc' }, { folio: 'asc' }],
      take: perCompany,
    });
    for (const doc of pending) {
      if (outOfTime()) break;
      try {
        await submitSalesDocument(companyId, doc.id, session);
        summary.submitted += 1;
      } catch (error) {
        summary.failed += 1;
        if (!isUserFacingSiiError(error)) captureException(error, { module: 'dte', companyId, extra: { documentId: doc.id, etapa: 'cron-envio' } });
        // Sin conexión o SII en mantención: no tiene sentido seguir con esta empresa.
        if (error instanceof SiiServiceError && !(error instanceof SiiUploadRejectedError) && !error.siiCode) break;
        if (error instanceof SiiSubmissionError && error.message === UNCONFIRMED_DETAIL) break;
      }
    }
  }
  return summary;
}
