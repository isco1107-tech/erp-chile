import { applyMapping, columnLetter, detectHeaderRow, displayHeaders, missingRequired, sanitizeMapping, suggestMapping, type FieldSpec } from '@/lib/import/mapping';
import { IMPORT_COLUMNS } from '@/lib/member-billing/import';

const SPECS = IMPORT_COLUMNS as FieldSpec<(typeof IMPORT_COLUMNS)[number]['key']>[];

describe('Importar con mapeo de columnas', () => {
  it('detecta la fila de encabezados aunque haya títulos arriba', () => {
    const rows = [['Club Deportivo Los Aromos', '', ''], ['Planilla de socios 2026', '', ''], ['', '', ''], ['Nombre y apellido', 'RUT', 'Curso'], ['Ana', '12.345.678-5', 'Sub-12']];
    expect(detectHeaderRow(rows, SPECS)).toBe(3);
  });

  it('usa la primera fila si nada se reconoce', () => {
    expect(detectHeaderRow([['a', 'b'], ['c', 'd']], SPECS)).toBe(0);
  });

  it('propone columnas por alias exacto y por parecido, sin repetir columna', () => {
    const headers = ['Nombre completo', 'R.U.T.', 'Mail', 'Curso', 'Monto mensualidad enero', 'Observaciones'];
    const m = suggestMapping(headers, SPECS);
    expect(m.name).toBe(0);
    expect(m.email).toBe(2);
    expect(m.group).toBe(3);
    expect(m.monthly).toBe(4); // «mensualidad» dentro de un encabezado más largo: parecido
    expect(m.notes).toBe(5);
    const used = Object.values(m).filter((v): v is number => v != null);
    expect(new Set(used).size).toBe(used.length);
  });

  it('no confunde palabras cortas con un campo («ruta» no es RUT)', () => {
    const m = suggestMapping(['Nombre', 'Ruta del bus'], SPECS);
    expect(m.rut).toBeNull();
  });

  it('un mapeo que llega del navegador solo acepta índices válidos y sin repetir', () => {
    const m = sanitizeMapping({ name: 0, rut: 0, email: 99, phone: -1, group: '2', monthly: 3 }, SPECS, 5);
    expect(m.name).toBe(0);
    expect(m.rut).toBeNull(); // la columna 0 ya es del nombre
    expect(m.email).toBeNull(); // fuera del archivo
    expect(m.phone).toBeNull();
    expect(m.group).toBeNull(); // no es número
    expect(m.monthly).toBe(3);
    expect(sanitizeMapping('basura', SPECS, 5).name).toBeNull();
  });

  it('avisa qué campo obligatorio quedó sin columna', () => {
    expect(missingRequired({ name: null }, SPECS)).toEqual(['Nombre']);
    expect(missingRequired({ name: 0 }, SPECS)).toEqual([]);
  });

  it('aplica el mapeo fila por fila', () => {
    const rows = [['Ana', 'a@x.cl', '35.000'], ['Bruno', '', '']];
    const out = applyMapping(rows, { name: 0, email: 1, monthly: 2, rut: null }, SPECS);
    expect(out[0]).toEqual({ name: 'Ana', email: 'a@x.cl', monthly: '35.000' });
    expect(out[1]).toMatchObject({ name: 'Bruno' });
    expect(out[0]).not.toHaveProperty('rut');
  });

  it('nombra las columnas vacías por su letra', () => {
    expect(displayHeaders(['Nombre', '', 'Monto'])).toEqual(['Nombre', 'Columna B', 'Monto']);
    expect([columnLetter(0), columnLetter(25), columnLetter(26), columnLetter(27)]).toEqual(['A', 'Z', 'AA', 'AB']);
  });
});
