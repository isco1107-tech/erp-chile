/**
 * Socios y Cobros — importar personas desde Excel (lógica pura, sin Prisma ni reloj propio).
 *
 * Cada fila es una persona, con su grupo, su mensualidad y su deuda anterior
 * opcionales. La planificación decide fila por fila qué se crea, qué se omite
 * porque la persona ya está anotada y qué tiene errores; el servicio solo
 * ejecuta el plan. Importar dos veces el mismo archivo no duplica a nadie: una
 * persona ya anotada (mismo RUT, mismo correo o, si no tiene ninguno de los
 * dos, mismo nombre) se omite.
 */

import { cleanRut, formatRut, validateRut } from '@/lib/chile/rut';
import { ISO_DAY } from './calc';

/** Máximo de `Int` en Postgres: un monto mayor pasaría la lectura y fallaría al guardar. */
const MAX_AMOUNT = 2_147_483_647;

export interface ImportColumn {
  key: 'name' | 'rut' | 'email' | 'phone' | 'group' | 'monthly' | 'firstDue' | 'concept' | 'previousDebt' | 'notes';
  label: string;
  required: boolean;
  /** Encabezados aceptados, normalizados (minúsculas, sin tildes). */
  aliases: string[];
  hint: string;
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'name', label: 'Nombre', required: true, aliases: ['nombre', 'nombre completo', 'nombre y apellido', 'persona', 'socio', 'socia', 'alumno', 'alumna'], hint: 'Obligatorio.' },
  { key: 'rut', label: 'RUT', required: false, aliases: ['rut', 'run', 'rut socio'], hint: 'Opcional. Con o sin puntos: 12.345.678-5.' },
  { key: 'email', label: 'Correo', required: false, aliases: ['correo', 'email', 'e mail', 'mail', 'correo electronico'], hint: 'Opcional. Sin correo no recibe recordatorios.' },
  { key: 'phone', label: 'Teléfono', required: false, aliases: ['telefono', 'celular', 'fono', 'movil', 'whatsapp'], hint: 'Opcional.' },
  { key: 'group', label: 'Grupo', required: false, aliases: ['grupo', 'curso', 'categoria', 'sede'], hint: 'Opcional. Si el grupo no existe, se crea.' },
  { key: 'monthly', label: 'Mensualidad', required: false, aliases: ['mensualidad', 'monto mensualidad', 'monto mensual', 'cuota mensual', 'valor mensualidad'], hint: 'Opcional. Monto en pesos; crea una mensualidad sin fin.' },
  { key: 'firstDue', label: 'Primer vencimiento', required: false, aliases: ['primer vencimiento', 'fecha primer vencimiento', 'vencimiento', 'fecha vencimiento', 'vence'], hint: 'Obligatorio si hay mensualidad. Día del mes en que vence cada mensualidad: 05-01-2027.' },
  { key: 'concept', label: 'Concepto', required: false, aliases: ['concepto', 'concepto mensualidad', 'detalle'], hint: 'Opcional. Por defecto «Mensualidad».' },
  { key: 'previousDebt', label: 'Deuda anterior', required: false, aliases: ['deuda anterior', 'saldo anterior', 'saldo pendiente', 'deuda', 'debe'], hint: 'Opcional. Lo que ya debía antes de usar el sistema: queda como un cobro «Saldo anterior» que vence el día de la importación.' },
  { key: 'notes', label: 'Notas', required: false, aliases: ['notas', 'nota', 'observaciones', 'comentarios'], hint: 'Opcional.' },
];

export const DEFAULT_CONCEPT = 'Mensualidad';
export const PREVIOUS_DEBT_CONCEPT = 'Saldo anterior';

export type RawImportRow = Partial<Record<ImportColumn['key'], string>>;

export interface ParsedPerson {
  name: string;
  rut: { rut: string; rutClean: string } | null;
  email: string | null;
  phone: string | null;
  groupName: string | null;
  notes: string | null;
  subscription: { concept: string; amount: number; firstDueIso: string } | null;
  previousDebt: number | null;
}

export type ImportRowStatus = 'OK' | 'SKIP' | 'ERROR';

export interface ImportRowResult {
  /** Número de fila en la planilla (la 1 es el encabezado). */
  row: number;
  name: string;
  status: ImportRowStatus;
  /** Errores (ERROR), motivo de omisión (SKIP) o avisos (OK). */
  messages: string[];
  person: ParsedPerson | null;
}

