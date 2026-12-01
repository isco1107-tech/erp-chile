'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { KpiCard } from '@/components/ui/KpiCard';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Tone } from '@/components/ui/tone';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import ColumnMappingStep from '@/components/import/ColumnMappingStep';
import { downloadFromApi } from '@/lib/client-download';
import type { ColumnMapping } from '@/lib/import/mapping';
import type { ImportRowStatus } from '@/lib/member-billing/import';
import type {
  ImportAnalysis,
  ImportKind,
  ImportPreview,
  ImportResult,
  PaymentImportPreview,
  PaymentImportResult,
} from '@/modules/member-billing/services/import.service';

const STATUS: Record<ImportRowStatus, { label: string; tone: Tone }> = {
  OK: { label: 'Se importa', tone: 'success' },
  SKIP: { label: 'Se omite', tone: 'neutral' },
  ERROR: { label: 'Con error', tone: 'danger' },
};

const KIND_LABEL: Record<ImportKind, string> = { people: 'Personas (con su mensualidad y deuda anterior)', payments: 'Historial de pagos' };

type ApiResponse<T> = { success: true; data: T } | { success: false; error: string };
type Mapping = ColumnMapping<string>;
type Preview = ImportPreview | PaymentImportPreview;
type Result = ImportResult | PaymentImportResult;

interface SendOptions {
  mode: 'analyze' | 'preview' | 'commit';
  kind?: ImportKind;
  sheet?: number;
  headerRow?: number;
  mapping?: Mapping;
}

async function send<T>(file: File, o: SendOptions): Promise<ApiResponse<T>> {
  const body = new FormData();
  body.set('mode', o.mode);
  body.set('file', file);
  if (o.kind) body.set('kind', o.kind);
  if (o.sheet !== undefined) body.set('sheet', String(o.sheet));
  if (o.headerRow !== undefined) body.set('headerRow', String(o.headerRow));
  if (o.mapping) body.set('mapping', JSON.stringify(o.mapping));
  try {
    const res = await fetch('/api/member-billing/import', { method: 'POST', body });
    return (await res.json()) as ApiResponse<T>;
  } catch {
    return { success: false, error: 'No se pudo leer la respuesta del servidor. Intenta de nuevo' };
  }
}

