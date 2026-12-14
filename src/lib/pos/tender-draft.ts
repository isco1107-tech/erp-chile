import { cleanRut, formatRut, validateRut } from '@/lib/chile/rut';
import { BANK_CODES, type BankCode } from '@/lib/treasury/banks';
import { chequeDueDateProblem, localDateKey } from '@/modules/pos/calc';
import type { PosChequeInput, PosTenderMethod } from '@/modules/pos/schema';

/**
 * Lo que el cajero va escribiendo en el cobro para los medios que piden datos
 * propios: el cheque (para la cartera de Tesorería) y el nombre de «Otro
 * medio». Solo ayuda a la pantalla: el servidor vuelve a validar todo con
 * `posTenderSchema` y la fecha con la zona horaria de la empresa.
 */
export interface ChequeDraft {
  number: string;
  bankCode: string;
  /** AAAA-MM-DD; vacío = hoy (cheque al día). */
  dueDate: string;
  drawerRut: string;
  drawerName: string;
}

export const EMPTY_CHEQUE_DRAFT: ChequeDraft = { number: '', bankCode: '', dueDate: '', drawerRut: '', drawerName: '' };

/** Las cajas de esta app están en Chile: «hoy» para un cheque es el día de Santiago, no el del navegador. */
export const POS_TIME_ZONE = 'America/Santiago';

export function todayKey(now: Date = new Date()): string {
  return localDateKey(now, POS_TIME_ZONE);
}

function isBankCode(code: string): code is BankCode {
  return (BANK_CODES as readonly string[]).includes(code);
}

/** Primer problema del cheque, en el orden en que el cajero llena el formulario; `null` si está completo. */
export function chequeDraftProblem(draft: ChequeDraft, today: string): string | null {
  if (!/^\d{1,12}$/.test(draft.number.trim())) return 'Escribe el N° del cheque (solo dígitos, hasta 12).';
  if (!isBankCode(draft.bankCode)) return 'Elige el banco del cheque.';
  const due = chequeDueDateProblem(draft.dueDate || today, today);
  if (due) return due;
  const rut = draft.drawerRut.trim();
  if (!rut) return 'Escribe el RUT de quien gira el cheque.';
  if (!validateRut(rut)) return 'El RUT de quien gira el cheque no es válido: revisa el dígito verificador.';
  return null;
}

/** El cheque listo para enviar (llamar solo si `chequeDraftProblem` devolvió `null`). */
export function chequeFromDraft(draft: ChequeDraft, today: string): PosChequeInput {
  const bankCode = isBankCode(draft.bankCode) ? draft.bankCode : BANK_CODES[0];
  const name = draft.drawerName.trim();
  return {
    number: draft.number.trim(),
    bankCode,
    dueDate: draft.dueDate || today,
    drawerRut: formatRut(cleanRut(draft.drawerRut)),
    ...(name ? { drawerName: name.slice(0, 120) } : {}),
  };
}

/** «Otro medio» necesita saber cuál fue (Mercado Pago, gift card…): queda en el cobro y en el arqueo. */
export function otherTenderProblem(detail: string): string | null {
  return detail.trim() ? null : 'Indica qué medio usó el cliente (por ejemplo, Mercado Pago).';
}

/** Lo que falta para cobrar con el medio elegido, o `null` si ese medio no pide nada más. */
export function tenderDraftProblem(method: PosTenderMethod, draft: { cheque: ChequeDraft; detail: string }, today: string): string | null {
  if (method === 'CHEQUE') return chequeDraftProblem(draft.cheque, today);
  if (method === 'OTRO') return otherTenderProblem(draft.detail);
  return null;
}
