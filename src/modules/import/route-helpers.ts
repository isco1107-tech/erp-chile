import 'server-only';

import { NextResponse } from 'next/server';

/** 5 MB: holgado para 2.000 filas; una planilla más grande se divide. */
export const MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024;

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/**
 * Lee y valida el archivo de un formulario de importación. El tipo sale del
 * CONTENIDO (un .xlsx es un ZIP, «PK»), nunca del nombre ni de `file.type`.
 */
export async function readSpreadsheetUpload(form: FormData): Promise<{ file: { name: string; buffer: Buffer } } | { response: NextResponse }> {
  const file = form.get('file');
  if (!(file instanceof File)) return { response: fail('Adjunta un archivo .xlsx o .csv', 400) };
  if (file.size === 0) return { response: fail('El archivo está vacío', 400) };
  if (file.size > MAX_SPREADSHEET_BYTES) return { response: fail('El archivo supera los 5 MB. Divídelo en partes más pequeñas', 413) };
  const buffer = Buffer.from(await file.arrayBuffer());
  const lower = file.name.toLowerCase();
  const looksXlsx = buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  const looksText = !buffer.subarray(0, 4096).includes(0);
  if (!((lower.endsWith('.xlsx') && looksXlsx) || (lower.endsWith('.csv') && looksText))) return { response: fail('Formato no soportado. Sube un .xlsx o un .csv', 400) };
  return { file: { name: file.name, buffer } };
}

export const formInt = (form: FormData, key: string): number | undefined => {
  const raw = form.get(key);
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
};

/** El mapeo viaja como JSON en un campo del formulario; ilegible = se ignora y se usa la sugerencia. */
export function formMapping(form: FormData): unknown {
  const raw = form.get('mapping');
  if (typeof raw !== 'string' || raw.length > 4000) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
