/**
 * Socios y Cobros — importar el historial de pagos desde Excel (lógica pura).
 *
 * Cada fila es un pago de una persona ya anotada. Se aplica a sus cobros
 * pendientes del más antiguo al más nuevo (un pago grande puede saldar varios).
 * Nada se inventa: si una persona no existe, es ambigua, o el pago supera lo que
 * debe, la fila queda con error y no se importa. Importar dos veces el mismo
 * archivo no duplica: cada pago guarda su marca (archivo + fila) y se omite.
 */

import { cleanRut, validateRut } from '@/lib/chile/rut';
import { applyPayment } from './calc';
import { normalizeKey, parseClpAmount, parseSheetDate } from './import';
import type { FieldSpec } from '@/lib/import/mapping';

export type PaymentImportKey = 'rut' | 'email' | 'name' | 'paidOn' | 'amount' | 'method' | 'operationRef' | 'note';

export const PAYMENT_IMPORT_COLUMNS: FieldSpec<PaymentImportKey>[] = [
  { key: 'rut', label: 'RUT', required: false, aliases: ['rut', 'run', 'rut socio', 'rut alumno'], hint: 'Con o sin puntos. Con el RUT se reconoce a la persona sin errores.' },
  { key: 'email', label: 'Correo', required: false, aliases: ['correo', 'email', 'e mail', 'mail', 'correo electronico'], hint: 'Sirve para reconocer a la persona si no hay RUT.' },
  { key: 'name', label: 'Nombre', required: false, aliases: ['nombre', 'nombre completo', 'persona', 'socio', 'socia', 'alumno', 'alumna', 'pagador'], hint: 'Debe escribirse igual que en Socios y Cobros. Pon al menos el RUT, el correo o el nombre.' },
  { key: 'paidOn', label: 'Fecha de pago', required: true, aliases: ['fecha de pago', 'fecha pago', 'fecha', 'pagado el', 'dia de pago', 'fecha deposito', 'fecha transferencia'], hint: 'Día en que pagó: 05-01-2027.' },
  { key: 'amount', label: 'Monto pagado', required: true, aliases: ['monto pagado', 'monto', 'pago', 'abono', 'importe', 'valor pagado', 'valor', 'total pagado'], hint: 'Monto en pesos enteros.' },
  { key: 'method', label: 'Medio de pago', required: false, aliases: ['medio de pago', 'medio', 'forma de pago', 'metodo de pago', 'metodo', 'tipo de pago'], hint: 'Transferencia, efectivo, débito, crédito, cheque u otro. Si falta: transferencia.' },
  { key: 'operationRef', label: 'N° de operación', required: false, aliases: ['n operacion', 'numero de operacion', 'operacion', 'n transferencia', 'comprobante', 'referencia', 'n comprobante', 'folio'], hint: 'Opcional: N° de operación o de comprobante del banco.' },
  { key: 'note', label: 'Nota', required: false, aliases: ['nota', 'notas', 'observaciones', 'observacion', 'comentarios', 'detalle', 'glosa'], hint: 'Opcional.' },
];

type Method = 'TRANSFERENCIA' | 'EFECTIVO' | 'TARJETA_DEBITO' | 'TARJETA_CREDITO' | 'CHEQUE' | 'OTRO';

/** Medio de pago como se escribe en una planilla; vacío = transferencia; irreconocible = `null`. */
export function parsePaymentMethod(raw: string): Method | null {
  const s = normalizeKey(raw);
  if (!s) return 'TRANSFERENCIA';
  if (/^(transf|trf|deposito|dep|webpay|khipu|banco)/.test(s)) return 'TRANSFERENCIA';
  if (/^(efectivo|cash|caja|contado)/.test(s)) return 'EFECTIVO';
  if (/(debito|redcompra)/.test(s)) return 'TARJETA_DEBITO';
  if (/(credito|tarjeta)/.test(s)) return 'TARJETA_CREDITO';
  if (/^cheque/.test(s)) return 'CHEQUE';
  if (/^otro/.test(s)) return 'OTRO';
  return null;
}

export type RawPaymentRow = Partial<Record<PaymentImportKey, string>>;

export interface PeopleIndex {
  byRut: Map<string, string>;
  byEmail: Map<string, string>;
  /** nombre normalizado → ids (más de uno = ambiguo). */
  byName: Map<string, string[]>;
  names: Map<string, string>;
}

