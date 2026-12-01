import type { SiiSubmissionStatus } from '@prisma/client';

/**
 * Anular (ver CONTEXT.md) es dejar sin efecto dentro de Aether un documento
 * que aún no llega al SII. Un DTE ya despachado no se puede anular ante el
 * SII: se corrige con una Nota de Crédito (código 61).
 *
 * Se considera despachado si el SII entregó un Track ID o si el estado de
 * envío avanzó más allá de `PENDING` ("timbrado, aún no despachado"). Puro y
 * sin Prisma para que la UI pueda usar la misma regla que el servidor.
 *
 * `UNCONFIRMED` (la subida se cortó y el SII puede tenerlo) cuenta como
 * despachado: anularlo podría dejarlo anulado en Aether y vigente en el SII.
 *
 * Excepción: un DTE `REJECTED` nunca quedó vigente ante el SII (aunque tenga
 * Track ID) y una Nota de Crédito no puede referenciarlo, así que sí se anula
 * en Aether para revertir stock, pagos y asientos y volver a emitirlo.
 */
export function isSubmittedToSii(document: {
  siiTrackId: string | null;
  siiStatus: SiiSubmissionStatus | null;
}): boolean {
  if (document.siiStatus === 'REJECTED') return false;
  if (document.siiTrackId) return true;
  return Boolean(document.siiStatus) && document.siiStatus !== 'PENDING';
}

export const SUBMITTED_TO_SII_CANCEL_ERROR =
  'Este documento ya fue enviado al SII y no se puede anular. Emite una Nota de Crédito para corregirlo';

/**
 * Tiempo tras el cual una reserva de envío al SII (`siiSubmitClaimedAt`) se
 * considera abandonada. Mientras está viva, el documento se está subiendo: no
 * se puede anular, porque podría quedar CANCELLED en Aether y vigente en el SII.
 */
export const SII_SUBMIT_CLAIM_TTL_MS = 5 * 60 * 1000;

export function isSiiSubmissionInProgress(document: { siiSubmitClaimedAt: Date | null }, now: Date = new Date()): boolean {
  return Boolean(document.siiSubmitClaimedAt) && now.getTime() - document.siiSubmitClaimedAt!.getTime() < SII_SUBMIT_CLAIM_TTL_MS;
}

export const SII_SUBMISSION_IN_PROGRESS_CANCEL_ERROR =
  'Este documento se está enviando al SII en este momento. Espera unos minutos y revisa su estado antes de anularlo';
