'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronUp, MapPin, RefreshCw, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import AttendanceSheet from '@/components/academy/AttendanceSheet';
import { todayIso } from '@/components/academy/shared';
import { addDays } from '@/lib/academy/calendar';
import { aulaDayLabel, groupSessionsByDay } from '@/lib/academy/aula';
import { getCalendarAction } from '@/modules/academy/actions/academy-class.actions';
import type { SessionRow } from '@/modules/academy/services/academy-calendar.service';

/** Días hacia adelante que muestra «Próximas clases». */
const UPCOMING_DAYS = 6;

/**
 * Clases de hoy y de los próximos días. Cada clase de hoy (o de un día ya
 * pasado) se abre para pasar lista con la MISMA lista del panel
 * (`AttendanceSheet`), que trae el QR de asistencia de la clase de hoy.
 * «Hoy» es el del navegador, como en el calendario del panel.
 */
export default function AulaToday({ canWrite }: { canWrite: boolean }) {
  const [today, setToday] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async (day: string) => {
    setLoading(true);
    try {
      const result = await getCalendarAction({ from: day, to: addDays(day, UPCOMING_DAYS) });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setError(null);
      setSessions(result.data);
    } catch {
      setError('No se pudieron cargar las clases. Revisa la conexión e intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const day = todayIso();
    setToday(day);
    void load(day);
  }, [load]);

  if (!today || (sessions === null && !error)) {
    return <p className="py-12 text-center text-muted-foreground">Cargando las clases…</p>;
  }

  const days = groupSessionsByDay(sessions ?? []);
  const todaySessions = days.find((day) => day.date === today)?.sessions ?? [];
  const upcoming = days.filter((day) => day.date !== today);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Clases de hoy</h1>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{aulaDayLabel(today, today)}</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void load(today)} disabled={loading}>
          <RefreshCw className={`mr-1.5 size-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Actualizar
        </Button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {todaySessions.length === 0 ? (
        <EmptyState icon={<CalendarDays className="size-10 text-muted-foreground/60" aria-hidden="true" />} title="No hay clases hoy" description="Las clases se agendan en el ERP: Academia → Calendario." />
      ) : (
        <ul className="space-y-3">
          {todaySessions.map((session) => (
            <li key={session.id}>
              <SessionCard session={session} open={openId === session.id} onToggle={() => setOpenId((id) => (id === session.id ? null : session.id))}>
                <AttendanceSheet
                  groupId={session.groupId}
                  groupName={session.groupName}
                  date={session.date}
                  canWrite={canWrite}
                  lockedReason={session.isCancelled ? 'Esta clase está cancelada: no se pasa lista.' : canWrite ? undefined : 'Tu usuario puede ver la lista, pero no marcar asistencia.'}
                  onSaved={() => void load(today)}
                />
              </SessionCard>
            </li>
          ))}
        </ul>
      )}

      {upcoming.length > 0 && (
        <section aria-labelledby="aula-proximas" className="space-y-3">
          <h2 id="aula-proximas" className="text-lg font-semibold">Próximas clases</h2>
          {upcoming.map((day) => (
            <div key={day.date} className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground first-letter:uppercase">{aulaDayLabel(day.date, today)}</h3>
              <ul className="space-y-2">
                {day.sessions.map((session) => (
                  <li key={session.id}><SessionCard session={session} /></li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function SessionCard({ session, open, onToggle, children }: { session: SessionRow; open?: boolean; onToggle?: () => void; children?: React.ReactNode }) {
  const summary = (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-semibold">
          <span className="tabular-nums">{session.startTime}–{session.endTime}</span> · {session.groupName}
          {session.isCancelled && <span className="ml-2 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Cancelada</span>}
        </p>
        {session.title && <p className="text-sm">{session.title}</p>}
        {session.location && <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5" aria-hidden="true" />{session.location}</p>}
      </div>
      <p className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
        <Users className="size-4" aria-hidden="true" />
        {session.marked > 0 ? `${session.present} de ${session.expected} presentes` : `${session.expected} ${session.expected === 1 ? 'alumna' : 'alumnas'}`}
      </p>
    </div>
  );
  if (!onToggle) return <div className="rounded-2xl border border-border bg-card p-4 shadow-card">{summary}</div>;
  return (
    <div className="rounded-2xl border border-border bg-card shadow-card">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-14 w-full items-center gap-3 rounded-2xl p-4 focus-visible:outline-2 focus-visible:outline-ring">
        {summary}
        {open ? <ChevronUp className="size-5 shrink-0" aria-hidden="true" /> : <ChevronDown className="size-5 shrink-0" aria-hidden="true" />}
        <span className="sr-only">{open ? 'Cerrar la lista' : 'Pasar lista'}</span>
      </button>
      {open && <div className="border-t border-border p-3 sm:p-4">{children}</div>}
    </div>
  );
}
