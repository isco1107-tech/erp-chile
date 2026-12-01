'use client';

import { Label } from '@/components/ui/label';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { columnLetter, type ColumnMapping, type FieldSpec } from '@/lib/import/mapping';

interface Props<K extends string> {
  sheets: Array<{ name: string; rows: number }>;
  sheetIndex: number;
  headerRow: number;
  headers: string[];
  sample: string[][];
  fields: FieldSpec<K>[];
  mapping: ColumnMapping<K>;
  disabled?: boolean;
  onSheetChange: (index: number) => void;
  onHeaderRowChange: (row: number) => void;
  onMappingChange: (mapping: ColumnMapping<K>) => void;
}

/**
 * Paso «Revisa cómo se leyó tu planilla»: hoja, fila de encabezados y qué columna
 * del archivo va a cada campo del sistema, con los datos de ejemplo de cada una.
 * Reutilizable por cualquier importación (Socios y Cobros, Contabilidad…).
 */
export default function ColumnMappingStep<K extends string>({ sheets, sheetIndex, headerRow, headers, sample, fields, mapping, disabled, onSheetChange, onHeaderRowChange, onMappingChange }: Props<K>) {
  const sampleOf = (index: number | null | undefined) => (index == null ? [] : sample.map((row) => row[index] ?? '').filter(Boolean).slice(0, 3));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {sheets.length > 1 && (
          <div className="space-y-1">
            <Label htmlFor="map-sheet">Hoja del libro</Label>
            <select id="map-sheet" className={nativeSelectClass} value={sheetIndex} disabled={disabled} onChange={(e) => onSheetChange(Number(e.target.value))}>
              {sheets.map((s, i) => (
                <option key={s.name} value={i}>{s.name} ({s.rows} filas)</option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="map-header">Los encabezados están en la fila</Label>
          <select id="map-header" className={nativeSelectClass} value={headerRow} disabled={disabled} onChange={(e) => onHeaderRowChange(Number(e.target.value))}>
            {Array.from({ length: 15 }, (_, i) => (
              <option key={i} value={i}>{i + 1}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Lo que necesita el sistema</th>
              <th className="px-3 py-2">Columna de tu planilla</th>
              <th className="px-3 py-2">Ejemplos de tu archivo</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((field) => {
              const value = mapping[field.key];
              const examples = sampleOf(value);
              return (
                <tr key={field.key} className="border-t border-border align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{field.label}{field.required && <span className="text-destructive"> *</span>}</div>
                    <div className="text-xs text-muted-foreground">{field.hint}</div>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Columna para ${field.label}`}
                      className={nativeSelectClass}
                      value={value ?? ''}
                      disabled={disabled}
                      onChange={(e) => {
                        const next = e.target.value === '' ? null : Number(e.target.value);
                        const updated: ColumnMapping<K> = { ...mapping };
                        // Una columna sirve a un solo campo: si ya estaba en otro, ese queda sin columna.
                        if (next !== null) for (const f of fields) if (updated[f.key] === next) updated[f.key] = null;
                        updated[field.key] = next;
                        onMappingChange(updated);
                      }}
                    >
                      <option value="">— No importar —</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>{columnLetter(i)} · {h}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{examples.length > 0 ? examples.join(' · ') : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
