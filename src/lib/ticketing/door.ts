/**
 * Lógica pura de Aether Puerta (control de acceso a eventos). El QR de cada
 * entrada es directamente su `TicketSale.qrCode` (un UUID, ver
 * `/api/verify/ticket/[qrCode]/qr`); el lector o el teclado pueden traer
 * espacios, mayúsculas o el texto pegado de un enlace.
 */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** El código de la entrada dentro de lo leído, en minúsculas; `null` si no hay uno con forma de entrada. */
export function normalizeTicketCode(raw: string): string | null {
  const match = raw.trim().match(UUID);
  return match ? match[0].toLowerCase() : null;
}

export type DoorOutcome = 'ADMITTED' | 'ALREADY_USED' | 'UNPAID' | 'WRONG_EVENT' | 'NOT_FOUND';

/** Lo que el equipo de la puerta necesita ver; nunca correo, teléfono ni montos del comprador. */
export interface DoorCheckInResult {
  outcome: DoorOutcome;
  buyerName: string | null;
  ticketTypeName: string | null;
  eventName: string | null;
  /** Personas que entran con esta entrada (una orden puede traer varias). */
  quantity: number | null;
  /** Cuándo se registró el ingreso (el de ahora, o el primero si ya se había usado). ISO. */
  checkedInAt: string | null;
}

export const DOOR_OUTCOME_TEXT: Record<DoorOutcome, { title: string; detail: string; tone: 'success' | 'warning' | 'danger' }> = {
  ADMITTED: { title: 'Entrada válida', detail: 'Puede ingresar.', tone: 'success' },
  ALREADY_USED: { title: 'Entrada ya usada', detail: 'Esta entrada ya ingresó. No la dejes pasar de nuevo.', tone: 'danger' },
  UNPAID: { title: 'Pago sin confirmar', detail: 'La entrada existe pero su pago no está confirmado. Deriva a la boletería.', tone: 'warning' },
  WRONG_EVENT: { title: 'Es de otro evento', detail: 'Esta entrada es válida, pero para otro evento.', tone: 'warning' },
  NOT_FOUND: { title: 'Entrada no encontrada', detail: 'El código no corresponde a ninguna entrada de tu empresa.', tone: 'danger' },
};

/**
 * Un lector de cámara ve el mismo QR muchas veces por segundo mientras sigue
 * en cuadro: el mismo código dentro de `windowMs` no se vuelve a enviar.
 */
export function shouldSubmitScan(code: string, last: { code: string; at: number } | null, now: number, windowMs = 4000): boolean {
  return !last || last.code !== code || now - last.at >= windowMs;
}

/** Personas que ingresaron y personas con entrada pagada, sumando todos los tipos de entrada del evento. */
export function doorCounters(rows: ReadonlyArray<{ checkedInPeople: number; quantityConfirmed: number }>): { checkedIn: number; confirmed: number } {
  return rows.reduce((acc, row) => ({ checkedIn: acc.checkedIn + row.checkedInPeople, confirmed: acc.confirmed + row.quantityConfirmed }), { checkedIn: 0, confirmed: 0 });
}
