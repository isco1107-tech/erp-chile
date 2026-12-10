'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Pause, Play, Printer, Square, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Tone } from '@/components/ui/tone';
import { nativeSelectClass, textareaClass } from '@/components/ui/field-classes';
import { useConfirm } from '@/components/ui/confirm-provider';
import {
  advanceBoardSessionAction,
  getBoardOverviewAction,
  getBoardSessionAction,
  startBoardSessionAction,
  stopBoardSessionAction,
  type BoardOverview,
} from '@/modules/agents/actions/board.actions';
import { approveAgentTaskAction, rejectAgentTaskAction } from '@/modules/agents/actions/agent-tasks.actions';
import type { BoardSessionView } from '@/modules/agents/board/board.service';
import { DEFAULT_BOARD_ROUNDS, MAX_BOARD_ROUNDS, MIN_BOARD_ROUNDS } from '@/modules/agents/board/core';

const STATUS: Record<string, { label: string; tone: Tone }> = {
  RUNNING: { label: 'En curso', tone: 'warning' },
  COMPLETED: { label: 'Con acta', tone: 'success' },
  STOPPED: { label: 'Detenida', tone: 'neutral' },
};

const TASK_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Por aprobar', tone: 'warning' },
  DONE: { label: 'Aprobado', tone: 'success' },
  APPROVED: { label: 'Aprobado', tone: 'success' },
  REJECTED: { label: 'Descartado', tone: 'neutral' },
};

const dateTime = (value: Date | string) => new Date(value).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short' });

function roundLabel(round: number, rounds: number): string {
  if (round === 0) return 'Apertura';
  if (round > rounds) return 'Acta';
  return `Ronda ${round}`;
}

/**
 * Directorio IA: convocar, ver la conversación turno a turno y leer el acta.
 * Cada turno es una Server Action corta (una intervención); mientras la sesión
 * sigue, la pantalla pide el siguiente. «Pausar» deja de pedir turnos (la
 * sesión queda en curso) y «Detener» la cierra sin acta.
 */
