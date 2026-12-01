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
import { IMPORT_COLUMNS, type ImportRowStatus } from '@/lib/member-billing/import';
import type { ImportPreview, ImportResult } from '@/modules/member-billing/services/import.service';

const STATUS: Record<ImportRowStatus, { label: string; tone: Tone }> = {
  OK: { label: 'Se importa', tone: 'success' },
  SKIP: { label: 'Se omite', tone: 'neutral' },
  ERROR: { label: 'Con error', tone: 'danger' },
};

type ApiResponse<T> = { success: true; data: T } | { success: false; error: string };

async function send<T>(file: File, mode: 'preview' | 'commit'): Promise<ApiResponse<T>> {
  const body = new FormData();
  body.set('mode', mode);
  body.set('file', file);
  const res = await fetch('/api/member-billing/import', { method: 'POST', body });
  try {
    return (await res.json()) as ApiResponse<T>;
  } catch {
    return { success: false, error: 'No se pudo leer la respuesta del servidor. Intenta de nuevo' };
  }
}

export default function ImportClient() {
  const { formatBase: formatCurrency } = useMoney();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);

  async function review(selected: File) {
    setFile(selected);
    setPreview(null);
    setResult(null);
    setBusy(true);
    const response = await send<ImportPreview>(selected, 'preview');
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setPreview(response.data);
  }

  async function commit() {
    if (!file) return;
    setBusy(true);
    const response = await send<ImportResult>(file, 'commit');
    setBusy(false);
    if (!response.success) return void toast.error(response.error);
    setResult(response.data);
    setPreview(null);
    toast.success(`${response.data.created} ${response.data.created === 1 ? 'persona importada' : 'personas importadas'}`);
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  const rows = preview ? (onlyProblems ? preview.rows.filter((r) => r.status !== 'OK' || r.messages.length > 0) : preview.rows) : [];
  const canCommit = preview && preview.toCreate > 0 && preview.missingColumns.length === 0 && !preview.truncated;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Socios y Cobros"
        title="Importar personas desde Excel"
        description="Sube tu planilla y anota a todas las personas de una vez, con su grupo, su mensualidad y lo que ya debían. Antes de guardar ves fila por fila qué se importa."
        actions={
          <Link href="/dashboard/member-billing" className={buttonVariants({ variant: 'ghost' })}>
            <ArrowLeft className="size-4" aria-hidden />
            Volver
          </Link>
        }
      />

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="font-semibold">1. Descarga la plantilla</h2>
          <p className="text-sm text-muted-foreground">Una fila por persona. Solo el nombre es obligatorio; también sirve tu propia planilla si sus columnas se llaman como las de la plantilla (por ejemplo «Curso» o «Categoría» se leen como Grupo).</p>
          <a href="/api/member-billing/import/template" className={buttonVariants({ variant: 'outline' })}>
            <Download className="size-4" aria-hidden />
            Descargar plantilla
          </a>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Ver las columnas</summary>
            <ul className="mt-2 space-y-1">
              {IMPORT_COLUMNS.map((c) => (
                <li key={c.key}>
                  <span className="font-medium">{c.label}</span>
                  <span className="text-muted-foreground"> — {c.hint}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>

        <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="font-semibold">2. Sube el archivo</h2>
          <p className="text-sm text-muted-foreground">Excel (.xlsx) o CSV, hasta 2.000 filas. Nada se guarda hasta que confirmes. Las personas ya anotadas (mismo RUT o correo) se omiten, así que puedes volver a subir el mismo archivo sin duplicar.</p>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.csv"
            aria-label="Archivo a importar"
            className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
            disabled={busy}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void review(selected);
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
          <ul className="space-y-1 text-sm">
            <li>{result.created} {result.created === 1 ? 'persona anotada' : 'personas anotadas'}{result.subscriptions > 0 ? `, ${result.subscriptions} con mensualidad` : ''}{result.debts > 0 ? ` y ${result.debts} con deuda anterior` : ''}.</li>
            {result.groupsCreated > 0 && <li>{result.groupsCreated} {result.groupsCreated === 1 ? 'grupo nuevo' : 'grupos nuevos'}.</li>}
            {result.chargesGenerated > 0 && <li>{result.chargesGenerated} cobros de mensualidad generados (hasta 35 días adelante).</li>}
            {result.skipped > 0 && <li className="text-muted-foreground">{result.skipped} ya estaban anotadas y se omitieron.</li>}
            {result.errors > 0 && <li className="text-muted-foreground">{result.errors} filas con error no se importaron: corrígelas y vuelve a subir el archivo.</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/member-billing" className={buttonVariants({ variant: 'default' })}>Ir a Socios y Cobros</Link>
            <Button variant="outline" onClick={reset}>Importar otro archivo</Button>
          </div>
        </section>
      )}

      {preview && (
        <section className="space-y-4">
          {preview.missingColumns.length > 0 && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">Falta la columna obligatoria: {preview.missingColumns.join(', ')}. Usa los encabezados de la plantilla.</p>
          )}
          {preview.truncated && <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">El archivo tiene más de 2.000 filas. Divídelo en partes más pequeñas.</p>}
          {preview.unknownHeaders.length > 0 && <p className="text-sm text-muted-foreground">Columnas que no se usan: {preview.unknownHeaders.join(', ')}.</p>}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Se importan" value={String(preview.toCreate)} icon={FileSpreadsheet} tone="success" />
            <KpiCard label="Ya anotadas (se omiten)" value={String(preview.skipped)} icon={FileSpreadsheet} tone="neutral" />
            <KpiCard label="Con error" value={String(preview.errors)} icon={FileSpreadsheet} tone={preview.errors > 0 ? 'danger' : 'neutral'} />
            <KpiCard label="Deuda anterior" value={formatCurrency(preview.debtTotal)} icon={FileSpreadsheet} tone="warning" labelExtra={<span className="text-xs text-muted-foreground">{preview.debts} {preview.debts === 1 ? 'persona' : 'personas'}</span>} />
          </div>
          <p className="text-sm text-muted-foreground">
            {preview.subscriptions} {preview.subscriptions === 1 ? 'persona queda' : 'personas quedan'} con mensualidad.
            {preview.newGroups.length > 0 ? ` Grupos nuevos: ${preview.newGroups.join(', ')}.` : ''}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
              Ver solo filas con errores, omitidas o con avisos
            </label>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={reset} disabled={busy}>Cancelar</Button>
              <Button onClick={commit} disabled={!canCommit || busy}>
                {preview.toCreate === 1 ? 'Importar 1 persona' : `Importar ${preview.toCreate} personas`}
              </Button>
            </div>
          </div>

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
        </section>
      )}
    </div>
  );
}
