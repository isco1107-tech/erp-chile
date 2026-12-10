'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { BadgePercent, Mail, Megaphone, Search, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { KpiCard } from '@/components/ui/KpiCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm-provider';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { LOYALTY_CONSENT_MIN } from '@/lib/loyalty/club';
import { cn } from '@/lib/utils';
import {
  adjustPointsAction,
  enrollMemberAction,
  getClubOverviewAction,
  getMemberAction,
  leaveClubAction,
  saveClubSettingsAction,
  setMemberConsentAction,
  type ClubOverview,
} from '@/modules/loyalty/actions/club.actions';
import type { MemberDetail } from '@/modules/loyalty/services/club.service';
import CampaignsPanel from './CampaignsPanel';
import { formatDate } from './format';

type Tab = 'SOCIOS' | 'CAMPANAS' | 'AJUSTES';

const TABS: Array<{ value: Tab; label: string; writeOnly?: boolean }> = [
  { value: 'SOCIOS', label: 'Socios' },
  { value: 'CAMPANAS', label: 'Campañas' },
  { value: 'AJUSTES', label: 'Reglas del club', writeOnly: true },
];

const ENTRY_LABELS: Record<string, string> = { EARN: 'Compra', REVERSE: 'Compra anulada', ADJUST: 'Ajuste manual' };
const CHANNEL_LABELS: Record<string, string> = { CAJA: 'En caja', PANEL: 'Desde el panel', CORREO: 'Por el enlace del correo' };

const textareaClass =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none';

function points(value: number): string {
  return value.toLocaleString('es-CL');
}

