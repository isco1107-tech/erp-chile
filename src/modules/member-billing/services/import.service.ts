import 'server-only';

import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { BATCH_TX_OPTIONS } from '@/lib/prisma-tx';
import { isUniqueConstraintError } from '@/lib/prisma-errors';
import { dueDateToIso, isoToDueDate, todayIso } from '@/lib/member-billing/calc';
import {
  IMPORT_COLUMNS,
  PREVIOUS_DEBT_CONCEPT,
  normalizeKey,
  planImport,
  type ExistingPeople,
  type ImportColumn,
  type ImportPlan,
  type RawImportRow,
} from '@/lib/member-billing/import';
import {
  PAYMENT_IMPORT_COLUMNS,
  importMarker,
  planPaymentImport,
  rowsFromMarkers,
  type OpenCharge,
  type PaymentImportKey,
  type PaymentImportPlan,
  type PeopleIndex,
  type RawPaymentRow,
} from '@/lib/member-billing/import-payments';
import {
  applyMapping,
  missingRequired,
  sampleRows,
  sanitizeMapping,
  suggestMapping,
  type ColumnMapping,
  type FieldSpec,
} from '@/lib/import/mapping';
import { loadSheet, type LoadedSheet } from '@/modules/import/services/sheet-load.service';
import { BRAND, styleHeader } from '@/modules/exports/services/excel';
import { BillingError, generateSubscriptionCharges } from './member-billing.service';

export type ImportKind = 'people' | 'payments';

type PeopleKey = ImportColumn['key'];
const PEOPLE_FIELDS = IMPORT_COLUMNS as FieldSpec<PeopleKey>[];
const PAYMENT_FIELDS = PAYMENT_IMPORT_COLUMNS;

/** Qué pasó con el archivo y cómo se propone leerlo, para que la persona lo confirme o corrija. */
export interface ImportAnalysis {
  fileName: string;
  fileHash: string;
  sheets: Array<{ name: string; rows: number }>;
  sheetIndex: number;
  /** Fila de la hoja (0 = primera) con los encabezados. */
  headerRow: number;
  headers: string[];
  sample: string[][];
  truncated: boolean;
  suggestedKind: ImportKind;
  fields: { people: FieldSpec<PeopleKey>[]; payments: FieldSpec<PaymentImportKey>[] };
  suggestions: { people: ColumnMapping<PeopleKey>; payments: ColumnMapping<PaymentImportKey> };
}

export interface ImportOptions {
  kind: ImportKind;
  sheet?: number;
  headerRow?: number;
  /** `campo → índice de columna`, lo que la persona confirmó en pantalla. Sin él se usa la sugerencia. */
  mapping?: unknown;
}

type Loaded = LoadedSheet;

async function load(file: { name: string; buffer: Buffer }, kind: ImportKind, sheetIndex?: number, headerRowOpt?: number): Promise<Loaded> {
  try {
    return await loadSheet(file, (kind === 'payments' ? PAYMENT_FIELDS : PEOPLE_FIELDS) as FieldSpec[], sheetIndex, headerRowOpt);
  } catch (error) {
    throw new BillingError(error instanceof Error && /formato|hoja|vacío/i.test(error.message) ? error.message : 'No se pudo leer el archivo. Usa la plantilla en .xlsx o un .csv');
  }
}

/** Lee el archivo y propone hoja, fila de encabezados y columnas. No guarda nada. */
export async function analyzeImport(file: { name: string; buffer: Buffer }, opts: { sheet?: number; headerRow?: number; kind?: ImportKind } = {}): Promise<ImportAnalysis> {
  // Para decidir el tipo se prueban los dos y gana el que reconoce fecha y monto de pago.
  const probe = await load(file, opts.kind ?? 'people', opts.sheet, opts.headerRow);
  const payments = suggestMapping(probe.headers, PAYMENT_FIELDS);
  const people = suggestMapping(probe.headers, PEOPLE_FIELDS);
  const suggestedKind: ImportKind = payments.paidOn != null && payments.amount != null && people.monthly == null && people.previousDebt == null ? 'payments' : 'people';
  const kind = opts.kind ?? suggestedKind;
  // Si el tipo elegido cambia la fila de encabezados detectada, se vuelve a leer con ella.
  const loaded = kind === (opts.kind ?? 'people') ? probe : await load(file, kind, opts.sheet, opts.headerRow);
  return {
    fileName: file.name,
    fileHash: loaded.fileHash,
    sheets: loaded.sheets.map((s) => ({ name: s.name, rows: s.rows.length })),
    sheetIndex: loaded.sheetIndex,
    headerRow: loaded.headerRow,
    headers: loaded.headers,
    sample: sampleRows(loaded.sheet.rows, loaded.headerRow),
    truncated: loaded.truncated,
    suggestedKind,
    fields: { people: PEOPLE_FIELDS, payments: PAYMENT_FIELDS },
    suggestions: { people: suggestMapping(loaded.headers, PEOPLE_FIELDS), payments: suggestMapping(loaded.headers, PAYMENT_FIELDS) },
  };
}

