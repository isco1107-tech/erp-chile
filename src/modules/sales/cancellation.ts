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

/**
 * Cuánto queda pagado el documento original al anular una Nota de Crédito que
 * lo había saldado. La nota, al emitirse, aplicó `min(su total, lo pendiente)`
 * — no su total —, así que revertir el total entero dejaba debiendo a un
 * cliente que pagó completo. Lo saldado sin dinero (pagado − cobrado neto) es
 * crédito de notas; primero lo cubren las OTRAS notas vigentes y lo que sobra
 * es lo que aplicó esta, que es lo único que se revierte.
 *
 * Un documento con pagos que no dejaron `Payment` (importación histórica) se
 * trata como si todo su pagado fuera crédito: igual que antes de esta regla.
 */
export function paidAfterCreditNoteCancel(input: {
  originalPaidAmount: number;
  originalCollected: number;
  otherCreditNotesTotal: number;
  cancelledNoteTotal: number;
}): number {
  const creditPortion = Math.max(0, input.originalPaidAmount - Math.max(0, input.originalCollected));
  const appliedByCancelledNote = Math.min(
    Math.max(0, input.cancelledNoteTotal),
    Math.max(0, creditPortion - Math.max(0, input.otherCreditNotesTotal))
  );
  return Math.max(0, input.originalPaidAmount - appliedByCancelledNote);
}

export const SUBMITTED_TO_SII_CANCEL_ERROR =
  'Este documento ya fue enviado al SII y no se puede anular. Emite una Nota de Crédito para corregirlo';
