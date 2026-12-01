'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KpiCard } from '@/components/ui/KpiCard';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Tone } from '@/components/ui/tone';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import ColumnMappingStep from '@/components/import/ColumnMappingStep';
import { downloadFromApi } from '@/lib/client-download';
import type { ColumnMapping } from '@/lib/import/mapping';
import type { JournalRowStatus } from '@/lib/accounting/import';
import type { JournalImportAnalysis, JournalImportMode, JournalImportPreview, JournalImportResult } from '@/modules/accounting/services/journal-import.service';

const STATUS: Record<JournalRowStatus, { label: string; tone: Tone }> = {
  OK: { label: 'Se importa', tone: 'success' },
  SKIP: { label: 'Se omite', tone: 'neutral' },
  ERROR: { label: 'Con error', tone: 'danger' },
};

type ApiResponse<T> = { success: true; data: T } | { success: false; error: string };
type Mapping = ColumnMapping<string>;

async function send<T>(file: File, o: { mode: 'analyze' | 'preview' | 'commit'; importMode: JournalImportMode; sheet?: number; headerRow?: number; mapping?: Mapping }): Promise<ApiResponse<T>> {
  const body = new FormData();
  body.set('mode', o.mode);
  body.set('importMode', o.importMode);
  body.set('file', file);
  if (o.sheet !== undefined) body.set('sheet', String(o.sheet));
  if (o.headerRow !== undefined) body.set('headerRow', String(o.headerRow));
  if (o.mapping) body.set('mapping', JSON.stringify(o.mapping));
  try {
    const res = await fetch('/api/accounting/import', { method: 'POST', body });
    return (await res.json()) as ApiResponse<T>;
  } catch {
    return { success: false, error: 'No se pudo leer la respuesta del servidor. Intenta de nuevo' };
  }
}

