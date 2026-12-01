import 'server-only';

import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { isUniqueConstraintError } from '@/lib/prisma-errors';
import { isoToDueDate, todayIso } from '@/lib/member-billing/calc';
import {
  IMPORT_COLUMNS,
  PREVIOUS_DEBT_CONCEPT,
  normalizeKey,
  planImport,
  type ExistingPeople,
  type ImportPlan,
  type RawImportRow,
} from '@/lib/member-billing/import';
import { mapHeadersForSpecs, readSpreadsheet } from '@/modules/import/services/parse.service';
import { BRAND, styleHeader } from '@/modules/exports/services/excel';
import { BillingError, generateSubscriptionCharges } from './member-billing.service';

export interface ImportPreview extends ImportPlan {
  fileName: string;
  missingColumns: string[];
  unknownHeaders: string[];
  truncated: boolean;
}

export interface ImportResult {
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

/** Lee el archivo y arma el plan, sin escribir nada. La confirmación vuelve a llamarla con el mismo archivo. */
export async function previewImport(companyId: string, file: { name: string; buffer: Buffer }): Promise<ImportPreview> {
  let sheet: Awaited<ReturnType<typeof readSpreadsheet>>;
  try {
    sheet = await readSpreadsheet(file);
  } catch (error) {
    throw new BillingError(error instanceof Error && /formato|hoja|encabezados|vacío/i.test(error.message) ? error.message : 'No se pudo leer el archivo. Usa la plantilla en .xlsx o un .csv');
  }
  const mapping = mapHeadersForSpecs(IMPORT_COLUMNS, sheet.headers);
  const rawRows: RawImportRow[] = sheet.rows.map((values) => {
    const row: RawImportRow = {};
    for (const column of IMPORT_COLUMNS) {
      const index = mapping.columnIndex[column.key];
      if (index !== undefined) row[column.key] = values[index] ?? '';
    }
    return row;
  });
  const plan = planImport(rawRows, await existingPeople(companyId));
  return { ...plan, fileName: file.name, missingColumns: mapping.missingRequiredColumns, unknownHeaders: mapping.unknownHeaders, truncated: sheet.truncated };
}

/**
 * Importa las filas válidas del archivo (las con error y las ya anotadas se
 * saltan). Vuelve a leer y validar el archivo: nunca confía en lo que el
 * navegador mostró. Todo entra en UNA transacción: o se crean todas las filas
 * válidas o ninguna.
 */
export async function commitImport(companyId: string, file: { name: string; buffer: Buffer }, now: Date = new Date()): Promise<ImportResult> {
  const preview = await previewImport(companyId, file);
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
    }, LOCKING_TX_OPTIONS);
  } catch (error) {
    // Otra persona anotó a alguien del archivo mientras se importaba.
    if (isUniqueConstraintError(error)) throw new BillingError('Alguien anotó a una de estas personas mientras importabas. Vuelve a revisar el archivo e impórtalo de nuevo');
    throw error;
  }

  // Fuera de la transacción e idempotente (`@@unique([subscriptionId, dueDate])`): el cron diario lo repetiría igual.
  const chargesGenerated = await generateSubscriptionCharges(companyId, now);
  return {
    created: rows.length,
    skipped: preview.skipped,
    errors: preview.errors,
    groupsCreated: preview.newGroups.length,
    subscriptions: preview.subscriptions,
    debts: preview.debts,
    chargesGenerated,
  };
}

/** Plantilla con los encabezados que reconoce la importación, dos filas de ejemplo e instrucciones. */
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

  const help = wb.addWorksheet('Instrucciones');
  help.columns = [{ width: 22 }, { width: 14 }, { width: 90 }];
  const title = help.addRow(['Cómo llenar la planilla']);
  title.font = { bold: true, size: 14, color: { argb: BRAND } };
  help.addRow(['Una fila por persona en la hoja «Personas». Borra las dos filas de ejemplo antes de importar.']);
  help.addRow(['Si vuelves a importar el mismo archivo, las personas ya anotadas (mismo RUT o correo) se omiten.']);
  help.addRow([]);
  const header = help.addRow(['Columna', '¿Obligatoria?', 'Qué escribir']);
  header.font = { bold: true };
  for (const c of IMPORT_COLUMNS) help.addRow([c.label, c.required ? 'Sí' : 'No', c.hint]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
