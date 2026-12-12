'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CheckCircle2, Keyboard, RefreshCw, ShieldAlert, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CameraError, openCamera, type CameraHandle } from '@/lib/warehouse-mobile/client/camera';
import { createQrScanner, type QrScanner } from '@/lib/ticketing/client/qr-scanner';
import { DOOR_OUTCOME_TEXT, shouldSubmitScan, type DoorCheckInResult } from '@/lib/ticketing/door';
import { doorCheckInAction, doorCountersAction, listProjectsForSelectAction } from '@/modules/ticketing/actions/ticketing.actions';
import type { ProjectSelectOption } from '@/modules/ticketing/services/ticketing.service';

const SCAN_INTERVAL_MS = 250;
const EVENT_KEY = 'aether-puerta-event:v1';

const TONE_CLASS = {
  success: 'border-success/40 bg-success-soft text-success',
  warning: 'border-warning/40 bg-warning-soft text-warning',
  danger: 'border-destructive/40 bg-destructive/10 text-destructive',
} as const;

function vibrateFor(tone: 'success' | 'warning' | 'danger') {
  navigator.vibrate?.(tone === 'success' ? 80 : [120, 80, 120]);
}

/**
 * Pantalla de la puerta: elige el evento, apunta la cámara al QR de la entrada
 * y se ve al instante si pasa. La decisión la toma SIEMPRE el servidor
 * (`doorCheckInAction`, atómica: dos lectores no admiten dos veces la misma
 * entrada). Sin cámara, el código se puede escribir a mano.
 */