// ─── Personas ────────────────────────────────────────────────────────────────

export interface ImportPreview extends ImportPlan {
  kind: 'people';
  fileName: string;
  missingColumns: string[];
  truncated: boolean;
}

export interface ImportResult {
  kind: 'people';
  created: number;
  skipped: number;
  errors: number;
  groupsCreated: number;
  subscriptions: number;
  debts: number;
  chargesGenerated: number;
}

async function existingPeople(companyId: string): Promise<ExistingPeople> {
  const [people, groups] = await Promise.all([
    prisma.billingPerson.findMany({ where: { companyId }, select: { name: true, rutClean: true, email: true } }),
    prisma.billingGroup.findMany({ where: { companyId }, select: { name: true } }),
  ]);
  const existing: ExistingPeople = { rutCleans: new Set(), emails: new Set(), bareNames: new Set(), groups: new Map() };
  for (const p of people) {
    if (p.rutClean) existing.rutCleans.add(p.rutClean);
    if (p.email) existing.emails.add(p.email.toLowerCase());
    if (!p.rutClean && !p.email) existing.bareNames.add(normalizeKey(p.name));
  }
  for (const g of groups) existing.groups.set(normalizeKey(g.name), g.name);
  return existing;
}

/** Lee el archivo con las columnas confirmadas y arma el plan de personas, sin escribir nada. */
export async function previewPeopleImport(companyId: string, file: { name: string; buffer: Buffer }, opts: Omit<ImportOptions, 'kind'> = {}): Promise<ImportPreview> {
  const loaded = await load(file, 'people', opts.sheet, opts.headerRow);
  const mapping = opts.mapping ? sanitizeMapping(opts.mapping, PEOPLE_FIELDS, loaded.headers.length) : suggestMapping(loaded.headers, PEOPLE_FIELDS);
  const rawRows = applyMapping(loaded.dataRows, mapping, PEOPLE_FIELDS) as RawImportRow[];
  const plan = planImport(rawRows, await existingPeople(companyId), 2, loaded.rowNumbers);
  return { ...plan, kind: 'people', fileName: file.name, missingColumns: missingRequired(mapping, PEOPLE_FIELDS), truncated: loaded.truncated };
}

/**
 * Importa las filas válidas (las con error y las ya anotadas se saltan). Vuelve
 * a leer y validar el archivo con las mismas columnas: nunca confía en lo que el
 * navegador mostró. Todo entra en UNA transacción: o se crean todas las filas
 * válidas o ninguna.
 */