export default function JournalImportClient() {
  const { formatBase: formatCurrency } = useMoney();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<JournalImportAnalysis | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [importMode, setImportMode] = useState<JournalImportMode>('manual');
  const [preview, setPreview] = useState<JournalImportPreview | null>(null);
  const [result, setResult] = useState<JournalImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);

  async function analyze(selected: File, o: { sheet?: number; headerRow?: number } = {}) {
    setBusy(true);
    const response = await send<JournalImportAnalysis>(selected, { mode: 'analyze', importMode, ...o });
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setFile(selected);
    setAnalysis(response.data);
    setMapping(response.data.suggestion as Mapping);
    setPreview(null);
    setResult(null);
  }

  async function review() {
    if (!file || !analysis) return;
    setBusy(true);
    const response = await send<JournalImportPreview>(file, { mode: 'preview', importMode, sheet: analysis.sheetIndex, headerRow: analysis.headerRow, mapping });
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setPreview(response.data);
  }

  async function commit() {
    if (!file || !analysis) return;
    setBusy(true);
    const response = await send<JournalImportResult>(file, { mode: 'commit', importMode, sheet: analysis.sheetIndex, headerRow: analysis.headerRow, mapping });
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setResult(response.data);
    setPreview(null);
    setAnalysis(null);
    toast.success(`${response.data.entries} ${response.data.entries === 1 ? 'asiento contabilizado' : 'asientos contabilizados'}`);
  }

  function reset() {
    setFile(null);
    setAnalysis(null);
    setPreview(null);
    setResult(null);
    setMapping({});
    if (inputRef.current) inputRef.current.value = '';
  }

  const rows = preview ? (onlyProblems ? preview.rows.filter((r) => r.status !== 'OK' || r.messages.length > 0) : preview.rows) : [];
  const canCommit = preview && preview.entries.length > 0 && preview.missingColumns.length === 0 && !preview.truncated;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Contabilidad"
        title="Importar asientos desde Excel"
        description="Sube la planilla donde llevabas la contabilidad (o los saldos de apertura). El sistema detecta las columnas, te muestra cómo quedará cada asiento y tú lo confirmas. Un asiento que no cuadra no entra."
      />

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="font-semibold">1. Tu planilla (o nuestra plantilla)</h2>
          <p className="text-sm text-muted-foreground">Una fila por línea de asiento, con fecha, cuenta, debe y haber. Puedes subir tu propia planilla tal como está.</p>
          <Button variant="outline" onClick={async () => { const r = await downloadFromApi('/api/accounting/import/template', 'plantilla-asientos.xlsx'); if (!r.ok) toast.error(r.error); }}>
            <Download className="size-4" aria-hidden />
            Descargar plantilla
          </Button>
        </div>
        <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="font-semibold">2. Qué vas a importar y el archivo</h2>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="je-mode" checked={importMode === 'manual'} disabled={busy || !!analysis} onChange={() => setImportMode('manual')} />Asientos del período</label>
            <label className="flex items-center gap-2"><input type="radio" name="je-mode" checked={importMode === 'opening'} disabled={busy || !!analysis} onChange={() => setImportMode('opening')} />Saldos de apertura</label>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.csv"
            aria-label="Archivo a importar"
            className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
            disabled={busy}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void analyze(selected);
            }}
          />
          <p className="text-xs text-muted-foreground">Excel (.xlsx) o CSV, hasta 2.000 filas. Los meses ya cerrados no admiten asientos. Volver a subir el mismo archivo no duplica nada.</p>
          {busy && <p className="text-sm text-muted-foreground">Revisando el archivo…</p>}
        </div>
      </section>

      {result && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-success" aria-hidden />
            <h2 className="font-semibold">Importación lista</h2>
          </div>
          <ul className="space-y-1 text-sm">
            <li>{result.entries} {result.entries === 1 ? 'asiento contabilizado' : 'asientos contabilizados'} ({result.lines} líneas) por {formatCurrency(result.totalDebit)}.</li>
            {result.skipped > 0 && <li className="text-muted-foreground">{result.skipped} ya estaban importados y se omitieron.</li>}
            {result.errors > 0 && <li className="text-muted-foreground">{result.errors} filas con error no se importaron.</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            <a href="/dashboard/accounting/journal" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground">Ver el Libro Diario</a>
            <Button variant="outline" onClick={reset}>Importar otro archivo</Button>
          </div>
        </section>
      )}

      {analysis && !result && (
        <section className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-card">
          <div className="space-y-1">
            <h2 className="font-semibold">3. Revisa cómo se leyó tu planilla</h2>
            <p className="text-sm text-muted-foreground">Archivo «{analysis.fileName}». Confirma qué columna es cada dato; lo que no necesites déjalo en «No importar».</p>
          </div>
          <ColumnMappingStep
            sheets={analysis.sheets}
            sheetIndex={analysis.sheetIndex}
            headerRow={analysis.headerRow}
            headers={analysis.headers}
            sample={analysis.sample}
            fields={analysis.fields}
            mapping={mapping}
            disabled={busy}
            onSheetChange={(index) => file && void analyze(file, { sheet: index })}
            onHeaderRowChange={(row) => file && void analyze(file, { sheet: analysis.sheetIndex, headerRow: row })}
            onMappingChange={setMapping}
          />
          {analysis.truncated && <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">El archivo tiene más de 2.000 filas. Divídelo en partes más pequeñas.</p>}
          <div className="flex gap-2">
            <Button onClick={review} disabled={busy}>Ver cómo quedará</Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
          </div>
        </section>
      )}

      {preview && !result && (
        <section className="space-y-4">
          <h2 className="font-semibold">4. Así quedará guardado</h2>
          {preview.missingColumns.length > 0 && <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">Falta elegir la columna obligatoria: {preview.missingColumns.join(', ')}. Vuelve al paso 3.</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <KpiCard label="Asientos que se crean" value={String(preview.entries.length)} icon={FileSpreadsheet} tone="success" />
            <KpiCard label="Filas con error" value={String(preview.errorRows)} icon={FileSpreadsheet} tone={preview.errorRows > 0 ? 'danger' : 'neutral'} />
            <KpiCard label="Total contabilizado" value={formatCurrency(preview.totalDebit)} icon={FileSpreadsheet} tone="info" labelExtra={<span className="text-xs text-muted-foreground">{preview.skippedEntries} ya importados</span>} />
          </div>
          <p className="text-sm text-muted-foreground">
            {preview.mode === 'opening' ? 'Quedan como «Saldos de apertura»' : 'Quedan como asientos manuales'}, contabilizados en el Libro Diario con la fecha de tu planilla. Si algo falla (un mes cerrado, una cuenta inactiva), no se importa ninguno.
          </p>
          <div className="space-y-3">
            {preview.entries.slice(0, 50).map((e) => (
              <div key={e.key} className="rounded-xl border border-border text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                  <span className="font-medium">Comprobante {e.key} · {e.dateIso.split('-').reverse().join('-')} · {e.description}</span>
                  <span className="tabular-nums text-muted-foreground">{formatCurrency(e.totalDebit)}</span>
                </div>
                {e.lines.map((l) => (
                  <div key={l.row} className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1">
                    <span>{l.accountLabel}</span>
                    <span className="w-28 text-right tabular-nums">{l.debit ? formatCurrency(l.debit) : ''}</span>
                    <span className="w-28 text-right tabular-nums">{l.credit ? formatCurrency(l.credit) : ''}</span>
                  </div>
                ))}
              </div>
            ))}
            {preview.entries.length > 50 && <p className="text-xs text-muted-foreground">Se muestran los primeros 50 de {preview.entries.length} asientos.</p>}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Ver solo filas con errores u omitidas
            </label>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
              <Button onClick={commit} disabled={!canCommit || busy}>
                {preview.entries.length === 1 ? 'Confirmar y contabilizar 1 asiento' : `Confirmar y contabilizar ${preview.entries.length} asientos`}
              </Button>
            </div>
          </div>

          {(onlyProblems || preview.errorRows > 0) && (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Fila</th><th className="px-3 py-2">Comprobante</th><th className="px-3 py-2">Estado</th></tr></thead>
                <tbody>
                  {rows.filter((r) => r.status !== 'OK' || r.messages.length > 0).map((r) => (
                    <tr key={r.row} className="border-t border-border align-top">
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.row}</td>
                      <td className="px-3 py-2">{r.entryKey ?? '—'}</td>
                      <td className="px-3 py-2">
                        <StatusBadge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusBadge>
                        {r.messages.map((m) => <div key={m} className="mt-1 text-xs text-muted-foreground">{m}</div>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
