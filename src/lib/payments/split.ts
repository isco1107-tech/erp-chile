/**
 * Pago de una deuda con varios medios (efectivo + transferencia, dos tarjetas…).
 *
 * Pieza común y pura: cada módulo registra cada parte con SU servicio de un
 * solo pago, dentro de UNA transacción, así todas las partes entran o ninguna.
 * Aquí solo viven los límites y la validación que comparten la pantalla y el
 * servidor (el servidor vuelve a validar el saldo con la fila bloqueada).
 */

/** Máximo de partes en un mismo pago: suficiente para «efectivo + dos tarjetas + transferencia». */
export const MAX_SPLIT_PARTS = 5;

export interface SplitPartAmount {
  amount: number;
}

export type SplitCheck = { ok: true; total: number } | { ok: false; error: string };

/**
 * Revisa las partes contra el saldo pendiente: al menos dos partes, cada una
 * un entero mayor a cero, y entre todas no más que lo que se debe.
 */
export function checkSplit(parts: SplitPartAmount[], pending: number): SplitCheck {
  if (parts.length < 2) return { ok: false, error: 'Indica al menos dos medios de pago' };
  if (parts.length > MAX_SPLIT_PARTS) return { ok: false, error: `Máximo ${MAX_SPLIT_PARTS} medios de pago en un mismo pago` };
  if (parts.some((part) => !Number.isSafeInteger(part.amount) || part.amount <= 0)) {
    return { ok: false, error: 'Cada medio de pago debe tener un monto mayor a cero' };
  }
  const total = parts.reduce((sum, part) => sum + part.amount, 0);
  if (total > pending) return { ok: false, error: 'La suma de los medios de pago supera el saldo pendiente' };
  return { ok: true, total };
}