export default function ClubClient() {
  const { formatBase: formatCurrency } = useMoney();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('SOCIOS');
  const [overview, setOverview] = useState<ClubOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enroll, setEnroll] = useState({ rut: '', name: '', email: '', consent: false });
  const [adjust, setAdjust] = useState({ points: '', reason: '' });
  const [consentEmail, setConsentEmail] = useState('');
  const [settingsForm, setSettingsForm] = useState({ enabled: false, spendPerPoint: '', consentText: '' });

  const load = useCallback(async (term?: string) => {
    const result = await getClubOverviewAction(term);
    if (result.success) {
      setOverview(result.data);
      setSettingsForm({
        enabled: result.data.settings.enabled,
        spendPerPoint: result.data.settings.spendPerPoint ? String(result.data.settings.spendPerPoint) : '',
        consentText: result.data.settings.consentText ?? '',
      });
    } else toast.error(result.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    // La carga es asíncrona: los setState ocurren después de resolver la acción.
    void load();
  }, [load]);

  async function openMember(memberId: string) {
    setBusy(`open-${memberId}`);
    try {
      const result = await getMemberAction(memberId);
      if (result.success) {
        setDetail(result.data);
        setAdjust({ points: '', reason: '' });
        setConsentEmail(result.data.email ?? '');
      } else toast.error(result.error);
    } finally {
      setBusy(null);
    }
  }

  async function run(key: string, action: () => Promise<{ success: true; message?: string } | { success: false; error: string }>, after?: () => Promise<void> | void) {
    setBusy(key);
    try {
      const result = await action();
      if (result.success) {
        if (result.message) toast.success(result.message);
        await load(search);
        await after?.();
      } else toast.error(result.error);
      return result.success;
    } finally {
      setBusy(null);
    }
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    void load(search);
  }

  async function submitEnroll(event: FormEvent) {
    event.preventDefault();
    const ok = await run('enroll', () => enrollMemberAction({ rut: enroll.rut, name: enroll.name, email: enroll.email, marketingConsent: enroll.consent }));
    if (ok) {
      setEnrollOpen(false);
      setEnroll({ rut: '', name: '', email: '', consent: false });
    }
  }

  async function submitAdjust(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;
    const value = Number(adjust.points);
    await run('adjust', () => adjustPointsAction({ memberId: detail.id, points: value, reason: adjust.reason }), () => openMember(detail.id));
  }

  async function toggleConsent(consent: boolean) {
    if (!detail) return;
    if (!consent) {
      const ok = await confirm({
        title: '¿Dejar de enviarle ofertas?',
        description: 'Queda registrado que retiró su permiso. No recibirá más campañas, aunque siga en el club.',
        confirmLabel: 'Dejar de enviar',
        destructive: true,
      });
      if (!ok) return;
    } else {
      const ok = await confirm({
        title: '¿El cliente aceptó recibir ofertas?',
        description: 'Regístralo solo si el cliente aceptó el texto vigente de las reglas del club. Queda guardado con la fecha y el texto.',
        confirmLabel: 'Sí, aceptó',
      });
      if (!ok) return;
    }
    await run('consent', () => setMemberConsentAction(detail.id, consent, consent ? consentEmail : undefined), () => openMember(detail.id));
  }

  async function leave() {
    if (!detail) return;
    const ok = await confirm({
      title: `¿Retirar a ${detail.name} del club?`,
      description: 'Deja de juntar puntos y de recibir ofertas. Su historial se conserva y puede volver a inscribirse.',
      confirmLabel: 'Retirar del club',
      destructive: true,
    });
    if (!ok) return;
    await run('leave', () => leaveClubAction(detail.id), () => openMember(detail.id));
  }

  function saveSettings(event: FormEvent) {
    event.preventDefault();
    void run('settings', () =>
      saveClubSettingsAction({
        enabled: settingsForm.enabled,
        spendPerPoint: settingsForm.spendPerPoint ? Number(settingsForm.spendPerPoint) : null,
        consentText: settingsForm.consentText.trim() || null,
      }),
    );
  }

  if (loading) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  if (!overview) return <p className="text-sm text-muted-foreground">No se pudo cargar el club de clientes.</p>;

  const { settings, members, canWrite } = overview;
  const sentCampaigns = overview.campaigns.filter((campaign) => campaign.status === 'SENT').length;
  const visibleTabs = TABS.filter((t) => !t.writeOnly || canWrite);

  return (
    <div className="space-y-6">
      {!settings.enabled && (
        <div className="rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
          <p className="font-medium">El club está apagado: las ventas no suman puntos y la caja no ofrece inscribir.</p>
          {canWrite && (
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setTab('AJUSTES')}>
              Configurar las reglas del club
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Socios activos" value={points(members.active)} icon={Users} tone="info" hint={`${points(members.total)} inscritos en total`} />
        <KpiCard label="Aceptan ofertas" value={points(members.withConsent)} icon={Mail} tone="success" hint="Con permiso y correo" />
        <KpiCard label="Campañas enviadas" value={String(sentCampaigns)} icon={Megaphone} tone="accent" hint={`${overview.campaigns.length} en total`} />
        <KpiCard
          label="Regla de puntos"
          value={settings.spendPerPoint ? `1 × ${formatCurrency(settings.spendPerPoint)}` : '—'}
          icon={BadgePercent}
          tone={settings.enabled ? 'success' : 'neutral'}
          hint={settings.enabled ? 'Un punto por cada monto de compra' : 'Club apagado'}
        />
      </div>

      <div role="tablist" aria-label="Secciones del club" className="inline-flex flex-wrap rounded-md bg-muted p-0.5">
        {visibleTabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={cn('rounded px-3 py-1 text-xs font-medium transition-colors', tab === t.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'SOCIOS' && (
        <section className="space-y-4 rounded-lg border border-border bg-card p-4" aria-label="Socios del club">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form onSubmit={submitSearch} className="flex min-w-0 flex-1 gap-2 sm:max-w-md">
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre, RUT o correo" aria-label="Buscar socio" maxLength={80} />
              <Button type="submit" variant="outline" size="sm" className="h-9">
                <Search className="size-4" aria-hidden="true" />
                <span className="sr-only">Buscar</span>
              </Button>
            </form>
            {canWrite && (
              <Button type="button" size="sm" onClick={() => setEnrollOpen(true)} disabled={!settings.enabled}>
                Inscribir cliente
              </Button>
            )}
          </div>
          {members.members.length === 0 ? (
            <EmptyState
              title={search ? 'Sin resultados' : 'Aún no hay socios'}
              description={search ? 'Prueba con otro nombre, RUT o correo.' : 'Los clientes se inscriben en la caja (al ingresar su RUT) o aquí con «Inscribir cliente».'}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Cliente</th>
                    <th className="py-2 pr-3 font-medium">RUT</th>
                    <th className="py-2 pr-3 text-right font-medium">Puntos</th>
                    <th className="py-2 pr-3 font-medium">Ofertas</th>
                    <th className="py-2 pr-3 font-medium">Desde</th>
                    <th className="py-2 font-medium"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {members.members.map((member) => (
                    <tr key={member.id}>
                      <td className="py-2 pr-3">
                        <p className="font-medium">{member.name}</p>
                        {member.email && <p className="text-xs text-muted-foreground">{member.email}</p>}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{member.rut}</td>
                      <td className="py-2 pr-3 text-right font-medium tabular-nums">{points(member.pointsBalance)}</td>
                      <td className="py-2 pr-3">
                        {member.status === 'LEFT' ? (
                          <StatusBadge tone="neutral">Retirado</StatusBadge>
                        ) : member.marketingConsent ? (
                          <StatusBadge tone="success">Acepta</StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral">No</StatusBadge>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-muted-foreground">{formatDate(member.joinedAt)}</td>
                      <td className="py-2 text-right">
                        <Button type="button" variant="outline" size="sm" disabled={busy === `open-${member.id}`} onClick={() => void openMember(member.id)}>
                          Ver
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {members.total > members.members.length && (
                <p className="mt-2 text-xs text-muted-foreground">Se muestran {members.members.length} de {points(members.total)}. Usa la búsqueda para encontrar a un socio.</p>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'CAMPANAS' && <CampaignsPanel overview={overview} onChanged={() => load(search)} />}

      {tab === 'AJUSTES' && canWrite && (
        <form onSubmit={saveSettings} className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-4" aria-label="Reglas del club">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4" checked={settingsForm.enabled} onChange={(event) => setSettingsForm((f) => ({ ...f, enabled: event.target.checked }))} />
            Club activo (las ventas en caja suman puntos)
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="club-spend">Monto de compra por cada punto</Label>
            <Input
              id="club-spend"
              inputMode="numeric"
              value={settingsForm.spendPerPoint}
              onChange={(event) => setSettingsForm((f) => ({ ...f, spendPerPoint: event.target.value.replace(/\D/g, '') }))}
              placeholder="Ejemplo: 1000"
              className="max-w-xs"
            />
            <p className="text-xs text-muted-foreground">
              Se calcula sobre el total de la boleta y se redondea hacia abajo (con 1.000, una compra de 9.990 da 9 puntos). Solo suman las ventas en caja con RUT. Canjear puntos todavía no está disponible.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="club-consent">Texto que acepta el cliente para recibir ofertas</Label>
            <textarea
              id="club-consent"
              rows={5}
              maxLength={2000}
              className={textareaClass}
              value={settingsForm.consentText}
              onChange={(event) => setSettingsForm((f) => ({ ...f, consentText: event.target.value }))}
              placeholder="Ejemplo: Acepto que [nombre de la tienda] me envíe ofertas y promociones a mi correo. Puedo dejar de recibirlas cuando quiera con el enlace que trae cada correo."
            />
            <p className="text-xs text-muted-foreground">
              Al menos {LOYALTY_CONSENT_MIN} caracteres: quién envía, qué envía y cómo darse de baja. El cajero lo lee al cliente. Si lo cambias, los permisos ya dados conservan el texto que aceptó cada cliente (versión actual: {settings.consentVersion || 'ninguna'}). Revísalo con tu asesor legal.
            </p>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={busy === 'settings'}>{busy === 'settings' ? 'Guardando…' : 'Guardar reglas'}</Button>
          </div>
        </form>
      )}

      <Dialog open={enrollOpen} onOpenChange={(open) => { if (!open && busy !== 'enroll') setEnrollOpen(false); }}>
        <DialogContent className="max-w-md">
          <form onSubmit={(event) => void submitEnroll(event)}>
            <DialogHeader>
              <DialogTitle>Inscribir cliente</DialogTitle>
              <DialogDescription>Si el RUT no existe en tus clientes, se crea su ficha.</DialogDescription>
            </DialogHeader>
            <div className="my-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="enroll-rut">RUT</Label>
                <Input id="enroll-rut" required maxLength={20} value={enroll.rut} onChange={(event) => setEnroll((f) => ({ ...f, rut: event.target.value }))} placeholder="12.345.678-5" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enroll-name">Nombre</Label>
                <Input id="enroll-name" maxLength={160} value={enroll.name} onChange={(event) => setEnroll((f) => ({ ...f, name: event.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="enroll-email">Correo</Label>
                <Input id="enroll-email" type="email" maxLength={254} value={enroll.email} onChange={(event) => setEnroll((f) => ({ ...f, email: event.target.value }))} />
              </div>
              {settings.consentText && (
                <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
                  <p className="text-sm whitespace-pre-line">{settings.consentText}</p>
                  <label className="flex items-start gap-2 text-sm font-medium">
                    <input type="checkbox" className="mt-0.5 size-4" checked={enroll.consent} onChange={(event) => setEnroll((f) => ({ ...f, consent: event.target.checked }))} />
                    El cliente aceptó este texto
                  </label>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy === 'enroll'} onClick={() => setEnrollOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={busy === 'enroll' || (enroll.consent && !enroll.email.trim())}>{busy === 'enroll' ? 'Inscribiendo…' : 'Inscribir'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>{detail.name}</DialogTitle>
                <DialogDescription>
                  {detail.rut} · {detail.status === 'ACTIVE' ? `socio desde ${formatDate(detail.joinedAt)} (${CHANNEL_LABELS[detail.joinedChannel] ?? detail.joinedChannel})` : `retirado el ${formatDate(detail.leftAt)}`}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-muted/50 p-3">
                  <span className="text-sm text-muted-foreground">Saldo</span>
                  <span className="text-2xl font-semibold tabular-nums">{points(detail.pointsBalance)} puntos</span>
                </div>

                <section className="space-y-2" aria-label="Permiso para ofertas">
                  <h3 className="text-sm font-semibold">Ofertas por correo</h3>
                  {detail.marketingConsent ? (
                    <p className="text-sm">
                      Aceptó el {formatDate(detail.marketingConsentAt)} (texto versión {detail.marketingConsentVersion ?? '—'}) · {detail.email}
                    </p>
                  ) : detail.marketingRevokedAt ? (
                    <p className="text-sm">Retiró su permiso el {formatDate(detail.marketingRevokedAt)} ({CHANNEL_LABELS[detail.marketingRevokedVia ?? ''] ?? detail.marketingRevokedVia}).</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">No ha aceptado recibir ofertas.</p>
                  )}
                  {detail.marketingConsentText && (
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer">Texto que aceptó</summary>
                      <p className="mt-1 whitespace-pre-line">{detail.marketingConsentText}</p>
                    </details>
                  )}
                  {canWrite && detail.status === 'ACTIVE' && (
                    detail.marketingConsent ? (
                      <Button type="button" variant="outline" size="sm" disabled={busy === 'consent'} onClick={() => void toggleConsent(false)}>Dejar de enviarle ofertas</Button>
                    ) : settings.consentText ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <Label htmlFor="consent-email" className="text-xs">Correo</Label>
                          <Input id="consent-email" type="email" maxLength={254} value={consentEmail} onChange={(event) => setConsentEmail(event.target.value)} />
                        </div>
                        <Button type="button" variant="outline" size="sm" className="h-9" disabled={busy === 'consent' || !consentEmail.trim()} onClick={() => void toggleConsent(true)}>
                          Registrar que aceptó
                        </Button>
                      </div>
                    ) : null
                  )}
                </section>

                {canWrite && detail.status === 'ACTIVE' && (
                  <form onSubmit={(event) => void submitAdjust(event)} className="space-y-2" aria-label="Ajustar puntos">
                    <h3 className="text-sm font-semibold">Ajustar puntos</h3>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-28 space-y-1">
                        <Label htmlFor="adjust-points" className="text-xs">Puntos (+/−)</Label>
                        <Input id="adjust-points" inputMode="numeric" value={adjust.points} onChange={(event) => setAdjust((f) => ({ ...f, points: event.target.value.replace(/[^\d-]/g, '') }))} placeholder="-50" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <Label htmlFor="adjust-reason" className="text-xs">Motivo</Label>
                        <Input id="adjust-reason" maxLength={300} value={adjust.reason} onChange={(event) => setAdjust((f) => ({ ...f, reason: event.target.value }))} placeholder="Ej.: corrección por compra sin RUT" />
                      </div>
                      <Button type="submit" variant="outline" size="sm" className="h-9" disabled={busy === 'adjust' || !adjust.points || adjust.reason.trim().length < 5}>
                        Ajustar
                      </Button>
                    </div>
                  </form>
                )}

                <section className="space-y-2" aria-label="Movimientos de puntos">
                  <h3 className="text-sm font-semibold">Movimientos</h3>
                  {detail.entries.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sin movimientos todavía.</p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {detail.entries.map((entry) => (
                        <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <span>
                            {ENTRY_LABELS[entry.kind] ?? entry.kind}
                            {entry.folio !== null && <span className="text-muted-foreground"> · boleta #{entry.folio}</span>}
                            {entry.reason && <span className="text-muted-foreground"> · {entry.reason}</span>}
                          </span>
                          <span className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground">{formatDate(entry.createdAt)}</span>
                            <span className={cn('w-20 text-right font-medium tabular-nums', entry.points < 0 ? 'text-destructive' : 'text-success')}>
                              {entry.points > 0 ? '+' : ''}{points(entry.points)}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <DialogFooter className="mt-4">
                {canWrite && detail.status === 'ACTIVE' && (
                  <Button type="button" variant="outline" disabled={busy === 'leave'} onClick={() => void leave()}>Retirar del club</Button>
                )}
                <Button type="button" onClick={() => setDetail(null)}>Cerrar</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {!overview.ownBrevo && tab === 'CAMPANAS' && canWrite && (
        <p className="text-xs text-muted-foreground">
          ¿Dónde se conecta Brevo? En <Link className="underline" href="/dashboard/settings/company#integration-brevo">Configuración → Perfil de Empresa → Integraciones</Link>.
        </p>
      )}
    </div>
  );
}
