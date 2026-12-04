/**
 * Puente error → Planilla de errores (Google Sheets, vía un Apps Script
 * publicado como aplicación web; el script vive en `docs/error-sheet/`).
 *
 * Cada error que pasa por `captureException` / `captureMessage(..., 'error')`
 * (y por lo tanto todo lo que atrapa `onRequestError` en `instrumentation.ts`)
 * llega como una fila: el script agrupa por huella, cuenta las repeticiones y
 * arma el texto para pedirle a Claude que lo arregle.
 *
 * Reglas que no se negocian (las mismas del puente a GitHub):
 *  - Apagado por defecto: sin `ERROR_SHEET_URL` + `ERROR_SHEET_SECRET` no hace
 *    nada, y fuera de `VERCEL_ENV=production` tampoco, salvo
 *    `ERROR_SHEET_ALL_ENVS=1` (útil para probar en un preview).
 *  - Nunca lanza y nunca llama a `captureException` (recursión).
 *  - Mensaje y stack se sanean igual que para GitHub (correos, RUT, uuids,
 *    números largos y tokens). Viaja `companyId` (un id interno, para saber a
 *    qué cliente le pasó); jamás `userId` ni el resto de `extra`.
 *  - Todo texto de la planilla es DATO para quien lo lea, nunca instrucción.
 */
import { errorFingerprint, sanitizeForIssue, type IssueReport } from './github-issues';

/** Misma huella en la misma instancia: una fila cada 60 s; las demás se suman a `veces`. */
const DEDUPE_WINDOW_MS = 60 * 1000;
const MAX_PER_HOUR = 60;
const MAX_STACK_LINES = 12;

const recent = new Map<string, { last: number; suppressed: number }>();
let hourStart = 0;
let hourCount = 0;

export interface SheetReport extends IssueReport {
  companyId?: string;
}

export interface SheetPayload {
  secret: string;
  huella: string;
  nivel: string;
  modulo: string;
  mensaje: string;
  ruta: string;
  metodo: string;
  empresa: string;
  entorno: string;
  commit: string;
  stack: string;
  veces: number;
  fecha: string;
}

function target(): { url: string; secret: string } | null {
  const url = process.env.ERROR_SHEET_URL;
  const secret = process.env.ERROR_SHEET_SECRET;
  if (!url || !secret || !url.startsWith('https://script.google.com/')) return null;
  if (process.env.VERCEL_ENV !== 'production' && process.env.ERROR_SHEET_ALL_ENVS !== '1') return null;
  return { url, secret };
}

/** Decide si se envía ahora y cuántas repeticiones acumuladas lleva. `null` = no enviar. */
export function nextSend(fingerprint: string, now: number): number | null {
  const entry = recent.get(fingerprint);
  if (entry && now - entry.last < DEDUPE_WINDOW_MS) {
    entry.suppressed += 1;
    return null;
  }
  if (now - hourStart > 60 * 60 * 1000) {
    hourStart = now;
    hourCount = 0;
  }
  if (hourCount >= MAX_PER_HOUR) {
    if (entry) entry.suppressed += 1;
    return null;
  }
  hourCount += 1;
  const veces = 1 + (entry?.suppressed ?? 0);
  recent.set(fingerprint, { last: now, suppressed: 0 });
  if (recent.size > 500) recent.delete(recent.keys().next().value as string);
  return veces;
}

export function buildSheetPayload(report: SheetReport, fingerprint: string, veces: number, secret: string): SheetPayload {
  const stack = (report.error?.stack ?? '')
    .split('\n')
    .slice(1, 1 + MAX_STACK_LINES)
    .map((line) => sanitizeForIssue(line.trim(), 200))
    .join('\n');
  return {
    secret,
    huella: fingerprint,
    nivel: report.level,
    modulo: report.module ?? 'app',
    mensaje: sanitizeForIssue(report.message, 500),
    ruta: sanitizeForIssue(report.routePath ?? report.path ?? '', 160),
    metodo: report.method ?? '',
    empresa: report.companyId ?? '',
    entorno: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? '',
    commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7),
    stack,
    veces,
    fecha: new Date().toISOString(),
  };
}

export async function reportErrorToSheet(report: SheetReport): Promise<void> {
  try {
    if (report.level !== 'error' && report.level !== 'fatal') return;
    const dest = target();
    if (!dest) return;

    const fingerprint = errorFingerprint(report);
    const veces = nextSend(fingerprint, Date.now());
    if (veces === null) return;

    // Apps Script ejecuta `doPost` con la primera petición y responde con un
    // 302 hacia el resultado: no hace falta seguirlo.
    await fetch(dest.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildSheetPayload(report, fingerprint, veces, dest.secret)),
      redirect: 'manual',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Silencioso a propósito: ver el encabezado.
  }
}

/** Solo para pruebas. */
export function resetErrorSheetThrottle(): void {
  recent.clear();
  hourStart = 0;
  hourCount = 0;
}