export default function DoorScanner() {
  const [events, setEvents] = useState<ProjectSelectOption[] | null>(null);
  const [eventId, setEventId] = useState<string>('');
  const [counters, setCounters] = useState<{ checkedIn: number; confirmed: number } | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraProblem, setCameraProblem] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DoorCheckInResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const busyRef = useRef(false);
  const lastScan = useRef<{ code: string; at: number } | null>(null);
  const eventRef = useRef('');
  useEffect(() => { eventRef.current = eventId; }, [eventId]);

  useEffect(() => {
    void listProjectsForSelectAction().then((res) => {
      if (!res.success) { setError(res.error); setEvents([]); return; }
      setEvents(res.data);
      let saved = '';
      try { saved = window.localStorage.getItem(EVENT_KEY) ?? ''; } catch { /* sin almacenamiento */ }
      if (saved && res.data.some((event) => event.id === saved)) setEventId(saved);
      else if (res.data.length === 1) setEventId(res.data[0]!.id);
    }).catch(() => { setError('No se pudieron cargar los eventos. Revisa la conexión.'); setEvents([]); });
  }, []);

  const refreshCounters = useCallback(async (id: string) => {
    if (!id) { setCounters(null); return; }
    const res = await doorCountersAction(id).catch(() => null);
    if (res?.success) setCounters(res.data);
  }, []);

  useEffect(() => {
    void refreshCounters(eventId);
    if (!eventId) return;
    try { window.localStorage.setItem(EVENT_KEY, eventId); } catch { /* sin almacenamiento */ }
    // Otras puertas también registran ingresos: el contador se refresca solo.
    const timer = window.setInterval(() => { if (!document.hidden) void refreshCounters(eventId); }, 15_000);
    return () => window.clearInterval(timer);
  }, [eventId, refreshCounters]);

  const submit = useCallback(async (raw: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await doorCheckInAction(raw, eventRef.current || null);
      if (!res.success) { setError(res.error); setResult(null); return; }
      setError(null);
      setResult(res.data);
      vibrateFor(DOOR_OUTCOME_TEXT[res.data.outcome].tone);
      if (res.data.outcome === 'ADMITTED') void refreshCounters(eventRef.current);
    } catch {
      setError('No se pudo validar la entrada: sin conexión. No la dejes pasar hasta poder validarla.');
      setResult(null);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [refreshCounters]);

  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;
    let handle: CameraHandle | null = null;
    let scanner: QrScanner | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      try {
        handle = await openCamera();
        if (cancelled) { handle.stop(); return; }
        const element = video.current;
        if (!element) return;
        element.srcObject = handle.stream;
        await element.play().catch(() => undefined);
        scanner = await createQrScanner();
        const tick = async () => {
          if (cancelled) return;
          if (!document.hidden && scanner && !busyRef.current) {
            const code = await scanner.scan(element).catch(() => null);
            const now = Date.now();
            if (code && shouldSubmitScan(code, lastScan.current, now)) {
              lastScan.current = { code, at: now };
              void submit(code);
            }
          }
          timer = setTimeout(tick, SCAN_INTERVAL_MS);
        };
        void tick();
      } catch (problem) {
        if (cancelled) return;
        setCameraProblem(problem instanceof CameraError ? problem.message : 'No se pudo abrir la cámara.');
        setCameraOn(false);
      }
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      scanner?.dispose();
      handle?.stop();
    };
  }, [cameraOn, submit]);

  const text = result ? DOOR_OUTCOME_TEXT[result.outcome] : null;
  const Icon = text?.tone === 'success' ? CheckCircle2 : text?.tone === 'warning' ? TriangleAlert : ShieldAlert;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Control de acceso</h1>
        <p className="text-sm text-muted-foreground">Escanea el QR de cada entrada. Solo pasan las entradas pagadas que no se han usado.</p>
      </div>

      <div className="space-y-2 rounded-2xl border border-border bg-card p-4 shadow-card">
        <Label htmlFor="puerta-evento">Evento de esta puerta</Label>
        <select
          id="puerta-evento"
          className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base"
          value={eventId}
          disabled={events === null}
          onChange={(event) => { setEventId(event.target.value); setResult(null); }}
        >
          <option value="">{events === null ? 'Cargando eventos…' : 'Cualquier evento de la empresa'}</option>
          {(events ?? []).map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
        </select>
        {counters && (
          <p className="text-sm text-muted-foreground" aria-live="polite" data-testid="puerta-contador">
            Ingresaron <strong className="text-foreground tabular-nums">{counters.checkedIn}</strong> de <span className="tabular-nums">{counters.confirmed}</span> personas con entrada pagada.
          </p>
        )}
      </div>

      {result && text && (
        <section aria-live="assertive" className={`rounded-3xl border-2 p-5 ${TONE_CLASS[text.tone]}`} data-testid="puerta-resultado">
          <div className="flex items-center gap-3">
            <Icon className="size-10 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-2xl font-bold">{text.title}</p>
              <p className="text-sm">{text.detail}</p>
            </div>
          </div>
          {result.buyerName && (
            <dl className="mt-4 space-y-1 text-sm text-foreground">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">A nombre de</dt><dd className="text-right font-medium [overflow-wrap:anywhere]">{result.buyerName}</dd></div>
              {result.ticketTypeName && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Entrada</dt><dd className="text-right">{result.ticketTypeName}{result.quantity && result.quantity > 1 ? ` · ${result.quantity} personas` : ''}</dd></div>}
              {result.eventName && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Evento</dt><dd className="text-right [overflow-wrap:anywhere]">{result.eventName}</dd></div>}
              {result.checkedInAt && result.outcome === 'ALREADY_USED' && (
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Ingresó a las</dt><dd className="text-right tabular-nums">{new Date(result.checkedInAt).toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false })}</dd></div>
              )}
            </dl>
          )}
        </section>
      )}
      {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {cameraOn ? (
          <div className="relative aspect-square bg-black">
            <video ref={video} playsInline muted className="size-full object-cover" aria-label="Cámara para leer el QR de la entrada" />
            <div className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-white/80" aria-hidden="true" />
            {busy && <p className="absolute inset-x-0 bottom-3 text-center text-sm font-medium text-white">Validando…</p>}
          </div>
        ) : (
          <div className="p-6 text-center">
            <Camera className="mx-auto size-10 text-muted-foreground/60" aria-hidden="true" />
            <p className="mt-2 text-sm text-muted-foreground">{cameraProblem ?? 'Abre la cámara y apunta al QR de la entrada.'}</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2 border-t border-border p-3">
          <Button type="button" className="h-12 flex-1" variant={cameraOn ? 'outline' : 'default'} onClick={() => { setCameraProblem(null); setCameraOn((on) => !on); }}>
            {cameraOn ? <><CameraOff className="mr-2 size-4" aria-hidden="true" />Cerrar cámara</> : <><Camera className="mr-2 size-4" aria-hidden="true" />Abrir cámara</>}
          </Button>
          {result && (
            <Button type="button" variant="ghost" className="h-12" onClick={() => { setResult(null); lastScan.current = null; }}>
              <RefreshCw className="mr-2 size-4" aria-hidden="true" />Siguiente
            </Button>
          )}
        </div>
      </div>

      <form
        className="space-y-2 rounded-2xl border border-border bg-card p-4 shadow-card"
        onSubmit={(event) => { event.preventDefault(); if (manual.trim()) { void submit(manual); setManual(''); } }}
      >
        <Label htmlFor="puerta-codigo" className="flex items-center gap-2"><Keyboard className="size-4" aria-hidden="true" /> Escribir el código</Label>
        <div className="flex gap-2">
          <Input id="puerta-codigo" autoComplete="off" className="h-11" placeholder="Código de la entrada" value={manual} onChange={(event) => setManual(event.target.value)} />
          <Button type="submit" className="h-11" disabled={busy || !manual.trim()}>Validar</Button>
        </div>
      </form>
    </div>
  );
}