export async function commitPeopleImport(companyId: string, file: { name: string; buffer: Buffer }, opts: Omit<ImportOptions, 'kind'> = {}, now: Date = new Date()): Promise<ImportResult> {
  const preview = await previewPeopleImport(companyId, file, opts);
  if (preview.missingColumns.length > 0) throw new BillingError(`Faltan columnas obligatorias: ${preview.missingColumns.join(', ')}`);
  if (preview.truncated) throw new BillingError('El archivo tiene más de 2.000 filas. Divídelo en partes más pequeñas');
  const rows = preview.rows.filter((r) => r.status === 'OK' && r.person);
  if (rows.length === 0) throw new BillingError('No hay filas nuevas para importar');

  const today = todayIso(now);
  try {
    await prisma.$transaction(async (tx) => {
      if (preview.newGroups.length > 0) {
        await tx.billingGroup.createMany({ data: preview.newGroups.map((name) => ({ id: randomUUID(), companyId, name })), skipDuplicates: true });
      }
      const groups = await tx.billingGroup.findMany({ where: { companyId }, select: { id: true, name: true } });
      const groupId = new Map(groups.map((g) => [normalizeKey(g.name), g.id]));

      const people: Array<{ id: string; person: NonNullable<(typeof rows)[number]['person']> }> = rows.map((r) => ({ id: randomUUID(), person: r.person! }));
      await tx.billingPerson.createMany({
        data: people.map(({ id, person }) => ({
          id,
          companyId,
          name: person.name,
          rut: person.rut?.rut ?? null,
          rutClean: person.rut?.rutClean ?? null,
          email: person.email,
          phone: person.phone,
          notes: person.notes,
          groupId: person.groupName ? (groupId.get(normalizeKey(person.groupName)) ?? null) : null,
        })),
      });
      const subs = people.filter((p) => p.person.subscription);
      if (subs.length > 0) {
        await tx.billingSubscription.createMany({
          data: subs.map(({ id, person }) => ({
            id: randomUUID(),
            companyId,
            personId: id,
            concept: person.subscription!.concept,
            amount: person.subscription!.amount,
            dayOfMonth: Number(person.subscription!.firstDueIso.slice(8, 10)),
            startsOn: isoToDueDate(person.subscription!.firstDueIso),
          })),
        });
      }
      const debts = people.filter((p) => p.person.previousDebt);
      if (debts.length > 0) {
        await tx.billingCharge.createMany({
          data: debts.map(({ id, person }) => ({ id: randomUUID(), companyId, personId: id, concept: PREVIOUS_DEBT_CONCEPT, amount: person.previousDebt!, dueDate: isoToDueDate(today) })),
        });
      }
    }, BATCH_TX_OPTIONS);
  } catch (error) {
    // Otra persona anotó a alguien del archivo mientras se importaba.
    if (isUniqueConstraintError(error)) throw new BillingError('Alguien anotó a una de estas personas mientras importabas. Vuelve a revisar el archivo e impórtalo de nuevo');
    throw error;
  }

  // Fuera de la transacción e idempotente (`@@unique([subscriptionId, dueDate])`): el cron diario lo repetiría igual.
  const chargesGenerated = await generateSubscriptionCharges(companyId, now);
  return {
    kind: 'people',
    created: rows.length,
    skipped: preview.skipped,
    errors: preview.errors,
    groupsCreated: preview.newGroups.length,
    subscriptions: preview.subscriptions,
    debts: preview.debts,
    chargesGenerated,
  };
}

// ─── Historial de pagos ──────────────────────────────────────────────────────

export interface PaymentImportPreview extends PaymentImportPlan {
  kind: 'payments';
  fileName: string;
  missingColumns: string[];
  truncated: boolean;
}

export interface PaymentImportResult {
  kind: 'payments';
  imported: number;
  skipped: number;
  errors: number;
  total: number;
  chargesTouched: number;
}

async function paymentContext(companyId: string, fileHash: string, sheetIndex: number): Promise<{ people: PeopleIndex; charges: Map<string, OpenCharge[]>; imported: Set<number> }> {
  const [people, charges, markers] = await Promise.all([
    prisma.billingPerson.findMany({ where: { companyId }, select: { id: true, name: true, rutClean: true, email: true } }),
    prisma.billingCharge.findMany({ where: { companyId, cancelledAt: null, paymentStatus: { not: 'PAID' } }, select: { id: true, personId: true, amount: true, paidAmount: true, dueDate: true } }),
    prisma.billingPayment.findMany({ where: { companyId, note: { contains: `[import ${fileHash} h${sheetIndex + 1} ` } }, select: { note: true } }),
  ]);
  const index: PeopleIndex = { byRut: new Map(), byEmail: new Map(), byName: new Map(), names: new Map() };
  for (const p of people) {
    index.names.set(p.id, p.name);
    if (p.rutClean) index.byRut.set(p.rutClean, p.id);
    if (p.email) index.byEmail.set(p.email.toLowerCase(), p.id);
    const key = normalizeKey(p.name);
    index.byName.set(key, [...(index.byName.get(key) ?? []), p.id]);
  }
  const byPerson = new Map<string, OpenCharge[]>();
  for (const c of charges) byPerson.set(c.personId, [...(byPerson.get(c.personId) ?? []), { id: c.id, personId: c.personId, dueIso: dueDateToIso(c.dueDate), amount: c.amount, paidAmount: c.paidAmount }]);
  return { people: index, charges: byPerson, imported: rowsFromMarkers(markers.map((m) => m.note), fileHash, sheetIndex) };
}