export default function ImportClient() {
  const { formatBase: formatCurrency } = useMoney();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [kind, setKind] = useState<ImportKind>('people');
  const [mapping, setMapping] = useState<Mapping>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);

  const fields = analysis ? (kind === 'payments' ? analysis.fields.payments : analysis.fields.people) : [];

  async function analyze(selected: File, o: { kind?: ImportKind; sheet?: number; headerRow?: number } = {}) {
    setBusy(true);
    const response = await send<ImportAnalysis>(selected, { mode: 'analyze', ...o });
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    const nextKind = o.kind ?? response.data.suggestedKind;
    setFile(selected);
    setAnalysis(response.data);
    setKind(nextKind);
    setMapping(response.data.suggestions[nextKind] as Mapping);
    setPreview(null);
    setResult(null);
  }

  function changeKind(next: ImportKind) {
    if (!file || !analysis) return;
    // Cambia el tipo: se vuelve a leer, porque la fila de encabezados puede ser otra.
    void analyze(file, { kind: next, sheet: analysis.sheetIndex });
  }

  async function review() {
    if (!file || !analysis) return;
    setBusy(true);
    const response = await send<Preview>(file, { mode: 'preview', kind, sheet: analysis.sheetIndex, headerRow: analysis.headerRow, mapping });
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setPreview(response.data);
  }

  async function commit() {
    if (!file || !analysis) return;
    setBusy(true);
    const response = await send<Result>(file, { mode: 'commit', kind, sheet: analysis.sheetIndex, headerRow: analysis.headerRow, mapping });
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setResult(response.data);
    setPreview(null);
    setAnalysis(null);
    const n = response.data.kind === 'payments' ? response.data.imported : response.data.created;
    toast.success(response.data.kind === 'payments' ? `${n} ${n === 1 ? 'pago importado' : 'pagos importados'}` : `${n} ${n === 1 ? 'persona importada' : 'personas importadas'}`);
  }

  function reset() {
    setFile(null);
    setAnalysis(null);
    setPreview(null);
    setResult(null);
    setMapping({});
    if (inputRef.current) inputRef.current.value = '';
  }

  async function downloadTemplate() {
    const r = await downloadFromApi('/api/member-billing/import/template', 'plantilla-socios-y-cobros.xlsx');
    if (!r.ok) toast.error(r.error);
  }

  const canCommit = preview && preview.missingColumns.length === 0 && !preview.truncated && (preview.kind === 'payments' ? preview.toImport > 0 : preview.toCreate > 0);
  const commitCount = preview ? (preview.kind === 'payments' ? preview.toImport : preview.toCreate) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Socios y Cobros"
        title="Importar desde tu planilla de Excel"
        description="Sube la planilla que ya usas. El sistema detecta las columnas, te muestra cómo las entendió y cómo va a quedar todo guardado; tú lo corriges y confirmas. Nada se guarda hasta el final."
        actions={
          <Link href="/dashboard/member-billing" className={buttonVariants({ variant: 'ghost' })}>
            <ArrowLeft className="size-4" aria-hidden />
            Volver
          </Link>
        }
      />

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="font-semibold">1. Tu planilla (o nuestra plantilla)</h2>
          <p className="text-sm text-muted-foreground">Puedes subir tu propia planilla tal como está: no importa el nombre de las columnas ni si tiene títulos arriba. Si prefieres partir de cero, descarga la plantilla (trae las hojas «Personas» y «Pagos»).</p>
          <Button variant="outline" onClick={downloadTemplate}>
            <Download className="size-4" aria-hidden />
            Descargar plantilla
          </Button>
        </div>

        <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="font-semibold">2. Sube el archivo</h2>
          <p className="text-sm text-muted-foreground">Excel (.xlsx) o CSV, hasta 2.000 filas. Las personas ya anotadas (mismo RUT o correo) y los pagos ya importados se omiten, así que puedes volver a subir el mismo archivo sin duplicar.</p>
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
          {busy && <p className="text-sm text-muted-foreground">Revisando el archivo…</p>}
        </div>
      </section>

      {result && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-success" aria-hidden />
            <h2 className="font-semibold">Importación lista</h2>
          </div>
          {result.kind === 'people' ? (
            <ul className="space-y-1 text-sm">
              <li>{result.created} {result.created === 1 ? 'persona anotada' : 'personas anotadas'}{result.subscriptions > 0 ? `, ${result.subscriptions} con mensualidad` : ''}{result.debts > 0 ? ` y ${result.debts} con deuda anterior` : ''}.</li>
              {result.groupsCreated > 0 && <li>{result.groupsCreated} {result.groupsCreated === 1 ? 'grupo nuevo' : 'grupos nuevos'}.</li>}
              {result.chargesGenerated > 0 && <li>{result.chargesGenerated} cobros de mensualidad generados (hasta 35 días adelante).</li>}
              {result.skipped > 0 && <li className="text-muted-foreground">{result.skipped} ya estaban anotadas y se omitieron.</li>}
              {result.errors > 0 && <li className="text-muted-foreground">{result.errors} filas con error no se importaron: corrígelas y vuelve a subir el archivo.</li>}
              {result.created > 0 && <li className="text-muted-foreground">¿Tienes el historial de pagos? Sube ahora la hoja de pagos: se aplicará a los cobros recién creados.</li>}
            </ul>
          ) : (
            <ul className="space-y-1 text-sm">
              <li>{result.imported} {result.imported === 1 ? 'pago registrado' : 'pagos registrados'} por {formatCurrency(result.total)}, aplicados a {result.chargesTouched} {result.chargesTouched === 1 ? 'cobro' : 'cobros'}.</li>
              {result.skipped > 0 && <li className="text-muted-foreground">{result.skipped} ya estaban importados y se omitieron.</li>}
              {result.errors > 0 && <li className="text-muted-foreground">{result.errors} filas con error no se importaron: corrígelas y vuelve a subir el archivo.</li>}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/member-billing" className={buttonVariants({ variant: 'default' })}>Ir a Socios y Cobros</Link>
            <Button variant="outline" onClick={reset}>Importar otro archivo</Button>
          </div>
        </section>
      )}

      {analysis && !result && (
        <section className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-card">
          <div className="space-y-1">
            <h2 className="font-semibold">3. Revisa cómo se leyó tu planilla</h2>
            <p className="text-sm text-muted-foreground">Archivo «{analysis.fileName}». Elige qué contiene y confirma qué columna es cada dato; lo que no necesites déjalo en «No importar».</p>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            {(Object.keys(KIND_LABEL) as ImportKind[]).map((k) => (
              <label key={k} className="flex items-center gap-2">
                <input type="radio" name="import-kind" checked={kind === k} disabled={busy} onChange={() => changeKind(k)} />
                {KIND_LABEL[k]}
              </label>
            ))}
          </div>
          <ColumnMappingStep
            sheets={analysis.sheets}
            sheetIndex={analysis.sheetIndex}
            headerRow={analysis.headerRow}
            headers={analysis.headers}
            sample={analysis.sample}
            fields={fields}
            mapping={mapping}
            disabled={busy}
            onSheetChange={(index) => file && void analyze(file, { kind, sheet: index })}
            onHeaderRowChange={(row) => file && void analyze(file, { kind, sheet: analysis.sheetIndex, headerRow: row })}
            onMappingChange={setMapping}
          />
          {analysis.truncated && <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">El archivo tiene más de 2.000 filas. Divídelo en partes más pequeñas.</p>}
          <div className="flex gap-2">
            <Button onClick={review} disabled={busy}>Ver cómo quedará</Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
          </div>
        </section>
      )}

      {preview && analysis && !result && (
        <section className="space-y-4">
          <h2 className="font-semibold">4. Así quedará guardado</h2>
          {preview.missingColumns.length > 0 && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">Falta elegir la columna obligatoria: {preview.missingColumns.join(', ')}. Vuelve al paso 3.</p>
          )}
          {preview.kind === 'people' ? <PeoplePreview preview={preview} onlyProblems={onlyProblems} formatCurrency={formatCurrency} /> : <PaymentsPreview preview={preview} onlyProblems={onlyProblems} formatCurrency={formatCurrency} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Ver solo filas con errores, omitidas o con avisos
            </label>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
              <Button onClick={commit} disabled={!canCommit || busy}>
                {preview.kind === 'payments' ? (commitCount === 1 ? 'Confirmar e importar 1 pago' : `Confirmar e importar ${commitCount} pagos`) : commitCount === 1 ? 'Confirmar e importar 1 persona' : `Confirmar e importar ${commitCount} personas`}
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function PeoplePreview({ preview, onlyProblems, formatCurrency }: { preview: ImportPreview; onlyProblems: boolean; formatCurrency: (n: number) => string }) {
  const rows = onlyProblems ? preview.rows.filter((r) => r.status !== 'OK' || r.messages.length > 0) : preview.rows;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Se importan" value={String(preview.toCreate)} icon={FileSpreadsheet} tone="success" />
        <KpiCard label="Ya anotadas (se omiten)" value={String(preview.skipped)} icon={FileSpreadsheet} tone="neutral" />
        <KpiCard label="Con error" value={String(preview.errors)} icon={FileSpreadsheet} tone={preview.errors > 0 ? 'danger' : 'neutral'} />
        <KpiCard label="Deuda anterior" value={formatCurrency(preview.debtTotal)} icon={FileSpreadsheet} tone="warning" labelExtra={<span className="text-xs text-muted-foreground">{preview.debts} {preview.debts === 1 ? 'persona' : 'personas'}</span>} />
      </div>
      <p className="text-sm text-muted-foreground">
        Se anotarán {preview.toCreate} {preview.toCreate === 1 ? 'persona' : 'personas'}; {preview.subscriptions} {preview.subscriptions === 1 ? 'queda' : 'quedan'} con mensualidad sin fin (se generan sus cobros hasta hoy + 35 días) y {preview.debts} con un cobro «Saldo anterior» que vence hoy.
        {preview.newGroups.length > 0 ? ` Grupos nuevos: ${preview.newGroups.join(', ')}.` : ''}
      </p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Fila</th>
              <th className="px-3 py-2">Persona</th>
              <th className="px-3 py-2">Grupo</th>
              <th className="px-3 py-2 text-right">Mensualidad</th>
              <th className="px-3 py-2">Primer vencimiento</th>
              <th className="px-3 py-2 text-right">Deuda anterior</th>
              <th className="px-3 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.row} className="border-t border-border align-top">
                <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.row}</td>
                <td className="px-3 py-2">
                  <div className="font-medium">{r.name || '—'}</div>
                  {r.person && <div className="text-xs text-muted-foreground">{[r.person.rut?.rut, r.person.email].filter(Boolean).join(' · ')}</div>}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{r.person?.groupName ?? '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.person?.subscription ? formatCurrency(r.person.subscription.amount) : '—'}</td>
                <td className="px-3 py-2 tabular-nums">{r.person?.subscription ? r.person.subscription.firstDueIso.split('-').reverse().join('-') : '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.person?.previousDebt ? formatCurrency(r.person.previousDebt) : '—'}</td>
                <td className="px-3 py-2">
                  <StatusBadge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusBadge>
                  {r.messages.map((m) => (
                    <div key={m} className="mt-1 text-xs text-muted-foreground">{m}</div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PaymentsPreview({ preview, onlyProblems, formatCurrency }: { preview: PaymentImportPreview; onlyProblems: boolean; formatCurrency: (n: number) => string }) {
  const rows = onlyProblems ? preview.rows.filter((r) => r.status !== 'OK' || r.messages.length > 0) : preview.rows;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Se importan" value={String(preview.toImport)} icon={FileSpreadsheet} tone="success" />
        <KpiCard label="Ya importados (se omiten)" value={String(preview.skipped)} icon={FileSpreadsheet} tone="neutral" />
        <KpiCard label="Con error" value={String(preview.errors)} icon={FileSpreadsheet} tone={preview.errors > 0 ? 'danger' : 'neutral'} />
        <KpiCard label="Total a registrar" value={formatCurrency(preview.total)} icon={FileSpreadsheet} tone="info" labelExtra={<span className="text-xs text-muted-foreground">{preview.chargesTouched} {preview.chargesTouched === 1 ? 'cobro' : 'cobros'}</span>} />
      </div>
      <p className="text-sm text-muted-foreground">Cada pago se aplica a los cobros pendientes de la persona, del más antiguo al más nuevo, con la fecha y el medio de tu planilla. Los comprobantes se numeran cuando alguien los pida.</p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Fila</th>
              <th className="px-3 py-2">Persona</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2 text-right">Monto</th>
              <th className="px-3 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.row} className="border-t border-border align-top">
                <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.row}</td>
                <td className="px-3 py-2 font-medium">{r.personName ?? (r.label || '—')}</td>
                <td className="px-3 py-2 tabular-nums">{r.paidOnIso ? r.paidOnIso.split('-').reverse().join('-') : '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.amount ? formatCurrency(r.amount) : '—'}</td>
                <td className="px-3 py-2">
                  <StatusBadge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusBadge>
                  {r.messages.map((m) => (
                    <div key={m} className="mt-1 text-xs text-muted-foreground">{m}</div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