export interface ExistingPeople {
  rutCleans: Set<string>;
  emails: Set<string>;
  /** Nombres normalizados de personas SIN RUT ni correo (solo con ellas se compara por nombre). */
  bareNames: Set<string>;
  /** Grupos de la empresa: nombre normalizado → nombre tal como está guardado. */
  groups: Map<string, string>;
}

export interface ImportPlan {
  rows: ImportRowResult[];
  toCreate: number;
  skipped: number;
  errors: number;
  /** Grupos que no existen y se crearán (con la grafía de su primera aparición). */
  newGroups: string[];
  subscriptions: number;
  debts: number;
  debtTotal: number;
}

/** Minúsculas, sin tildes ni espacios repetidos: para comparar nombres y grupos. */
export function normalizeKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Monto en pesos enteros tal como aparece en una planilla chilena:
 * 35000, 35.000, $35.000, 35,000. Un decimal (35000,5) no es CLP válido.
 */
export function parseClpAmount(raw: string): number | 'invalid' {
  const s = raw.replace(/\$|clp|\s/gi, '');
  let digits: string | null = null;
  if (/^\d+$/.test(s)) digits = s;
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) digits = s.replace(/\./g, '');
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) digits = s.replace(/,/g, '');
  else if (/^\d+\.0+$/.test(s)) digits = s.replace(/\.0+$/, '');
  if (digits === null) return 'invalid';
  const n = Number(digits);
  return Number.isSafeInteger(n) && n <= MAX_AMOUNT ? n : 'invalid';
}

