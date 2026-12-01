/**
 * Contabilidad — importar asientos desde Excel (lógica pura, sin Prisma).
 *
 * Una fila es una línea de asiento (cuenta, debe, haber). Las líneas con el mismo
 * «N° de comprobante» forman un asiento; sin esa columna, las del mismo día. Un
 * asiento que no cuadra, con una cuenta que no existe o que no admite
 * movimientos, se rechaza ENTERO: nunca entra la mitad. Volver a subir el mismo
 * archivo no duplica nada (cada asiento guarda su marca de origen).
 */

import { parseClpAmount, parseSheetDate } from '@/lib/member-billing/import';
import type { FieldSpec } from '@/lib/import/mapping';

export type JournalImportKey = 'date' | 'voucher' | 'account' | 'description' | 'debit' | 'credit';

export const JOURNAL_IMPORT_COLUMNS: FieldSpec<JournalImportKey>[] = [
  { key: 'date', label: 'Fecha', required: true, aliases: ['fecha', 'fecha asiento', 'fecha contable', 'fecha comprobante'], hint: 'Día del asiento: 31-12-2026.' },
  { key: 'voucher', label: 'N° de comprobante', required: false, aliases: ['n comprobante', 'numero de comprobante', 'comprobante', 'n asiento', 'asiento', 'numero de asiento', 'folio', 'correlativo', 'voucher'], hint: 'Opcional. Las líneas con el mismo número forman un asiento; sin esta columna, las del mismo día.' },
  { key: 'account', label: 'Cuenta', required: true, aliases: ['cuenta', 'codigo cuenta', 'codigo de cuenta', 'cod cuenta', 'nombre cuenta', 'cuenta contable', 'codigo', 'plan de cuentas'], hint: 'Código de tu plan de cuentas (1101) o su nombre exacto (Caja).' },
  { key: 'description', label: 'Glosa', required: false, aliases: ['glosa', 'descripcion', 'detalle', 'concepto', 'observacion', 'comentario'], hint: 'Opcional. El texto del asiento.' },
  { key: 'debit', label: 'Debe', required: true, aliases: ['debe', 'debito', 'cargo', 'cargos', 'debitos'], hint: 'Monto al debe, en pesos enteros. Vacío o 0 si va al haber.' },
  { key: 'credit', label: 'Haber', required: true, aliases: ['haber', 'credito', 'abono', 'abonos', 'creditos'], hint: 'Monto al haber, en pesos enteros. Vacío o 0 si va al debe.' },
];

export type RawJournalRow = Partial<Record<JournalImportKey, string>>;

export interface AccountRef {
  id: string;
  code: string;
  name: string;
  isPostable: boolean;
  isActive: boolean;
}

