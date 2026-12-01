/**
 * Importar desde la planilla que ya usa la empresa (lógica pura).
 *
 * La planilla de un cliente casi nunca trae los encabezados de la plantilla:
 * tiene títulos arriba, varias hojas y columnas con otro nombre. Este módulo
 * detecta la fila de encabezados, propone qué columna del archivo va a cada
 * campo del sistema (la persona lo corrige en pantalla) y arma las filas ya
 * mapeadas. No sabe de Prisma ni de pantallas.
 */

export interface FieldSpec<K extends string = string> {
  key: K;
  label: string;
  required: boolean;
  /** Encabezados aceptados, normalizados (minúsculas, sin tildes). */
  aliases: string[];
  hint: string;
}

/** `key` → índice de columna del archivo, o `null` si ese campo no se importa. */
export type ColumnMapping<K extends string = string> = Partial<Record<K, number | null>>;

/** Minúsculas, sin tildes, signos como espacios: «N° Operación» y «n operacion» son lo mismo. */
export function normalizeHeaderText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[°º#.:_/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Qué tan bien calza un encabezado con un campo: 2 exacto, 1 parecido, 0 nada. */
function matchScore(normalizedHeader: string, spec: FieldSpec): 0 | 1 | 2 {
  if (!normalizedHeader) return 0;
  const aliases = spec.aliases.map(normalizeHeaderText);
  if (aliases.includes(normalizedHeader)) return 2;
  // «Monto mensualidad enero» contiene «mensualidad»: parecido, no exacto. Solo con alias de 4+ letras
  // para que «rut» no calce con «ruta» ni «dia» con «media».
  const tokens = normalizedHeader.split(' ');
  for (const alias of aliases) {
    if (alias.length < 4) continue;
    if (tokens.includes(alias) || (alias.includes(' ') && normalizedHeader.includes(alias))) return 1;
  }
  return 0;
}

/**
 * Fila (0 = primera) con más encabezados reconocibles entre las primeras 15.
 * Si ninguna reconoce nada, se asume la primera.
 */
export function detectHeaderRow(rows: readonly (readonly string[])[], specs: readonly FieldSpec[]): number {
  let best = 0;
  let bestScore = 0;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = rows[i] ?? [];
    let score = 0;
    for (const spec of specs) {
      if (cells.some((cell) => matchScore(normalizeHeaderText(cell), spec) === 2)) score += 2;
      else if (cells.some((cell) => matchScore(normalizeHeaderText(cell), spec) === 1)) score += 1;
    }
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Propone una columna para cada campo. Primero los calces exactos y después los
 * parecidos; una columna nunca se asigna a dos campos.
 */
export function suggestMapping<K extends string>(headers: readonly string[], specs: readonly FieldSpec<K>[]): ColumnMapping<K> {
  const normalized = headers.map(normalizeHeaderText);
  const mapping: ColumnMapping<K> = {};
  const used = new Set<number>();
  for (const wanted of [2, 1] as const) {
    for (const spec of specs) {
      if (mapping[spec.key] != null) continue;
      const index = normalized.findIndex((header, i) => !used.has(i) && matchScore(header, spec) === wanted);
      if (index >= 0) {
        mapping[spec.key] = index;
        used.add(index);
      }
    }
  }
  for (const spec of specs) if (mapping[spec.key] === undefined) mapping[spec.key] = null;
  return mapping;
}

/** Un mapeo que llega del navegador: solo índices enteros dentro del archivo, sin repetir columna. */
export function sanitizeMapping<K extends string>(raw: unknown, specs: readonly FieldSpec<K>[], columnCount: number): ColumnMapping<K> {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mapping: ColumnMapping<K> = {};
  const used = new Set<number>();
  for (const spec of specs) {
    const value = source[spec.key];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < columnCount && !used.has(value)) {
      mapping[spec.key] = value;
      used.add(value);
    } else mapping[spec.key] = null;
  }
  return mapping;
}

/** Etiquetas de los campos obligatorios sin columna. */
export function missingRequired<K extends string>(mapping: ColumnMapping<K>, specs: readonly FieldSpec<K>[]): string[] {
  return specs.filter((s) => s.required && mapping[s.key] == null).map((s) => s.label);
}

/** Aplica el mapeo: cada fila queda como objeto `campo → texto` (los campos sin columna quedan fuera). */
export function applyMapping<K extends string>(rows: readonly (readonly string[])[], mapping: ColumnMapping<K>, specs: readonly FieldSpec<K>[]): Array<Partial<Record<K, string>>> {
  return rows.map((cells) => {
    const out: Partial<Record<K, string>> = {};
    for (const spec of specs) {
      const index = mapping[spec.key];
      if (index != null) out[spec.key] = (cells[index] ?? '').trim();
    }
    return out;
  });
}

/** Encabezados para mostrar: una celda vacía se nombra por su posición («Columna C»). */
export function displayHeaders(cells: readonly string[]): string[] {
  return cells.map((cell, i) => cell.trim() || `Columna ${columnLetter(i)}`);
}

export function columnLetter(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Hasta 5 filas de ejemplo de debajo del encabezado, para que la persona vea qué hay en cada columna. */
export function sampleRows(rows: readonly (readonly string[])[], headerRow: number, count = 5): string[][] {
  return rows
    .slice(headerRow + 1)
    .filter((cells) => cells.some((c) => c.trim() !== ''))
    .slice(0, count)
    .map((cells) => [...cells]);
}
