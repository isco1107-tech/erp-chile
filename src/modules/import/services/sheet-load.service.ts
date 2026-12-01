import 'server-only';

import { createHash } from 'node:crypto';
import { detectHeaderRow, displayHeaders, type FieldSpec } from '@/lib/import/mapping';
import { MAX_IMPORT_ROWS } from '../schema';
import { readWorkbook, type WorkbookSheet } from './parse.service';

export interface LoadedSheet {
  fileHash: string;
  sheets: WorkbookSheet[];
  sheetIndex: number;
  sheet: WorkbookSheet;
  /** Fila (0 = primera) de los encabezados. */
  headerRow: number;
  headers: string[];
  dataRows: string[][];
  /** N° real de cada fila de datos en la hoja (1 = primera): las filas vacías se saltan sin correr la numeración. */
  rowNumbers: number[];
  truncated: boolean;
}

/**
 * Lee un libro y deja listo lo que toda importación con mapeo necesita: la hoja
 * elegida, la fila de encabezados (la detectada o la que indicó la persona), las
 * filas de datos con su número real y una huella corta del archivo (sirve para
 * reconocer que ya se importó). Lanza `Error` con mensaje legible si no se puede leer.
 */
export async function loadSheet(file: { name: string; buffer: Buffer }, specs: readonly FieldSpec[], sheetIndex?: number, headerRowOpt?: number): Promise<LoadedSheet> {
  const sheets = await readWorkbook(file);
  const index = Number.isInteger(sheetIndex) && sheetIndex! >= 0 && sheetIndex! < sheets.length ? sheetIndex! : 0;
  const sheet = sheets[index]!;
  const headerRow = Number.isInteger(headerRowOpt) && headerRowOpt! >= 0 && headerRowOpt! < sheet.rows.length ? headerRowOpt! : detectHeaderRow(sheet.rows, specs);
  const headers = displayHeaders(sheet.rows[headerRow] ?? []);
  const dataRows: string[][] = [];
  const rowNumbers: number[] = [];
  let truncated = sheet.truncated;
  for (let i = headerRow + 1; i < sheet.rows.length; i++) {
    const cells = sheet.rows[i]!;
    if (cells.every((c) => c.trim() === '')) continue;
    if (dataRows.length >= MAX_IMPORT_ROWS) {
      truncated = true;
      break;
    }
    dataRows.push(cells);
    rowNumbers.push(i + 1);
  }
  const fileHash = createHash('sha256').update(file.buffer).digest('hex').slice(0, 8);
  return { fileHash, sheets, sheetIndex: index, sheet, headerRow, headers, dataRows, rowNumbers, truncated };
}
