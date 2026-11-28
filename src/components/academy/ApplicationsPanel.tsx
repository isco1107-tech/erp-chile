'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/confirm-provider';
import {
  approveApplicationAction,
  listApplicationsAction,
  listGroupsAction,
  rejectApplicationAction,
} from '@/modules/academy/actions/academy.actions';
import type { ApplicationRow } from '@/modules/academy/services/academy-enrollment.service';
import type { GroupRow } from '@/modules/academy/services/academy.service';
import { currentPeriod, fieldClass } from './shared';
import { emergencyContactSchema } from '@/modules/academy/schema';
import EnrollmentLinkCard from './EnrollmentLinkCard';

interface Review {
  groupId: string;
  startMonth: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}

export default function ApplicationsPanel({ canWrite, canManage, onChanged }: { canWrite: boolean; canManage: boolean; onChanged: () => void }) {
  const confirm = useConfirm();
  const [pending, setPending] = useState<ApplicationRow[]>([]);
  const [reviewed, setReviewed] = useState<ApplicationRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, r, g] = await Promise.all([listApplicationsAction('PENDING'), listApplicationsAction('REVIEWED'), listGroupsAction()]);
    if (p.success) setPending(p.data);
    else toast.error(p.error);
    if (r.success) setReviewed(r.data);
    if (g.success) setGroups(g.data.filter((x) => x.isActive));
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const reviewOf = (row: ApplicationRow): Review => reviews[row.id] ?? {
    groupId: row.preferredGroupId ?? '',
    startMonth: currentPeriod(),
    emergencyContactName: row.emergencyContactName ?? '',
    emergencyContactPhone: row.emergencyContactPhone ?? '',
  };

  async function approve(row: ApplicationRow) {
    const review = reviewOf(row);
    const emergency = emergencyContactSchema.safeParse(review);
    if (!emergency.success) return void toast.error(emergency.error.issues[0].message);
    setBusy(row.id);
    const result = await approveApplicationAction(row.id, { groupId: review.groupId || null, startMonth: review.startMonth, emergencyContact: emergency.data });
    setBusy(null);
    if (!result.success) return void toast.error(result.error);
    toast.success(result.message ?? 'Aprobada');
    await load();
    onChanged();
  }

  async function reject(row: ApplicationRow) {
    if (!(await confirm({ title: `¿Rechazar la inscripción de ${row.fullName}?`, description: 'No se crea ninguna ficha. Puedes verla después en el historial.', confirmLabel: 'Rechazar' }))) return;
    setBusy(row.id);
    const result = await rejectApplicationAction(row.id);
    setBusy(null);
    if (!result.success) return void toast.error(result.error);
    toast.success(result.message ?? 'Rechazada');
    await load();
    onChanged();
  }

  return (
    <div className="space-y-4">
      {canWrite && <EnrollmentLinkCard canManage={canManage} onChanged={onChanged} />}

      <section className="rounded-lg border border-border bg-card" aria-label="Inscripciones por revisar">
        {loading ? (
          <p className="p-4 text-sm text-muted-foreground">Cargando…</p>
        ) : pending.length === 0 ? (
          <EmptyState title="No hay inscripciones por revisar" description="Cuando alguien se inscriba desde el link, aparecerá aquí y te llegará un aviso a la campanita." />
        ) : (
          <ul className="divide-y divide-border">
            {pending.map((row) => {
              const review = reviewOf(row);
              return (
                <li key={row.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{row.fullName}</p>
                      <p className="text-xs text-muted-foreground">
                        {row.rut} · Nació el {new Date(`${row.birthDate}T12:00:00Z`).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {row.guardianName && <StatusBadge tone="info">Menor de edad</StatusBadge>}
                      <StatusBadge tone={row.photoConsent ? 'success' : 'neutral'}>{row.photoConsent ? 'Autoriza imagen' : 'No autoriza imagen'}</StatusBadge>
                    </div>
                  </div>
                  <dl className="grid gap-2 text-sm sm:grid-cols-3">
                    <div><dt className="text-xs text-muted-foreground">Contacto</dt><dd>{[row.phone, row.email].filter(Boolean).join(' · ')}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Apoderado</dt><dd>{row.guardianName ? [row.guardianName, row.guardianPhone, row.guardianEmail].filter(Boolean).join(' · ') : '—'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Grupo de interés</dt><dd>{row.preferredGroupName ?? 'Aún no lo sabe'}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Emergencia</dt><dd>{[row.emergencyContactName, row.emergencyContactPhone].filter(Boolean).join(' · ') || 'Por completar'}</dd></div>
                  </dl>
                  {row.message && <p className="text-sm text-muted-foreground">«{row.message}»</p>}
                  {canWrite && (
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="space-y-1 text-xs font-medium">Grupo
                        <select className={fieldClass} value={review.groupId} onChange={(e) => setReviews({ ...reviews, [row.id]: { ...review, groupId: e.target.value } })}>
                          <option value="">Sin grupo por ahora</option>
                          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      </label>
                      <label className="space-y-1 text-xs font-medium">Primer mes de cobro
                        <Input type="month" value={review.startMonth} onChange={(e) => setReviews({ ...reviews, [row.id]: { ...review, startMonth: e.target.value } })} />
                      </label>
                      {!emergencyContactSchema.safeParse(row).success && (
                        <fieldset className="grid w-full gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 sm:grid-cols-2">
                          <legend className="px-1 text-sm font-medium">Contacto de emergencia obligatorio</legend>
                          <label className="space-y-1 text-xs font-medium">Nombre
                            <Input required maxLength={120} value={review.emergencyContactName} onChange={(e) => setReviews({ ...reviews, [row.id]: { ...review, emergencyContactName: e.target.value } })} />
                          </label>
                          <label className="space-y-1 text-xs font-medium">Teléfono
                            <Input required type="tel" maxLength={30} value={review.emergencyContactPhone} onChange={(e) => setReviews({ ...reviews, [row.id]: { ...review, emergencyContactPhone: e.target.value } })} />
                          </label>
                        </fieldset>
                      )}
                      <Button size="sm" disabled={busy === row.id || !review.startMonth} onClick={() => void approve(row)}>Aprobar</Button>
                      <Button size="sm" variant="ghost" disabled={busy === row.id} onClick={() => void reject(row)}>Rechazar</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {reviewed.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-4" aria-label="Historial de inscripciones">
          <h3 className="mb-2 text-sm font-semibold">Revisadas</h3>
          <ul className="space-y-1 text-sm">
            {reviewed.slice(0, 20).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">{row.fullName}</span>
                <StatusBadge tone={row.status === 'APPROVED' ? 'success' : 'neutral'}>{row.status === 'APPROVED' ? 'Aprobada' : 'Rechazada'}</StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