export async function previewPaymentsImport(companyId: string, file: { name: string; buffer: Buffer }, opts: Omit<ImportOptions, 'kind'> = {}, now: Date = new Date()): Promise<PaymentImportPreview> {
  const loaded = await load(file, 'payments', opts.sheet, opts.headerRow);
  const mapping = opts.mapping ? sanitizeMapping(opts.mapping, PAYMENT_FIELDS, loaded.headers.length) : suggestMapping(loaded.headers, PAYMENT_FIELDS);
  const missing = missingRequired(mapping, PAYMENT_FIELDS);
  if (mapping.rut == null && mapping.email == null && mapping.name == null) missing.push('RUT, Correo o Nombre (al menos una)');
  const rawRows = applyMapping(loaded.dataRows, mapping, PAYMENT_FIELDS) as RawPaymentRow[];
  const ctx = await paymentContext(companyId, loaded.fileHash, loaded.sheetIndex);
  const plan = planPaymentImport(rawRows, ctx.people, ctx.charges, ctx.imported, 2, todayIso(now), loaded.rowNumbers);
  return { ...plan, kind: 'payments', fileName: file.name, missingColumns: missing, truncated: loaded.truncated };
}

/**
 * Registra los pagos del plan. Bloquea los cobros afectados y comprueba que no
 * hayan cambiado desde la lectura (si alguien pagó mientras tanto, no se pisa:
 * se pide revisar de nuevo). Los pagos importados no consumen N° de comprobante:
 * se numeran la primera vez que alguien pide su comprobante.
 */
