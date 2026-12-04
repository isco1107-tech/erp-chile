'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useConfirm } from '@/components/ui/confirm-provider';
import { textareaClass } from '@/components/ui/field-classes';
import type { Tone } from '@/components/ui/tone';
import { cancelDataErasureAction, previewDataErasureAction, requestDataErasureAction } from '@/modules/platform/actions/data-erasure.actions';
import type { DataErasurePreview, DataErasureRequestView, DataErasureStatus } from '@/modules/platform/services/data-erasure.service';

/**
 * Pedir el borrado de datos por categorías (Configuración → Borrar datos). Esta pantalla NUNCA borra: calcula lo que
 * se borraría (con lo que depende de lo elegido), guarda la solicitud y la retira. La plataforma la revisa, la
 * confirma y la aplica (ADR 0019).
 */

export interface CategoryOption {
  id: string;
  label: string;
  description: string;
}

const NUMBER = new Intl.NumberFormat('es-CL');
const DATE = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' });

const STATUS: Record<DataErasureStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: 'Esperando a la plataforma', tone: 'warning' },
  RUNNING: { label: 'Borrando…', tone: 'info' },
  DONE: { label: 'Borrado', tone: 'success' },
  REJECTED: { label: 'Rechazada', tone: 'danger' },
  CANCELLED: { label: 'Retirada', tone: 'neutral' },
};

export default function DataErasureClient({
  categories,
  requests,
  labels,
}: {
  categories: CategoryOption[];
  requests: DataErasureRequestView[];
  /** id → nombre de cada categoría, para mostrar las de solicitudes ya hechas. */
  labels: Record<string, string>;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<DataErasurePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [pending, startTransition] = useTransition();

  const open = requests.find((request) => request.status === 'REQUESTED' || request.status === 'RUNNING');
  const key = useMemo(() => [...selected].sort().join(','), [selected]);

  useEffect(() => {
    if (!key) {
      setPreview(null);
      setPreviewError(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    void previewDataErasureAction({ categories: key.split(',') }).then((result) => {
      if (cancelled) return;
      setLoadingPreview(false);
      if (result.success) {
        setPreview(result.data);
        setPreviewError(null);
      } else {
        setPreview(null);
        setPreviewError(result.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  async function submit() {
    if (!preview) return;
    const names = preview.categories.map((id) => labels[id] ?? id).join(', ');
    const ok = await confirm({
      title: 'Enviar la solicitud de borrado',
      description: `Pides borrar ${NUMBER.format(preview.rows)} registros de: ${names}. No se borra nada ahora: la plataforma lo revisará y, si lo aprueba, el borrado no se puede deshacer (antes se guarda un respaldo completo).`,
      confirmLabel: 'Enviar solicitud',
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await requestDataErasureAction({ categories: selected, reason, password });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Solicitud enviada');
      setSelected([]);
      setReason('');
      setPassword('');
      router.refresh();
    });
  }

  function withdraw(id: string) {
    startTransition(async () => {
      if (!(await confirm('¿Retirar la solicitud? No se borrará nada.'))) return;
      const result = await cancelDataErasureAction(id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Solicitud retirada');
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border p-4">
        <div>
          <h2 className="font-semibold">1. Elige qué datos quieres borrar</h2>
          <p className="text-sm text-muted-foreground">
            Tu empresa, sus usuarios, roles, módulos y configuración se conservan siempre. Si lo que eliges tiene otros datos que dependen de él
            (por ejemplo, los documentos de un cliente), verás aquí qué más se borraría antes de enviar nada.
          </p>
        </div>
        {open && (
          <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
            Ya tienes una solicitud en curso. Si envías otra, reemplaza a la anterior.
          </p>
        )}
        <ul className="grid gap-2 md:grid-cols-2">
          {categories.map((category) => {
            const checked = selected.includes(category.id);
            return (
              <li key={category.id}>
                <label className={`flex h-full cursor-pointer gap-3 rounded-lg border p-3 text-sm transition-colors ${checked ? 'border-primary bg-accent' : 'border-border hover:bg-muted/50'}`}>
                  <input type="checkbox" className="mt-1 size-4 shrink-0" checked={checked} onChange={() => toggle(category.id)} />
                  <span className="min-w-0 space-y-1">
                    <span className="block font-medium">{category.label}</span>
                    <span className="block text-xs text-muted-foreground">{category.description}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {selected.length > 0 && (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <h2 className="font-semibold">2. Esto es lo que se borraría</h2>
          {loadingPreview && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Calculando…
            </p>
          )}
          {previewError && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{previewError}</p>}
          {preview && !loadingPreview && (
            <div className="space-y-3">
              <p className="text-sm">
                <strong>{NUMBER.format(preview.rows)}</strong> registros en total.
              </p>
              <ul className="space-y-2">
                {preview.impact.map((entry) => (
                  <li key={entry.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{entry.label}</span>
                      <span className="flex items-center gap-2">
                        {entry.scope === 'dragged' && <StatusBadge tone="warning">También se borra</StatusBadge>}
                        <span className="tabular-nums text-muted-foreground">{NUMBER.format(entry.rows)} registros</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{entry.impact}</p>
                  </li>
                ))}
              </ul>
              {preview.draggedCategories.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Las categorías marcadas «También se borra» no las elegiste, pero dependen de lo que sí elegiste y no pueden quedar sin ello.
                </p>
              )}
              {preview.signals.length > 0 && (
                <p className="flex gap-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Entre esos datos hay información que no parece de prueba: {preview.signals.map((signal) => `${NUMBER.format(signal.count)} ${signal.label}`).join('; ')}.
                    Los folios del SII que ya usaste no se recuperan.
                  </span>
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {preview && selected.length > 0 && (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <h2 className="font-semibold">3. Envía la solicitud</h2>
          <p className="text-sm text-muted-foreground">
            No se borra nada al enviarla: la plataforma revisa la solicitud, puede contactarte para confirmar que fuiste tú y recién entonces la aplica.
            Antes de borrar se guarda un respaldo completo de tu empresa.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="erasure-reason">Motivo (opcional)</Label>
            <textarea id="erasure-reason" className={textareaClass} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej.: terminamos la marcha blanca y queremos empezar de cero." />
          </div>
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="erasure-password">Tu contraseña</Label>
            <PasswordInput id="erasure-password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          <Button type="button" variant="destructive" disabled={pending || loadingPreview || !password || preview.rows === 0} onClick={() => void submit()}>
            {pending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Send className="mr-2 size-4" />}
            Enviar solicitud de borrado
          </Button>
        </section>
      )}

      <section className="space-y-3 rounded-xl border border-border p-4">
        <h2 className="font-semibold">Tus solicitudes</h2>
        {requests.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no has pedido borrar datos.</p>
        ) : (
          <ul className="divide-y divide-border">
            {requests.map((request) => {
              const status = STATUS[request.status];
              return (
                <li key={request.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                      <span className="text-xs text-muted-foreground">
                        {DATE.format(request.requestedAt)} · {request.requestedByName}
                      </span>
                    </div>
                    <p>{request.categories.map((id) => labels[id] ?? id).join(', ')}</p>
                    <p className="text-xs text-muted-foreground">
                      {request.status === 'DONE' ? `${NUMBER.format(request.deletedRows ?? 0)} registros borrados.` : `${NUMBER.format(request.rows)} registros al pedirlo.`}
                      {request.decisionNote ? ` ${request.decisionNote}` : ''}
                    </p>
                  </div>
                  {request.status === 'REQUESTED' && (
                    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => withdraw(request.id)}>
                      Retirar
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
