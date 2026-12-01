import 'server-only';

import { prisma } from '@/lib/prisma';
import { BATCH_TX_OPTIONS } from '@/lib/prisma-tx';
import {
  applyMapping,
  missingRequired,
  sampleRows,
  sanitizeMapping,
  suggestMapping,
  type ColumnMapping,
  type FieldSpec,
} from '@/lib/import/mapping';
import {
  JOURNAL_IMPORT_COLUMNS,
  buildAccountIndex,
  planJournalImport,
  type JournalImportKey,
  type JournalImportPlan,
  type RawJournalRow,
} from '@/lib/accounting/import';
import { loadSheet, type LoadedSheet } from '@/modules/import/services/sheet-load.service';
import { getCompanyBaseCurrency } from '@/modules/currency/company-money';
import { createAndPostEntry, JournalError } from './journal.service';
import { isLedgerActive } from '../posting-rules/shared';

/** Error con mensaje ya listo para mostrarle a la persona. */
export class JournalImportError extends Error {}

export type JournalImportMode = 'opening' | 'manual';

const FIELDS = JOURNAL_IMPORT_COLUMNS as FieldSpec<JournalImportKey>[];

export interface JournalImportAnalysis {
  fileName: string;
  fileHash: string;
  sheets: Array<{ name: string; rows: number }>;
  sheetIndex: number;
  headerRow: number;
  headers: string[];
  sample: string[][];
  truncated: boolean;
  fields: FieldSpec<JournalImportKey>[];
  suggestion: ColumnMapping<JournalImportKey>;
}

export interface JournalImportPreview extends JournalImportPlan {
  fileName: string;
  mode: JournalImportMode;
  missingColumns: string[];
  truncated: boolean;
}

export interface JournalImportResult {
  entries: number;
  lines: number;
  totalDebit: number;
  skipped: number;
  errors: number;
}

export interface JournalImportOptions {
  sheet?: number;
  headerRow?: number;
  mapping?: unknown;
  mode?: JournalImportMode;
}

async function load(file: { name: string; buffer: Buffer }, opts: JournalImportOptions): Promise<LoadedSheet> {
  try {
    return await loadSheet(file, FIELDS as FieldSpec[], opts.sheet, opts.headerRow);
  } catch (error) {
    throw new JournalImportError(error instanceof Error && /formato|hoja|vacío/i.test(error.message) ? error.message : 'No se pudo leer el archivo. Sube un .xlsx o un .csv');
  }
}

/** Las importaciones de asientos solo existen para empresas en pesos: un monto con decimales no se puede leer sin ambigüedad. */
async function assertSupported(companyId: string): Promise<void> {
  const [features, base] = await Promise.all([prisma.companyFeatures.findUnique({ where: { companyId }, select: { hasAccounting: true } }), getCompanyBaseCurrency(companyId)]);
  if (!features?.hasAccounting) throw new JournalImportError('Tu empresa no tiene Contabilidad activa');
  if (base !== 'CLP') throw new JournalImportError('La importación de asientos desde Excel está disponible por ahora para empresas con moneda base peso chileno');
}

export async function analyzeJournalImport(companyId: string, file: { name: string; buffer: Buffer }, opts: JournalImportOptions = {}): Promise<JournalImportAnalysis> {
  await assertSupported(companyId);
  const loaded = await load(file, opts);
  return {
    fileName: file.name,
    fileHash: loaded.fileHash,
    sheets: loaded.sheets.map((s) => ({ name: s.name, rows: s.rows.length })),
    sheetIndex: loaded.sheetIndex,
    headerRow: loaded.headerRow,
    headers: loaded.headers,
    sample: sampleRows(loaded.sheet.rows, loaded.headerRow),
    truncated: loaded.truncated,
    fields: FIELDS,
    suggestion: suggestMapping(loaded.headers, FIELDS),
  };
}

const sourceIdFor = (fileHash: string, sheetIndex: number, key: string) => `xlsx:${fileHash}:h${sheetIndex + 1}:${key}`.slice(0, 120);

export async function previewJournalImport(companyId: string, file: { name: string; buffer: Buffer }, opts: JournalImportOptions = {}): Promise<JournalImportPreview> {
  await assertSupported(companyId);
  const loaded = await load(file, opts);
  const mode = opts.mode === 'opening' ? 'opening' : 'manual';
  const mapping = opts.mapping ? sanitizeMapping(opts.mapping, FIELDS, loaded.headers.length) : suggestMapping(loaded.headers, FIELDS);
  const accounts = await prisma.account.findMany({ where: { companyId }, select: { id: true, code: true, name: true, isPostable: true, isActive: true } });
  if (accounts.length === 0) throw new JournalImportError('Tu empresa todavía no tiene plan de cuentas. Créalo antes de importar asientos');
  const rawRows = applyMapping(loaded.dataRows, mapping, FIELDS) as RawJournalRow[];

  // Una primera pasada sin «ya importados» da las claves; luego se buscan en la base cuáles ya existen.
  const first = planJournalImport(rawRows, buildAccountIndex(accounts), { rowNumbers: loaded.rowNumbers, defaultDescription: mode === 'opening' ? 'Saldos de apertura' : 'Asiento importado' });
  const sourceIds = first.entries.map((e) => sourceIdFor(loaded.fileHash, loaded.sheetIndex, e.key));
  const existing = sourceIds.length > 0 ? await prisma.journalEntry.findMany({ where: { companyId, sourceId: { in: sourceIds } }, select: { sourceId: true } }) : [];
  const done = new Set(existing.map((e) => e.sourceId));
  const alreadyImported = new Set(first.entries.filter((e) => done.has(sourceIdFor(loaded.fileHash, loaded.sheetIndex, e.key))).map((e) => e.key));
  const plan = alreadyImported.size > 0 ? planJournalImport(rawRows, buildAccountIndex(accounts), { rowNumbers: loaded.rowNumbers, alreadyImported, defaultDescription: mode === 'opening' ? 'Saldos de apertura' : 'Asiento importado' }) : first;
  return { ...plan, fileName: file.name, mode, missingColumns: missingRequired(mapping, FIELDS), truncated: loaded.truncated };
}