function isRealDay(y: number, m: number, d: number): boolean {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Fecha de una planilla a día calendario "YYYY-MM-DD". Acepta la fecha real de
 * Excel (llega como YYYY-MM-DD), DD-MM-YYYY, DD/MM/YYYY, D/M/YYYY y el número
 * de serie de Excel de una celda con formato de número.
 */
export function parseSheetDate(raw: string): string | 'invalid' {
  const s = raw.trim();
  let y: number;
  let m: number;
  let d: number;
  let match: RegExpMatchArray | null;
  if ((match = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if (/^\d{5}$/.test(s) && Number(s) >= 30000 && Number(s) <= 80000) {
    // Serie de Excel: días desde el 30-12-1899.
    const date = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000);
    return date.toISOString().slice(0, 10);
  } else {
    return 'invalid';
  }
  if (y < 2000 || y > 2100 || !isRealDay(y, m, d)) return 'invalid';
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return ISO_DAY.test(iso) ? iso : 'invalid';
}

const clip = (value: string | undefined, max: number) => {
  const v = (value ?? '').trim();
  return v ? v.slice(0, max) : null;
};

function parseRow(raw: RawImportRow, errors: string[], warnings: string[]): ParsedPerson | null {
  const name = (raw.name ?? '').trim();
  if (name.length < 2) errors.push('Falta el nombre');
  else if (name.length > 120) errors.push('El nombre tiene más de 120 caracteres');

  let rut: ParsedPerson['rut'] = null;
  const rawRut = (raw.rut ?? '').trim();
  if (rawRut) {
    if (validateRut(rawRut)) rut = { rut: formatRut(rawRut), rutClean: cleanRut(rawRut) };
    else errors.push(`RUT inválido: ${rawRut}`);
  }

  let email: string | null = null;
  const rawEmail = (raw.email ?? '').trim().toLowerCase();
  if (rawEmail) {
    if (rawEmail.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) email = rawEmail;
    else errors.push(`Correo inválido: ${rawEmail}`);
  }

  const groupName = clip(raw.group, 60);
  const concept = clip(raw.concept, 120) ?? DEFAULT_CONCEPT;

  let subscription: ParsedPerson['subscription'] = null;
  const rawMonthly = (raw.monthly ?? '').trim();
  const rawFirst = (raw.firstDue ?? '').trim();
  if (rawMonthly) {
    const amount = parseClpAmount(rawMonthly);
    if (amount === 'invalid' || amount <= 0) errors.push(`Mensualidad inválida: ${rawMonthly} (monto en pesos enteros, ej. 35000)`);
    if (!rawFirst) errors.push('Falta el primer vencimiento de la mensualidad');
    const first = rawFirst ? parseSheetDate(rawFirst) : 'invalid';
    if (rawFirst && first === 'invalid') errors.push(`Primer vencimiento inválido: ${rawFirst} (usa 05-01-2027)`);
    if (amount !== 'invalid' && amount > 0 && first !== 'invalid') subscription = { concept, amount, firstDueIso: first };
  } else if (rawFirst) {
    warnings.push('Tiene primer vencimiento pero no mensualidad: no se crea mensualidad');
  }

  let previousDebt: number | null = null;
  const rawDebt = (raw.previousDebt ?? '').trim();
  if (rawDebt) {
    const amount = parseClpAmount(rawDebt);
    if (amount === 'invalid') errors.push(`Deuda anterior inválida: ${rawDebt}`);
    else if (amount > 0) previousDebt = amount;
  }

  if (!rut && !email) warnings.push('Sin RUT ni correo: se reconoce solo por el nombre');

  if (errors.length > 0) return null;
  return { name, rut, email, phone: clip(raw.phone, 40), groupName, notes: clip(raw.notes, 500), subscription, previousDebt };
}

/**
 * Plan de importación. `firstRow` es el número de planilla de la primera fila
 * de datos (2 si la 1 es el encabezado); `rowNumbers` da el número real de cada
 * fila cuando se saltaron filas vacías.
 */
export function planImport(rawRows: RawImportRow[], existing: ExistingPeople, firstRow = 2, rowNumbers?: readonly number[]): ImportPlan {
  const seenRut = new Map<string, number>();
  const seenEmail = new Map<string, number>();
  const seenBareName = new Map<string, number>();
  const newGroups = new Map<string, string>();
  const rows: ImportRowResult[] = rawRows.map((raw, i) => {
    const row = rowNumbers?.[i] ?? firstRow + i;
    const errors: string[] = [];
    const warnings: string[] = [];
    const person = parseRow(raw, errors, warnings);
    const name = (raw.name ?? '').trim();
    if (!person) return { row, name, status: 'ERROR', messages: errors, person: null };

    // Repetida dentro del mismo archivo: error en la segunda aparición.
    const dupe =
      (person.rut && seenRut.get(person.rut.rutClean)) ||
      (person.email && seenEmail.get(person.email)) ||
      (!person.rut && !person.email && seenBareName.get(normalizeKey(person.name)));
    if (dupe) return { row, name, status: 'ERROR', messages: [`Repetida: es la misma persona de la fila ${dupe}`], person: null };
    if (person.rut) seenRut.set(person.rut.rutClean, row);
    if (person.email) seenEmail.set(person.email, row);
    if (!person.rut && !person.email) seenBareName.set(normalizeKey(person.name), row);

    // Ya anotada en la empresa: se omite (importar dos veces no duplica).
    if (person.rut && existing.rutCleans.has(person.rut.rutClean)) return { row, name, status: 'SKIP', messages: ['Ya está anotada (mismo RUT): se omite'], person: null };
    if (person.email && existing.emails.has(person.email)) return { row, name, status: 'SKIP', messages: ['Ya está anotada (mismo correo): se omite'], person: null };
    if (!person.rut && !person.email && existing.bareNames.has(normalizeKey(person.name)))
      return { row, name, status: 'SKIP', messages: ['Ya hay una persona con ese nombre sin RUT ni correo: se omite'], person: null };

    if (person.groupName) {
      const key = normalizeKey(person.groupName);
      const stored = existing.groups.get(key);
      if (stored) person.groupName = stored;
      else if (!newGroups.has(key)) newGroups.set(key, person.groupName);
      else person.groupName = newGroups.get(key)!;
    }
    return { row, name, status: 'OK', messages: warnings, person };
  });

  const ok = rows.filter((r) => r.status === 'OK');
  return {
    rows,
    toCreate: ok.length,
    skipped: rows.filter((r) => r.status === 'SKIP').length,
    errors: rows.filter((r) => r.status === 'ERROR').length,
    newGroups: [...newGroups.values()],
    subscriptions: ok.filter((r) => r.person?.subscription).length,
    debts: ok.filter((r) => r.person?.previousDebt).length,
    debtTotal: ok.reduce((sum, r) => sum + (r.person?.previousDebt ?? 0), 0),
  };
}