export interface OpenCharge {
  id: string;
  personId: string;
  dueIso: string;
  amount: number;
  paidAmount: number;
}

export interface PlannedApplication {
  chargeId: string;
  personId: string;
  /** Pago anterior de ese cobro (para detectar que cambió mientras se importaba). */
  paidBefore: number;
  amount: number;
  paidOnIso: string;
  method: Method;
  operationRef: string | null;
  note: string | null;
  row: number;
}

export type PaymentRowStatus = 'OK' | 'SKIP' | 'ERROR';

export interface PaymentRowResult {
  row: number;
  label: string;
  status: PaymentRowStatus;
  messages: string[];
  personId: string | null;
  personName: string | null;
  amount: number | null;
  paidOnIso: string | null;
  /** Cobros a los que se aplica, en orden. */
  applications: PlannedApplication[];
}

export interface PaymentImportPlan {
  rows: PaymentRowResult[];
  toImport: number;
  skipped: number;
  errors: number;
  total: number;
  chargesTouched: number;
}

const clip = (v: string | undefined, max: number) => {
  const t = (v ?? '').trim();
  return t ? t.slice(0, max) : null;
};

interface Parsed {
  row: number;
  label: string;
  personId: string;
  personName: string;
  amount: number;
  paidOnIso: string;
  method: Method;
  operationRef: string | null;
  note: string | null;
}

