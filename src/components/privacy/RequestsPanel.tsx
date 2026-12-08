'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useConfirm } from '@/components/ui/confirm-provider';
import { REQUEST_STATUS_LABELS, REQUEST_TYPES, REQUEST_TYPE_DESCRIPTIONS, REQUEST_TYPE_LABELS } from '@/lib/privacy/constants';
import { deadlineState, effectiveDueDate, maxExtensionDate, type DeadlineState } from '@/lib/privacy/deadlines';
import {
  createManualRequestAction,
  extendDataSubjectRequestAction,
  regeneratePrivacyPortalAction,
  releaseDataSubjectBlockAction,
  respondToDataSubjectRequestAction,
  sharePrivacyPortalAction,
  updateDataSubjectRequestAction,
} from '@/modules/data-protection/actions/data-protection.actions';
import { AGENCY_COMPLAINT_BUSINESS_DAYS, DENIAL_CAUSES, DENIAL_CAUSE_KEYS, REPRESENTATION_BASES, type DenialCause, type RepresentationBasis, type ResponseKind } from '@/lib/privacy/response';
import type { DataSubjectBlock, DataSubjectRequest, DataSubjectRequestType } from '@prisma/client';

export type RequestRow = DataSubjectRequest & { deadline: DeadlineState };

/** Lo que la búsqueda necesita de una solicitud: a quién buscar y si ya se puede entregar una copia. */
export interface SearchSeed {
  email: string;
  rut: string;
  requestId: string;
  identityVerified: boolean;
  canExport: boolean;
}

interface Props {
  initialRequests: RequestRow[];
  initialBlocks: DataSubjectBlock[];
  initialPortalUrl: string | null;
  onSearchPerson: (seed: SearchSeed) => void;
}

const dateLabel = (date: Date | string) => new Date(date).toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short', year: 'numeric' });
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** ¿Esta persona ya tuvo una respuesta de acceso en los últimos 3 meses (distinta de esta solicitud)? */
function usedFreeAccess(all: RequestRow[], current: RequestRow): boolean {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 3);
  return all.some(
    (other) => other.id !== current.id && other.type === 'ACCESS' && other.status === 'RESOLVED' && other.requesterEmail.toLowerCase() === current.requesterEmail.toLowerCase() && other.resolvedAt && new Date(other.resolvedAt) >= since
  );
}

function DeadlineBadge({ deadline }: { deadline: DeadlineState }) {
  switch (deadline.kind) {
    case 'CLOSED':
      return <StatusBadge tone="neutral">Cerrada</StatusBadge>;
    case 'OVERDUE':
      return <StatusBadge tone="danger">Vencida hace {deadline.daysOverdue} {deadline.daysOverdue === 1 ? 'día' : 'días'}</StatusBadge>;
    case 'DUE_SOON':
      return <StatusBadge tone="warning">Vence en {deadline.daysLeft} {deadline.daysLeft === 1 ? 'día' : 'días'}</StatusBadge>;
    default:
      return <StatusBadge tone="success">{deadline.daysLeft} días de plazo</StatusBadge>;
  }
}