export interface AccountIndex {
  byCode: Map<string, AccountRef>;
  byName: Map<string, AccountRef[]>;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
/** «1.1.01-01» y «110101» son el mismo código. */
const codeKey = (s: string) => s.replace(/[\s.\-_]/g, '').toLowerCase();

export function buildAccountIndex(accounts: readonly AccountRef[]): AccountIndex {
  const byCode = new Map<string, AccountRef>();
  const byName = new Map<string, AccountRef[]>();
  for (const a of accounts) {
    byCode.set(codeKey(a.code), a);
    const key = norm(a.name);
    byName.set(key, [...(byName.get(key) ?? []), a]);
  }
  return { byCode, byName };
}

/** Cuenta por código, por nombre exacto, o por «1101 Caja» / «1101 - Caja». */
export function resolveAccount(raw: string, index: AccountIndex): AccountRef | { error: string } {
  const text = raw.trim();
  if (!text) return { error: 'Falta la cuenta' };
  const byCode = index.byCode.get(codeKey(text));
  if (byCode) return byCode;
  const byName = index.byName.get(norm(text)) ?? [];
  if (byName.length === 1) return byName[0]!;
  if (byName.length > 1) return { error: `Hay ${byName.length} cuentas llamadas «${text}»: usa su código` };
  const lead = text.match(/^([0-9][0-9.\-_]*)\s*[-–:]?\s+\S/);
  if (lead) {
    const hit = index.byCode.get(codeKey(lead[1]!));
    if (hit) return hit;
  }
  return { error: `La cuenta «${text}» no existe en tu plan de cuentas` };
}

export interface PlannedLine {
  row: number;
  accountId: string;
  accountLabel: string;
  debit: number;
  credit: number;
  description: string | null;
}

export interface PlannedEntry {
  /** Clave estable dentro del archivo (comprobante o día). */
  key: string;
  dateIso: string;
  description: string;
  lines: PlannedLine[];
  totalDebit: number;
  totalCredit: number;
}

export type JournalRowStatus = 'OK' | 'SKIP' | 'ERROR';

export interface JournalRowResult {
  row: number;
  entryKey: string | null;
  status: JournalRowStatus;
  messages: string[];
}

export interface JournalImportPlan {
  rows: JournalRowResult[];
  entries: PlannedEntry[];
  skippedEntries: number;
  errorRows: number;
  totalDebit: number;
}

const MAX_DESCRIPTION = 200;

export function planJournalImport(
  rawRows: RawJournalRow[],
  accounts: AccountIndex,
  options: { rowNumbers?: readonly number[]; firstRow?: number; alreadyImported?: ReadonlySet<string>; defaultDescription?: string } = {}
): JournalImportPlan {
  const hasVoucher = rawRows.some((r) => (r.voucher ?? '').trim() !== '');
  const results: JournalRowResult[] = [];
  const groups = new Map<string, { dateIso: string; lines: PlannedLine[]; rows: number[]; firstDescription: string | null }>();
  const rowErrors = new Map<number, string[]>();

  rawRows.forEach((raw, i) => {
    const row = options.rowNumbers?.[i] ?? (options.firstRow ?? 2) + i;
    const errors: string[] = [];

    const rawDate = (raw.date ?? '').trim();
    const date = rawDate ? parseSheetDate(rawDate) : 'invalid';
    if (date === 'invalid') errors.push(rawDate ? `Fecha inválida: ${rawDate} (usa 31-12-2026)` : 'Falta la fecha');

    const account = resolveAccount(raw.account ?? '', accounts);
    if ('error' in account) errors.push(account.error);
    else if (!account.isPostable) errors.push(`La cuenta ${account.code} — ${account.name} es agrupadora: usa una cuenta de detalle`);
    else if (!account.isActive) errors.push(`La cuenta ${account.code} — ${account.name} está inactiva`);

    const rawDebit = (raw.debit ?? '').trim();
    const rawCredit = (raw.credit ?? '').trim();
    const debit = rawDebit === '' ? 0 : parseClpAmount(rawDebit);
    const credit = rawCredit === '' ? 0 : parseClpAmount(rawCredit);
    if (debit === 'invalid') errors.push(`Debe inválido: ${rawDebit} (pesos enteros, sin decimales)`);
    if (credit === 'invalid') errors.push(`Haber inválido: ${rawCredit} (pesos enteros, sin decimales)`);
    if (debit !== 'invalid' && credit !== 'invalid') {
      if (debit > 0 && credit > 0) errors.push('Una línea va al debe o al haber, no a los dos');
      else if (debit === 0 && credit === 0) errors.push('La línea no tiene monto en debe ni en haber');
    }

    const voucher = (raw.voucher ?? '').trim();
    const key = hasVoucher ? voucher || 'Sin N°' : date === 'invalid' ? 'Sin fecha' : date;
    if (errors.length > 0 || date === 'invalid' || 'error' in account || debit === 'invalid' || credit === 'invalid') {
      results.push({ row, entryKey: key, status: 'ERROR', messages: errors });
      rowErrors.set(row, errors);
      return;
    }
    const group = groups.get(key) ?? { dateIso: date, lines: [], rows: [], firstDescription: null };
    if (group.dateIso !== date) {
      const message = `Las líneas del comprobante «${key}» tienen fechas distintas (${group.dateIso.split('-').reverse().join('-')} y ${date.split('-').reverse().join('-')})`;
      results.push({ row, entryKey: key, status: 'ERROR', messages: [message] });
      rowErrors.set(row, [message]);
      return;
    }
    const description = (raw.description ?? '').trim().slice(0, MAX_DESCRIPTION) || null;
    group.lines.push({ row, accountId: account.id, accountLabel: `${account.code} ${account.name}`, debit, credit, description });
    group.rows.push(row);
    group.firstDescription ??= description;
    groups.set(key, group);
    results.push({ row, entryKey: key, status: 'OK', messages: [] });
  });

  // Un asiento entra completo o no entra: si una de sus líneas tiene error o no cuadra, caen todas.
  const entries: PlannedEntry[] = [];
  const byRow = new Map(results.map((r) => [r.row, r]));
  let skippedEntries = 0;
  for (const [key, group] of groups) {
    const totalDebit = group.lines.reduce((s, l) => s + l.debit, 0);
    const totalCredit = group.lines.reduce((s, l) => s + l.credit, 0);
    const hasBadRow = results.some((r) => r.entryKey === key && r.status === 'ERROR');
    let problem: string | null = null;
    if (hasBadRow) problem = `El comprobante «${key}» tiene líneas con error: no se importa ninguna de sus líneas`;
    else if (totalDebit !== totalCredit) problem = `El comprobante «${key}» no cuadra: debe ${totalDebit.toLocaleString('es-CL')} y haber ${totalCredit.toLocaleString('es-CL')}`;
    if (problem) {
      for (const row of group.rows) {
        const r = byRow.get(row)!;
        r.status = 'ERROR';
        r.messages.push(problem);
      }
      continue;
    }
    if (options.alreadyImported?.has(key)) {
      skippedEntries++;
      for (const row of group.rows) {
        const r = byRow.get(row)!;
        r.status = 'SKIP';
        r.messages.push('Este comprobante ya se importó desde este archivo: se omite');
      }
      continue;
    }
    entries.push({
      key,
      dateIso: group.dateIso,
      description: group.firstDescription ?? options.defaultDescription ?? 'Asiento importado',
      lines: group.lines,
      totalDebit,
      totalCredit,
    });
  }
  return {
    rows: results,
    entries,
    skippedEntries,
    errorRows: results.filter((r) => r.status === 'ERROR').length,
    totalDebit: entries.reduce((s, e) => s + e.totalDebit, 0),
  };
}