export function planPaymentImport(
  rawRows: RawPaymentRow[],
  people: PeopleIndex,
  openCharges: ReadonlyMap<string, readonly OpenCharge[]>,
  alreadyImportedRows: ReadonlySet<number> = new Set(),
  firstRow = 2,
  today = '9999-12-31',
  rowNumbers?: readonly number[]
): PaymentImportPlan {
  const results: PaymentRowResult[] = [];
  const parsed: Parsed[] = [];

  rawRows.forEach((raw, i) => {
    const row = rowNumbers?.[i] ?? firstRow + i;
    const label = (raw.name ?? raw.rut ?? raw.email ?? '').trim();
    const base = { row, label, personId: null, personName: null, amount: null, paidOnIso: null, applications: [] as PlannedApplication[] };
    const errors: string[] = [];
    const warnings: string[] = [];

    if (alreadyImportedRows.has(row)) {
      results.push({ ...base, status: 'SKIP', messages: ['Ya se importó desde este archivo: se omite'] });
      return;
    }

    // ¿Quién pagó?
    let personId: string | null = null;
    const rawRut = (raw.rut ?? '').trim();
    const rawEmail = (raw.email ?? '').trim().toLowerCase();
    const rawName = (raw.name ?? '').trim();
    if (rawRut) {
      if (!validateRut(rawRut)) errors.push(`RUT inválido: ${rawRut}`);
      else {
        personId = people.byRut.get(cleanRut(rawRut)) ?? null;
        if (!personId) errors.push(`No hay una persona anotada con el RUT ${rawRut}`);
      }
    } else if (rawEmail) {
      personId = people.byEmail.get(rawEmail) ?? null;
      if (!personId) errors.push(`No hay una persona anotada con el correo ${rawEmail}`);
    } else if (rawName) {
      const found = people.byName.get(normalizeKey(rawName)) ?? [];
      if (found.length === 1) personId = found[0]!;
      else if (found.length === 0) errors.push(`No hay una persona anotada con el nombre «${rawName}»`);
      else errors.push(`Hay ${found.length} personas con el nombre «${rawName}»: usa el RUT o el correo`);
    } else errors.push('Falta el RUT, el correo o el nombre de quien pagó');

    // ¿Cuánto y cuándo?
    const rawAmount = (raw.amount ?? '').trim();
    const amount = rawAmount ? parseClpAmount(rawAmount) : 'invalid';
    if (amount === 'invalid' || amount <= 0) errors.push(rawAmount ? `Monto inválido: ${rawAmount} (pesos enteros, ej. 35000)` : 'Falta el monto');
    const rawDate = (raw.paidOn ?? '').trim();
    const paidOn = rawDate ? parseSheetDate(rawDate) : 'invalid';
    if (paidOn === 'invalid') errors.push(rawDate ? `Fecha inválida: ${rawDate} (usa 05-01-2027)` : 'Falta la fecha de pago');
    else if (paidOn > today) errors.push(`La fecha de pago ${paidOn.split('-').reverse().join('-')} es futura`);
    const method = parsePaymentMethod(raw.method ?? '');
    if (!method) errors.push(`Medio de pago no reconocido: ${(raw.method ?? '').trim()}`);

    if (errors.length > 0 || !personId || amount === 'invalid' || paidOn === 'invalid' || !method) {
      results.push({ ...base, status: 'ERROR', messages: errors, personId });
      return;
    }
    const personName = people.names.get(personId) ?? label;
    results.push({ ...base, status: 'OK', messages: warnings, personId, personName, amount, paidOnIso: paidOn });
    parsed.push({ row, label, personId, personName, amount, paidOnIso: paidOn, method, operationRef: clip(raw.operationRef, 60), note: clip(raw.note, 120) });
  });

  // Se aplican por persona, del pago más antiguo al más nuevo, contra una copia de sus cobros.
  const byPerson = new Map<string, Parsed[]>();
  for (const p of parsed) byPerson.set(p.personId, [...(byPerson.get(p.personId) ?? []), p]);
  const resultByRow = new Map(results.map((r) => [r.row, r]));
  const touched = new Set<string>();

  for (const [personId, payments] of byPerson) {
    const charges = (openCharges.get(personId) ?? []).map((c) => ({ ...c })).sort((a, b) => a.dueIso.localeCompare(b.dueIso) || a.id.localeCompare(b.id));
    payments.sort((a, b) => a.paidOnIso.localeCompare(b.paidOnIso) || a.row - b.row);
    for (const p of payments) {
      const result = resultByRow.get(p.row)!;
      const open = charges.filter((c) => c.amount - c.paidAmount > 0);
      const owed = open.reduce((sum, c) => sum + (c.amount - c.paidAmount), 0);
      if (owed === 0) {
        result.status = 'ERROR';
        result.messages.push('No tiene cobros pendientes a los que aplicar este pago. Primero anótale su mensualidad (con fecha de inicio anterior) o su deuda anterior');
        continue;
      }
      if (p.amount > owed) {
        result.status = 'ERROR';
        result.messages.push(`El pago supera lo que debe (${owed.toLocaleString('es-CL')}): sobran ${(p.amount - owed).toLocaleString('es-CL')}`);
        continue;
      }
      let left = p.amount;
      for (const charge of open) {
        if (left === 0) break;
        const take = Math.min(left, charge.amount - charge.paidAmount);
        const before = charge.paidAmount;
        applyPayment(charge, take); // lanza si algo no cuadra: nunca deja un cobro pagado de más
        result.applications.push({ chargeId: charge.id, personId, paidBefore: before, amount: take, paidOnIso: p.paidOnIso, method: p.method, operationRef: p.operationRef, note: p.note, row: p.row });
        charge.paidAmount += take;
        touched.add(charge.id);
        left -= take;
      }
      if (result.applications.length > 1) result.messages.push(`Salda ${result.applications.length} cobros, del más antiguo al más nuevo`);
    }
  }

  const ok = results.filter((r) => r.status === 'OK');
  return {
    rows: results,
    toImport: ok.length,
    skipped: results.filter((r) => r.status === 'SKIP').length,
    errors: results.filter((r) => r.status === 'ERROR').length,
    total: ok.reduce((sum, r) => sum + (r.amount ?? 0), 0),
    chargesTouched: touched.size,
  };
}

/** Marca que deja cada pago importado en su nota, para reconocerlo si se vuelve a subir el mismo archivo. */
export const importMarker = (fileHash: string, sheetIndex: number, row: number) => `[import ${fileHash} h${sheetIndex + 1} f${row}]`;

/** Filas ya importadas desde ese archivo y hoja, leídas de las notas de los pagos. */
export function rowsFromMarkers(notes: readonly (string | null)[], fileHash: string, sheetIndex: number): Set<number> {
  const out = new Set<number>();
  const re = new RegExp(`\\[import ${fileHash} h${sheetIndex + 1} f(\\d+)\\]`);
  for (const note of notes) {
    const m = note?.match(re);
    if (m) out.add(Number(m[1]));
  }
  return out;
}