export default function BoardClient() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const confirm = useConfirm();
  const selectedId = params.get('sesion');

  const [overview, setOverview] = useState<BoardOverview | null>(null);
  const [view, setView] = useState<BoardSessionView | null>(null);
  const [topic, setTopic] = useState('');
  const [rounds, setRounds] = useState(DEFAULT_BOARD_ROUNDS);
  const [starting, setStarting] = useState(false);
  const [autoRun, setAutoRun] = useState(false);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  // Sube al terminar cada turno: vuelve a correr el bucle aunque la vista no cambie.
  const [tick, setTick] = useState(0);
  const looping = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadOverview = useCallback(async () => {
    const result = await getBoardOverviewAction();
    if (result.success) setOverview(result.data);
    else toast.error(result.error);
  }, []);

  const loadSession = useCallback(async (id: string) => {
    const result = await getBoardSessionAction(id);
    if (result.success) setView(result.data);
    else toast.error(result.error);
    return result.success ? result.data : null;
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!selectedId) {
      setView(null);
      setAutoRun(false);
      return;
    }
    void loadSession(selectedId).then((loaded) => {
      // Una sesión en curso sigue sola al abrirla, si la persona puede convocar.
      if (loaded?.status === 'RUNNING' && overview?.canConvene) setAutoRun(true);
    });
    // `overview` se lee solo para decidir el arranque; no debe recargar la sesión.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, loadSession]);

  // Bucle de turnos: uno a la vez, mientras la sesión siga y nadie la pause.
  useEffect(() => {
    if (!autoRun || !view || view.status !== 'RUNNING' || looping.current) return;
    looping.current = true;
    const id = view.id;
    void (async () => {
      try {
        const result = await advanceBoardSessionAction(id);
        if (!mounted.current) return;
        if (!result.success) {
          toast.error(result.error);
          setAutoRun(false);
        } else if (!result.data.advanced && result.data.status === 'RUNNING') {
          // Otro pedido está haciendo este turno: se espera y se vuelve a mirar.
          await new Promise((resolve) => setTimeout(resolve, 4_000));
        }
        const fresh = await loadSession(id);
        if (fresh && fresh.status !== 'RUNNING') {
          setAutoRun(false);
          void loadOverview();
        }
      } catch {
        if (mounted.current) {
          toast.error('Se perdió la conexión. Presiona «Continuar» para seguir con la sesión.');
          setAutoRun(false);
        }
      } finally {
        looping.current = false;
        if (mounted.current) setTick((value) => value + 1);
      }
    })();
  }, [autoRun, view, tick, loadSession, loadOverview]);

  function open(id: string | null) {
    const next = new URLSearchParams(params.toString());
    if (id) next.set('sesion', id);
    else next.delete('sesion');
    router.push(next.size > 0 ? `${pathname}?${next.toString()}` : pathname);
  }

  async function convene() {
    setStarting(true);
    try {
      const result = await startBoardSessionAction({ topic, rounds });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success('Directorio convocado: el gerente general abre la sesión.');
      setTopic('');
      setAutoRun(true);
      open(result.data.id);
      void loadOverview();
    } finally {
      setStarting(false);
    }
  }

  async function stop() {
    if (!view) return;
    const ok = await confirm({
      title: '¿Detener la sesión?',
      description: 'No se pedirán más intervenciones ni se escribirá el acta. Si ya intervino alguien, cuenta para el cupo del mes.',
      confirmLabel: 'Detener sesión',
    });
    if (!ok) return;
    setAutoRun(false);
    const result = await stopBoardSessionAction(view.id);
    if (!result.success) toast.error(result.error);
    await loadSession(view.id);
    void loadOverview();
  }

  async function decide(taskId: string, approve: boolean) {
    if (!view) return;
    setBusyTask(taskId);
    const result = approve ? await approveAgentTaskAction(taskId) : await rejectAgentTaskAction(taskId);
    if (!result.success) toast.error(result.error);
    else toast.success(approve ? 'Acuerdo aprobado' : 'Acuerdo descartado');
    setBusyTask(null);
    await loadSession(view.id);
  }

  if (!overview) return <p className="text-sm text-muted-foreground" role="status">Cargando el directorio…</p>;

  const quotaLeft = Math.max(0, overview.quota.limit - overview.quota.used);
  const canStart = overview.canConvene && overview.members.length >= 2 && quotaLeft > 0 && topic.trim().length >= 10 && !starting;

  if (view) {
    const turnsDone = view.messages.length;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Button type="button" variant="ghost" size="sm" onClick={() => open(null)}>← Todas las sesiones</Button>
          <div className="flex flex-wrap gap-2">
            {view.status === 'RUNNING' && overview.canConvene && (
              <>
                {autoRun ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setAutoRun(false)}>
                    <Pause className="mr-1.5 size-4" aria-hidden="true" /> Pausar
                  </Button>
                ) : (
                  <Button type="button" size="sm" onClick={() => setAutoRun(true)}>
                    <Play className="mr-1.5 size-4" aria-hidden="true" /> Continuar
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={() => void stop()}>
                  <Square className="mr-1.5 size-4" aria-hidden="true" /> Detener sesión
                </Button>
              </>
            )}
            {view.status === 'COMPLETED' && (
              <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 size-4" aria-hidden="true" /> Imprimir acta
              </Button>
            )}
          </div>
        </div>

        <section className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Tema</p>
              <p className="mt-1 text-base font-medium [overflow-wrap:anywhere]">{view.topic}</p>
            </div>
            <StatusBadge tone={STATUS[view.status]?.tone ?? 'neutral'}>{STATUS[view.status]?.label ?? view.status}</StatusBadge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {view.members.map((member) => member.label).join(' · ')} · {view.rounds} {view.rounds === 1 ? 'ronda' : 'rondas'} · convocado {dateTime(view.createdAt)} · {turnsDone} de {view.totalTurns} intervenciones
          </p>
          {view.lastError && view.status === 'RUNNING' && !autoRun && (
            <p role="alert" className="mt-2 text-sm text-danger">Último turno sin respuesta: {view.lastError}. Presiona «Continuar» para reintentarlo.</p>
          )}
        </section>

        <ol className="space-y-3" aria-label="Conversación del directorio">
          {/* El turno del acta guarda su resumen: con el acta a la vista no se repite. */}
          {view.messages.filter((message) => !(view.minutes && message.round > view.rounds)).map((message) => (
            <li key={message.turn} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold">{message.label}</p>
                <p className="text-xs text-muted-foreground">{roundLabel(message.round, view.rounds)}</p>
              </div>
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{message.content}</p>
            </li>
          ))}
          {view.status === 'RUNNING' && view.speaking && (
            <li className="flex items-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground print:hidden" role="status">
              {autoRun ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
              {autoRun ? `${view.speaking.label} está tomando la palabra…` : `Pausada: le toca a ${view.speaking.label}.`}
            </li>
          )}
        </ol>

        {view.minutes && (
          <section className="space-y-4 rounded-xl border border-border bg-card p-4" aria-labelledby="board-minutes">
            <h2 id="board-minutes" className="text-lg font-semibold">Acta</h2>
            <p className="text-sm leading-relaxed whitespace-pre-line">{view.minutes.summary}</p>
            <div>
              <h3 className="text-sm font-semibold">Acuerdos por aprobar</h3>
              <p className="text-xs text-muted-foreground">Aprobar deja constancia de que la empresa lo hará; no ejecuta nada en el sistema. También quedan en Agentes.</p>
              <ul className="mt-2 space-y-2">
                {view.minutes.agreements.map((agreement, index) => {
                  const task = view.agreementTasks.find((candidate) => candidate.index === index);
                  const status = task ? TASK_STATUS[task.status] : null;
                  return (
                    <li key={`${agreement.title}-${index}`} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-sm font-medium">{agreement.title}</p>
                        {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{agreement.detail}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Responsable: {view.members.find((member) => member.key === agreement.owner)?.label ?? agreement.owner}
                        {agreement.dueInDays ? ` · plazo sugerido: ${agreement.dueInDays} días` : ''}
                      </p>
                      {task?.status === 'PENDING' && overview.canConvene && (
                        <div className="mt-2 flex gap-2 print:hidden">
                          <Button type="button" size="sm" disabled={busyTask === task.id} onClick={() => void decide(task.id, true)}>Aprobar</Button>
                          <Button type="button" size="sm" variant="outline" disabled={busyTask === task.id} onClick={() => void decide(task.id, false)}>Descartar</Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            {view.minutes.disagreements.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">Sin acuerdo</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{view.minutes.disagreements.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            )}
            {view.minutes.risks.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold">Riesgos a vigilar</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{view.minutes.risks.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Acta generada con IA a partir de los datos de la empresa al {dateTime(view.createdAt)}. Revisa las cifras antes de decidir.
            </p>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {overview.canConvene && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="board-new">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="board-new" className="text-base font-semibold">Convocar al directorio</h2>
            <p className="text-xs text-muted-foreground">Sesiones este mes: {overview.quota.used} de {overview.quota.limit}</p>
          </div>
          {overview.members.length < 2 ? (
            <p className="text-sm text-muted-foreground">El directorio necesita al menos un gerente de área: activa Ventas, Tesorería o Inventario.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Se sientan: {overview.members.map((member) => member.label).join(', ')}.</p>
              <div className="space-y-1">
                <Label htmlFor="board-topic">Tema a discutir</Label>
                <textarea
                  id="board-topic"
                  rows={3}
                  maxLength={1500}
                  className={textareaClass}
                  placeholder="Por ejemplo: ¿cómo bajamos las mermas de la verdulería sin quedarnos sin stock el fin de semana?"
                  value={topic}
                  disabled={starting}
                  onChange={(event) => setTopic(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">No escribas nombres ni datos personales de clientes o trabajadores.</p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="board-rounds">Rondas de discusión</Label>
                  <select id="board-rounds" className={nativeSelectClass} value={rounds} disabled={starting} onChange={(event) => setRounds(Number(event.target.value))}>
                    {Array.from({ length: MAX_BOARD_ROUNDS - MIN_BOARD_ROUNDS + 1 }, (_, i) => MIN_BOARD_ROUNDS + i).map((value) => (
                      <option key={value} value={value}>{value} {value === 1 ? 'ronda' : 'rondas'}</option>
                    ))}
                  </select>
                </div>
                <Button type="button" disabled={!canStart} onClick={() => void convene()}>
                  <Users className="mr-1.5 size-4" aria-hidden="true" /> {starting ? 'Reuniendo antecedentes…' : 'Convocar al directorio'}
                </Button>
              </div>
              {quotaLeft === 0 && <p className="text-sm text-warning">Se usó el cupo del mes. Se renueva el día 1.</p>}
            </>
          )}
          {!overview.paidModel && (
            <p className="rounded-lg bg-warning-soft p-3 text-xs text-warning">
              El directorio usa la IA compartida de los agentes. En un plan gratuito, el proveedor puede usar lo enviado para mejorar sus productos; con una clave de pago de Gemini configurada para el directorio, no.
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="board-history" className="space-y-2">
        <h2 id="board-history" className="text-base font-semibold">Sesiones</h2>
        {overview.sessions.length === 0 ? (
          <EmptyState title="Todavía no hay sesiones" description="Plantea un tema y convoca al directorio para ver cómo lo discuten tus gerentes." />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {overview.sessions.map((session) => (
              <li key={session.id}>
                <button type="button" onClick={() => open(session.id)} className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{session.topic}</span>
                    <span className="text-xs text-muted-foreground">{dateTime(session.createdAt)} · {session.messageCount} intervenciones</span>
                  </span>
                  <StatusBadge tone={STATUS[session.status]?.tone ?? 'neutral'}>{STATUS[session.status]?.label ?? session.status}</StatusBadge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