export default function RequestsPanel({ initialRequests, initialBlocks, initialPortalUrl, onSearchPerson }: Props) {
  const confirm = useConfirm();
  const [requests, setRequests] = useState(initialRequests);
  const [portalUrl, setPortalUrl] = useState(initialPortalUrl);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);

  const [manual, setManual] = useState({ type: 'ACCESS' as DataSubjectRequestType, requesterName: '', requesterEmail: '', requesterRut: '', details: '', receivedAt: '' });
  const [note, setNote] = useState<Record<string, string>>({});
  const [extension, setExtension] = useState<Record<string, { until: string; reason: string }>>({});
  const [response, setResponse] = useState<Record<string, { kind: ResponseKind; message: string; cause: DenialCause | '' }>>({});

  const replace = (updated: RequestRow) => setRequests((current) => current.map((r) => (r.id === updated.id ? updated : r)));

  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  }

  const share = () =>
    run(async () => {
      const result = await sharePrivacyPortalAction();
      if (!result.success) return void toast.error(result.error);
      setPortalUrl(result.data);
    });

  const regenerate = async () => {
    if (!(await confirm('El enlace anterior dejará de funcionar. Si ya lo publicaste en tu sitio o en una política, tendrás que actualizarlo. ¿Regenerar?'))) return;
    await run(async () => {
      const result = await regeneratePrivacyPortalAction();
      if (!result.success) return void toast.error(result.error);
      setPortalUrl(result.data);
      toast.success(result.message ?? 'Enlace regenerado');
    });
  };

  const release = async (block: DataSubjectBlock) => {
    if (!(await confirm(`Se volverá a poder usar los datos de ${block.email}: correos, automatizaciones y asistente. ¿Levantar el bloqueo?`))) return;
    await run(async () => {
      const result = await releaseDataSubjectBlockAction(block.id);
      if (!result.success) return void toast.error(result.error);
      setBlocks((current) => current.filter((b) => b.id !== block.id));
      toast.success(result.message ?? 'Bloqueo levantado');
    });
  };

  const respond = async (r: RequestRow) => {
    const draft = response[r.id] ?? { kind: 'FULFILLED' as ResponseKind, message: '', cause: '' as const };
    const warning =
      draft.kind === 'DENIED'
        ? `Se enviará la denegación a ${r.requesterEmail}, con la causal y el aviso de reclamo ante la Agencia, y la solicitud quedará rechazada. ¿Enviar?`
        : `Se enviará la respuesta a ${r.requesterEmail} y la solicitud quedará resuelta. ¿Enviar?`;
    if (!(await confirm(warning))) return;
    await run(async () => {
      const result = await respondToDataSubjectRequestAction(r.id, { kind: draft.kind, message: draft.message, cause: draft.kind === 'DENIED' && draft.cause ? draft.cause : undefined });
      if (!result.success) return void toast.error(result.error);
      replace(result.data as RequestRow);
      toast.success(result.message ?? 'Respuesta enviada');
    });
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar. Selecciona el texto manualmente.');
    }
  };

  const createManual = () =>
    run(async () => {
      const result = await createManualRequestAction({
        type: manual.type,
        requesterName: manual.requesterName,
        requesterEmail: manual.requesterEmail,
        ...(manual.requesterRut.trim() ? { requesterRut: manual.requesterRut } : {}),
        ...(manual.details.trim() ? { details: manual.details } : {}),
        ...(manual.receivedAt ? { receivedAt: manual.receivedAt } : {}),
      });
      if (!result.success) return void toast.error(result.error);
      const row: RequestRow = { ...result.data, deadline: deadlineState(result.data) };
      setRequests((current) => [row, ...current]);
      setManual({ type: 'ACCESS', requesterName: '', requesterEmail: '', requesterRut: '', details: '', receivedAt: '' });
      setShowManual(false);
      toast.success(result.message ?? 'Registrada');
    });

  const update = (request: RequestRow, input: { status: RequestRow['status']; identityVerified?: boolean }) =>
    run(async () => {
      const result = await updateDataSubjectRequestAction(request.id, { ...input, resolutionNote: note[request.id] ?? request.resolutionNote ?? undefined });
      if (!result.success) return void toast.error(result.error);
      replace(result.data as RequestRow);
      toast.success(result.message ?? 'Actualizada');
    });

  const extend = (request: RequestRow) =>
    run(async () => {
      const draft = extension[request.id];
      if (!draft?.until) return void toast.error('Elige hasta qué fecha prorrogas');
      const result = await extendDataSubjectRequestAction(request.id, { extendedUntil: draft.until, reason: draft.reason });
      if (!result.success) return void toast.error(result.error);
      replace(result.data as RequestRow);
      toast.success(result.message ?? 'Plazo prorrogado');
    });

  const open = requests.filter((r) => r.status === 'RECEIVED' || r.status === 'IN_PROGRESS');
  const overdue = open.filter((r) => r.deadline.kind === 'OVERDUE').length;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-sm font-semibold">Formulario público para tus titulares</h3>
        <p className="mt-1 max-w-3xl text-xs text-muted-foreground">
          Las personas cuyos datos tratas (candidatas, clientes, compradores, trabajadores) pueden pedirte acceso, rectificación, supresión, oposición,
          portabilidad o bloqueo. Publica este enlace en tu política de privacidad y en tu sitio. Cada solicitud queda registrada con su plazo legal.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {portalUrl ? (
            <>
              <code className="min-w-0 max-w-full flex-1 truncate rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs">{portalUrl}</code>
              <Button type="button" size="sm" variant="outline" onClick={() => copy(portalUrl)}><Copy className="size-3.5" /> Copiar</Button>
              <a href={portalUrl} target="_blank" rel="noopener" className={buttonVariants({ size: 'sm', variant: 'ghost' })}><ExternalLink className="size-3.5" /> Abrir</a>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={regenerate}><RefreshCw className="size-3.5" /> Regenerar</Button>
            </>
          ) : (
            <Button type="button" size="sm" disabled={busy} onClick={share}>Generar enlace del formulario</Button>
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone={open.length ? 'info' : 'neutral'}>{open.length} abiertas</StatusBadge>
          <StatusBadge tone={overdue ? 'danger' : 'success'}>{overdue} vencidas</StatusBadge>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => setShowManual((v) => !v)}>
          {showManual ? 'Cancelar' : 'Registrar solicitud recibida por otro medio'}
        </Button>
      </div>

      {showManual && (
        <section className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="manualType">Derecho que ejerce</Label>
            <select id="manualType" className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" value={manual.type} onChange={(e) => setManual({ ...manual, type: e.target.value as DataSubjectRequestType })}>
              {REQUEST_TYPES.map((type) => <option key={type} value={type}>{REQUEST_TYPE_LABELS[type]} — {REQUEST_TYPE_DESCRIPTIONS[type]}</option>)}
            </select>
          </div>
          <div><Label htmlFor="manualName">Nombre</Label><Input id="manualName" value={manual.requesterName} onChange={(e) => setManual({ ...manual, requesterName: e.target.value })} /></div>
          <div><Label htmlFor="manualEmail">Correo</Label><Input id="manualEmail" type="email" value={manual.requesterEmail} onChange={(e) => setManual({ ...manual, requesterEmail: e.target.value })} /></div>
          <div><Label htmlFor="manualRut">RUT (opcional)</Label><Input id="manualRut" value={manual.requesterRut} onChange={(e) => setManual({ ...manual, requesterRut: e.target.value })} /></div>
          <div><Label htmlFor="manualReceived">Fecha en que la recibiste (opcional)</Label><Input id="manualReceived" type="date" max={isoDay(new Date())} value={manual.receivedAt} onChange={(e) => setManual({ ...manual, receivedAt: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="manualDetails">Detalle (opcional)</Label><Input id="manualDetails" value={manual.details} onChange={(e) => setManual({ ...manual, details: e.target.value })} /></div>
          <div className="sm:col-span-2"><Button type="button" size="sm" disabled={busy || !manual.requesterName.trim() || !manual.requesterEmail.trim()} onClick={createManual}>Registrar solicitud</Button></div>
        </section>
      )}

      {blocks.length > 0 && (
        <div className="rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm">
          <p className="font-medium">Datos bloqueados temporalmente ({blocks.length})</p>
          <p className="mt-1 text-xs text-muted-foreground">Mientras dure el bloqueo no se envían correos no transaccionales a estas personas desde las automatizaciones. Levántalo cuando termine el reclamo o la persona lo pida.</p>
          <ul className="mt-2 space-y-1">
            {blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>{b.email} · desde {dateLabel(b.startedAt)}</span>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => release(b)}>Levantar bloqueo</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {requests.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aún no hay solicitudes. Cuando una persona use el formulario, aparecerá aquí con su plazo.</p>
      ) : (
        <ul className="space-y-2">
          {requests.map((r) => {
            const expanded = openId === r.id;
            const closed = r.status === 'RESOLVED' || r.status === 'REJECTED';
            return (
              <li key={r.id} className="rounded-xl border border-border bg-card">
                <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left" onClick={() => setOpenId(expanded ? null : r.id)} aria-expanded={expanded}>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{REQUEST_TYPE_LABELS[r.type]} · {r.requesterName}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.requesterEmail} · recibida {dateLabel(r.receivedAt)} · límite {dateLabel(effectiveDueDate(r))}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={closed ? 'neutral' : 'info'}>{REQUEST_STATUS_LABELS[r.status]}</StatusBadge>
                    <DeadlineBadge deadline={r.deadline} />
                  </span>
                </button>
                {expanded && (
                  <div className="space-y-3 border-t border-border p-3 text-sm">
                    <p className="text-muted-foreground">{REQUEST_TYPE_DESCRIPTIONS[r.type]}</p>
                    {r.details && <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-2 text-xs">{r.details}</p>}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>Origen: {r.source === 'PUBLIC_FORM' ? 'formulario público' : 'registrada por el equipo'}</span>
                      {r.requesterRutClean && <span>· RUT informado: {r.requesterRutClean}</span>}
                      {r.extendedUntil && <span>· prorrogada hasta {dateLabel(r.extendedUntil)}</span>}
                    </div>
                    {r.representativeName && (
                      <p className="rounded-lg bg-muted/40 p-2 text-xs">
                        Pide en nombre del titular: <strong>{r.representativeName}</strong>
                        {r.representationBasis && r.representationBasis in REPRESENTATION_BASES ? ` (${REPRESENTATION_BASES[r.representationBasis as RepresentationBasis]})` : ''}. Pide el poder, el certificado o el documento que lo acredite antes de verificar la identidad.
                      </p>
                    )}
                    {r.type === 'ACCESS' && !closed && usedFreeAccess(requests, r) && (
                      <p className="rounded-lg border border-warning/40 bg-warning-soft p-2 text-xs">
                        Esta persona ya recibió una respuesta de acceso en los últimos 3 meses. El acceso es gratuito una vez por trimestre: una nueva copia puede cobrarse solo por el costo directo de reproducirla (art. 10).
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => onSearchPerson({ email: r.requesterEmail, rut: r.requesterRutClean ?? '', requestId: r.id, identityVerified: Boolean(r.identityVerifiedAt), canExport: r.type === 'ACCESS' || r.type === 'PORTABILITY' })}>Buscar sus datos</Button>
                      {!closed && (
                        <label className="flex items-center gap-2 text-xs">
                          <input type="checkbox" checked={Boolean(r.identityVerifiedAt)} disabled={busy} onChange={(e) => update(r, { status: r.status, identityVerified: e.target.checked })} />
                          Identidad verificada (comprobé que quien pide es el titular o su representante)
                        </label>
                      )}
                    </div>

                    {!closed ? (
                      <>
                        <div>
                          <Label htmlFor={`note-${r.id}`}>Constancia de lo realizado (o motivo del rechazo)</Label>
                          <Input id={`note-${r.id}`} value={note[r.id] ?? r.resolutionNote ?? ''} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} placeholder="Ej.: se entregó copia de sus datos por correo el 12/11" />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {r.status === 'RECEIVED' && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => update(r, { status: 'IN_PROGRESS' })}>Marcar en curso</Button>}
                          <Button type="button" size="sm" disabled={busy} onClick={() => update(r, { status: 'RESOLVED' })}>Resolver</Button>
                          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => update(r, { status: 'REJECTED' })} className="text-destructive hover:text-destructive">Rechazar</Button>
                        </div>
                        <div className="space-y-2 rounded-lg border border-border p-2">
                          <p className="text-xs font-medium">Responder al titular por correo (queda la prueba de lo enviado)</p>
                          <div className="flex flex-wrap gap-3 text-xs">
                            <label className="flex items-center gap-1"><input type="radio" name={`kind-${r.id}`} checked={(response[r.id]?.kind ?? 'FULFILLED') === 'FULFILLED'} onChange={() => setResponse({ ...response, [r.id]: { kind: 'FULFILLED', message: response[r.id]?.message ?? '', cause: '' } })} /> Acoger / informar lo realizado</label>
                            <label className="flex items-center gap-1"><input type="radio" name={`kind-${r.id}`} checked={response[r.id]?.kind === 'DENIED'} onChange={() => setResponse({ ...response, [r.id]: { kind: 'DENIED', message: response[r.id]?.message ?? '', cause: response[r.id]?.cause ?? '' } })} /> Denegar (total o parcialmente)</label>
                          </div>
                          {response[r.id]?.kind === 'DENIED' && (
                            <div>
                              <Label htmlFor={`cause-${r.id}`}>Causal de la denegación</Label>
                              <select id={`cause-${r.id}`} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" value={response[r.id]?.cause ?? ''} onChange={(e) => setResponse({ ...response, [r.id]: { kind: 'DENIED', message: response[r.id]?.message ?? '', cause: e.target.value as DenialCause | '' } })}>
                                <option value="">Elige la causal…</option>
                                {DENIAL_CAUSE_KEYS.map((key) => <option key={key} value={key}>{DENIAL_CAUSES[key]}</option>)}
                              </select>
                              <p className="mt-1 text-xs text-muted-foreground">El correo incluirá la causal y avisará que puede reclamar ante la Agencia dentro de {AGENCY_COMPLAINT_BUSINESS_DAYS} días hábiles.</p>
                            </div>
                          )}
                          <div>
                            <Label htmlFor={`resp-${r.id}`}>Mensaje para el titular</Label>
                            <textarea id={`resp-${r.id}`} rows={4} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" value={response[r.id]?.message ?? ''} onChange={(e) => setResponse({ ...response, [r.id]: { kind: response[r.id]?.kind ?? 'FULFILLED', message: e.target.value, cause: response[r.id]?.cause ?? '' } })} placeholder="Qué se hizo, o por qué no se puede acoger. Sin datos de terceros." />
                          </div>
                          <Button type="button" size="sm" disabled={busy || (response[r.id]?.message ?? '').trim().length < 20 || (response[r.id]?.kind === 'DENIED' && !response[r.id]?.cause)} onClick={() => respond(r)}>Enviar respuesta</Button>
                        </div>
                        {r.type !== 'BLOCKING' && (
                        <div className="grid gap-2 rounded-lg border border-border p-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
                          <div>
                            <Label htmlFor={`ext-until-${r.id}`}>Prorrogar hasta</Label>
                            <Input id={`ext-until-${r.id}`} type="date" min={isoDay(effectiveDueDate(r))} max={isoDay(maxExtensionDate(new Date(r.receivedAt)))} value={extension[r.id]?.until ?? ''} onChange={(e) => setExtension({ ...extension, [r.id]: { until: e.target.value, reason: extension[r.id]?.reason ?? '' } })} />
                          </div>
                          <div>
                            <Label htmlFor={`ext-reason-${r.id}`}>Motivo</Label>
                            <Input id={`ext-reason-${r.id}`} value={extension[r.id]?.reason ?? ''} onChange={(e) => setExtension({ ...extension, [r.id]: { until: extension[r.id]?.until ?? '', reason: e.target.value } })} placeholder="Por la complejidad o el volumen de lo pedido" />
                          </div>
                          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => extend(r)}>Prorrogar</Button>
                        </div>
                        )}
                      </>
                    ) : (
                      <>
                        {r.resolutionNote && <p className="rounded-lg bg-muted/40 p-2 text-xs"><strong>Constancia:</strong> {r.resolutionNote}</p>}
                        {r.responseSentAt && (
                          <details className="rounded-lg border border-border p-2 text-xs">
                            <summary className="cursor-pointer font-medium">Respuesta enviada el {dateLabel(r.responseSentAt)} a {r.responseTo}</summary>
                            <p className="mt-2 font-medium">{r.responseSubject}</p>
                            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{r.responseBody}</p>
                            {r.denialCause && r.denialCause in DENIAL_CAUSES && <p className="mt-2">Causal: {DENIAL_CAUSES[r.denialCause as DenialCause]}</p>}
                          </details>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