/**
 * Contabiliza los asientos válidos. Todo en UNA transacción: o entran todos o
 * ninguno (un período cerrado o una cuenta inactiva detienen la importación
 * completa, con su mensaje). Los asientos nacen contabilizados y se corrigen,
 * como todos, con un reverso.
 */
export async function commitJournalImport(companyId: string, userId: string, file: { name: string; buffer: Buffer }, opts: JournalImportOptions = {}): Promise<JournalImportResult> {
  const preview = await previewJournalImport(companyId, file, opts);
  if (preview.missingColumns.length > 0) throw new JournalImportError(`Faltan columnas obligatorias: ${preview.missingColumns.join(', ')}`);
  if (preview.truncated) throw new JournalImportError('El archivo tiene más de 2.000 filas. Divídelo en partes más pequeñas');
  if (preview.entries.length === 0) throw new JournalImportError('No hay asientos nuevos para importar');
  const loaded = await load(file, opts);
  const sourceType = preview.mode === 'opening' ? 'OPENING' : 'MANUAL';

  try {
    await prisma.$transaction(async (tx) => {
      if (!(await isLedgerActive(tx, companyId))) throw new JournalImportError('Tu empresa no tiene el plan de cuentas listo: actívalo antes de importar');
      for (const entry of preview.entries) {
        await createAndPostEntry(tx, {
          companyId,
          date: new Date(`${entry.dateIso}T12:00:00Z`), // mediodía UTC: el mismo día calendario en Santiago
          description: entry.description,
          sourceType,
          sourceId: sourceIdFor(loaded.fileHash, loaded.sheetIndex, entry.key),
          createdByUserId: userId,
          lines: entry.lines.map((l) => ({ accountId: l.accountId, debit: l.debit, credit: l.credit, description: l.description ?? undefined })),
        });
      }
    }, BATCH_TX_OPTIONS);
  } catch (error) {
    if (error instanceof JournalError) throw new JournalImportError(`${error.message}. No se importó ningún asiento`);
    throw error;
  }
  return {
    entries: preview.entries.length,
    lines: preview.entries.reduce((s, e) => s + e.lines.length, 0),
    totalDebit: preview.totalDebit,
    skipped: preview.skippedEntries,
    errors: preview.errorRows,
  };
}

/** Plantilla de asientos con dos comprobantes de ejemplo. */
export async function buildJournalTemplate(): Promise<Buffer> {
  const ExcelJS = (await import('exceljs')).default;
  const { BRAND, styleHeader } = await import('@/modules/exports/services/excel');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Aether';
  const sheet = wb.addWorksheet('Asientos');
  sheet.columns = JOURNAL_IMPORT_COLUMNS.map((c) => ({ header: c.label, key: c.key, width: c.key === 'description' || c.key === 'account' ? 32 : 16 }));
  sheet.addRow({ date: '31-12-2026', voucher: '1', account: '1102', description: 'Saldo inicial del banco', debit: 2500000, credit: '' });
  sheet.addRow({ date: '31-12-2026', voucher: '1', account: '3101', description: 'Saldo inicial del banco', debit: '', credit: 2500000 });
  sheet.addRow({ date: '05-01-2027', voucher: '2', account: '6103', description: 'Pago de luz de diciembre', debit: 48000, credit: '' });
  sheet.addRow({ date: '05-01-2027', voucher: '2', account: '1102', description: 'Pago de luz de diciembre', debit: '', credit: 48000 });
  styleHeader(sheet, { filter: false });
  sheet.getColumn('date').numFmt = '@';
  const help = wb.addWorksheet('Instrucciones');
  help.columns = [{ width: 22 }, { width: 14 }, { width: 90 }];
  help.addRow(['Cómo llenar la planilla']).font = { bold: true, size: 14, color: { argb: BRAND } };
  help.addRow(['Una fila por línea de asiento. Las líneas con el mismo N° de comprobante forman un asiento y deben cuadrar (debe = haber). Borra las filas de ejemplo antes de importar.']);
  help.addRow(['También puedes subir tu propia planilla: el sistema detecta las columnas y tú las confirmas antes de guardar.']);
  help.addRow([]);
  help.addRow(['Columna', '¿Obligatoria?', 'Qué escribir']).font = { bold: true };
  for (const c of JOURNAL_IMPORT_COLUMNS) help.addRow([c.label, c.required ? 'Sí' : 'No', c.hint]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