export async function commitPaymentsImport(companyId: string, userId: string, file: { name: string; buffer: Buffer }, opts: Omit<ImportOptions, 'kind'> = {}, now: Date = new Date()): Promise<PaymentImportResult> {
  const preview = await previewPaymentsImport(companyId, file, opts, now);
  if (preview.missingColumns.length > 0) throw new BillingError(`Faltan columnas obligatorias: ${preview.missingColumns.join(', ')}`);
  if (preview.truncated) throw new BillingError('El archivo tiene más de 2.000 filas. Divídelo en partes más pequeñas');
  const loaded = await load(file, 'payments', opts.sheet, opts.headerRow);
  const ok = preview.rows.filter((r) => r.status === 'OK');
  if (ok.length === 0) throw new BillingError('No hay pagos nuevos para importar');

  const applications = ok.flatMap((r) => r.applications);
  const byCharge = new Map<string, typeof applications>();
  for (const a of applications) byCharge.set(a.chargeId, [...(byCharge.get(a.chargeId) ?? []), a]);
  const chargeIds = [...byCharge.keys()].sort();

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "BillingCharge" WHERE id = ANY(${chargeIds}) AND "companyId" = ${companyId} ORDER BY id FOR UPDATE`;
    const current = await tx.billingCharge.findMany({ where: { companyId, id: { in: chargeIds } }, select: { id: true, amount: true, paidAmount: true, cancelledAt: true, paymentStatus: true } });
    if (current.length !== chargeIds.length) throw new BillingError('Alguno de los cobros ya no existe. Vuelve a revisar el archivo');
    for (const c of current) {
      const apps = byCharge.get(c.id)!;
      // Las aplicaciones del mismo cobro arrancan en lo ya pagado (el menor `paidBefore`): si cambió, alguien pagó mientras tanto.
      if (c.cancelledAt || c.paidAmount !== Math.min(...apps.map((a) => a.paidBefore))) throw new BillingError('Alguien registró pagos mientras importabas. Vuelve a revisar el archivo e impórtalo de nuevo');
    }
    await tx.billingPayment.createMany({
      data: applications.map((a) => ({
        id: randomUUID(),
        companyId,
        personId: a.personId,
        chargeId: a.chargeId,
        amount: a.amount,
        method: a.method,
        paidOn: isoToDueDate(a.paidOnIso),
        note: `${a.note ?? 'Importado de planilla'} ${importMarker(loaded.fileHash, loaded.sheetIndex, a.row)}`,
        operationRef: a.operationRef,
        createdById: userId,
      })),
    });
    for (const c of current) {
      const paid = c.paidAmount + byCharge.get(c.id)!.reduce((sum, a) => sum + a.amount, 0);
      await tx.billingCharge.updateMany({
        where: { id: c.id, companyId, paidAmount: c.paidAmount },
        data: { paidAmount: paid, paymentStatus: paid >= c.amount ? 'PAID' : 'PARTIAL', paidAt: paid >= c.amount ? now : null },
      });
    }
  }, BATCH_TX_OPTIONS);

  return { kind: 'payments', imported: ok.length, skipped: preview.skipped, errors: preview.errors, total: preview.total, chargesTouched: preview.chargesTouched };
}

// ─── Plantilla ───────────────────────────────────────────────────────────────

/** Plantilla con los encabezados que reconoce la importación, filas de ejemplo e instrucciones. */
export async function buildImportTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Aether';
  const sheet = wb.addWorksheet('Personas');
  sheet.columns = IMPORT_COLUMNS.map((c) => ({ header: c.label, key: c.key, width: c.key === 'name' || c.key === 'email' ? 28 : 18 }));
  sheet.addRow({ name: 'María González', rut: '12.345.678-5', email: 'maria@ejemplo.cl', phone: '+56 9 1234 5678', group: 'Sub-12', monthly: 35000, firstDue: '05-01-2027', concept: 'Mensualidad', previousDebt: '', notes: '' });
  sheet.addRow({ name: 'Pedro Soto', rut: '', email: 'pedro@ejemplo.cl', phone: '', group: 'Adultos', monthly: 45000, firstDue: '10-01-2027', concept: 'Mensualidad', previousDebt: 90000, notes: 'Debe noviembre y diciembre' });
  styleHeader(sheet, { filter: false });
  // RUT, teléfono y fechas como texto: Excel no les quita ceros ni los convierte.
  for (const key of ['rut', 'phone', 'firstDue'] as const) sheet.getColumn(key).numFmt = '@';

  const payments = wb.addWorksheet('Pagos');
  payments.columns = PAYMENT_IMPORT_COLUMNS.map((c) => ({ header: c.label, key: c.key, width: c.key === 'name' || c.key === 'email' ? 28 : 18 }));
  payments.addRow({ rut: '12.345.678-5', email: '', name: 'María González', paidOn: '05-01-2027', amount: 35000, method: 'Transferencia', operationRef: '884512', note: '' });
  payments.addRow({ rut: '', email: 'pedro@ejemplo.cl', name: '', paidOn: '12-01-2027', amount: 45000, method: 'Efectivo', operationRef: '', note: 'Pagó en la secretaría' });
  styleHeader(payments, { filter: false });
  for (const key of ['rut', 'paidOn'] as const) payments.getColumn(key).numFmt = '@';

  const help = wb.addWorksheet('Instrucciones');
  help.columns = [{ width: 22 }, { width: 14 }, { width: 90 }];
  const title = help.addRow(['Cómo llenar la planilla']);
  title.font = { bold: true, size: 14, color: { argb: BRAND } };
  help.addRow(['No tienes que usar esta plantilla: puedes subir tu propia planilla. El sistema detecta las columnas, te muestra cómo las entendió y tú lo confirmas o corriges antes de guardar.']);
  help.addRow(['Hoja «Personas»: una fila por persona. Borra las filas de ejemplo antes de importar. Si vuelves a importar el mismo archivo, las personas ya anotadas (mismo RUT o correo) se omiten.']);
  help.addRow(['Hoja «Pagos»: una fila por pago. Se aplica a los cobros pendientes de la persona, del más antiguo al más nuevo. Importa primero las personas. Se sube como un segundo archivo, eligiendo «Pagos» en el paso 2.']);
  help.addRow([]);
  const header = help.addRow(['Columna', '¿Obligatoria?', 'Qué escribir']);
  header.font = { bold: true };
  help.addRow(['— Personas —']).font = { bold: true };
  for (const c of IMPORT_COLUMNS) help.addRow([c.label, c.required ? 'Sí' : 'No', c.hint]);
  help.addRow(['— Pagos —']).font = { bold: true };
  for (const c of PAYMENT_IMPORT_COLUMNS) help.addRow([c.label, c.required ? 'Sí' : 'No', c.hint]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
