'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, BarChart3, CalendarClock, FileUp, HandCoins, Wallet } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { KpiCard } from '@/components/ui/KpiCard';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { nativeSelectClass, textareaClass } from '@/components/ui/field-classes';
import GroupsPanel from '@/components/member-billing/GroupsPanel';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { createPersonAction, saveSettingsAction } from '@/modules/member-billing/actions/member-billing.actions';
import type { BillingOverview, BillingSettingsView, GroupRow, PersonRow } from '@/modules/member-billing/services/member-billing.service';

type Settings = BillingSettingsView;
type Filter = 'ALL' | 'OVERDUE' | 'PENDING' | 'UP_TO_DATE' | 'INACTIVE';

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'ALL', label: 'Activos' },
  { id: 'OVERDUE', label: 'Morosos' },
  { id: 'PENDING', label: 'Con saldo' },
  { id: 'UP_TO_DATE', label: 'Al día' },
  { id: 'INACTIVE', label: 'De baja' },
];

const fmtDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** `ALL` = todos, `NONE` = sin grupo, o el id de un grupo. */
type GroupFilter = string;

export default function MemberBillingClient({ overview, people, groups, settings, canWrite }: { overview: BillingOverview; people: PersonRow[]; groups: GroupRow[]; settings: Settings; canWrite: boolean }) {
  const { formatBase: formatCurrency } = useMoney();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [showGroups, setShowGroups] = useState(false);
  const [form, setForm] = useState({ name: '', rut: '', email: '', phone: '', notes: '', groupId: '' });
  const [cfg, setCfg] = useState({ ...settings, paymentInstructions: settings.paymentInstructions ?? '' });
  const [showCfg, setShowCfg] = useState(false);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (q && !`${p.name} ${p.rut ?? ''} ${p.email ?? ''}`.toLowerCase().includes(q)) return false;
      if (groupFilter === 'NONE' && p.groupId) return false;
      if (groupFilter !== 'ALL' && groupFilter !== 'NONE' && p.groupId !== groupFilter) return false;
      if (filter === 'INACTIVE') return !p.isActive;
      if (!p.isActive) return false;
      if (filter === 'OVERDUE') return p.overdue > 0;
      if (filter === 'PENDING') return p.pending > 0;
      if (filter === 'UP_TO_DATE') return p.pending === 0;
      return true;
    });
  }, [people, filter, search, groupFilter]);

  function submitPerson(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createPersonAction({ ...form, groupId: form.groupId || null });
      if (!result.success) return void toast.error(result.error);
      toast.success(result.message ?? 'Persona anotada');
      setForm({ name: '', rut: '', email: '', phone: '', notes: '', groupId: '' });
      setShowForm(false);
      router.push(`/dashboard/member-billing/${result.data.id}`);
    });
  }

  function submitSettings(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await saveSettingsAction({ ...cfg, paymentInstructions: cfg.paymentInstructions || undefined });
      if (!result.success) return void toast.error(result.error);
      toast.success(result.message ?? 'Guardado');
      setShowCfg(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finanzas"
        title="Socios y Cobros"
        description="Personas anotadas con sus mensualidades y cuotas, pagos registrados y recordatorios automáticos por correo."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/member-billing/reports" className={buttonVariants({ variant: 'outline' })}>
              <BarChart3 className="size-4" aria-hidden />
              Reportes
            </Link>
            {canWrite && (
              <>
                <Link href="/dashboard/member-billing/import" className={buttonVariants({ variant: 'outline' })}>
                  <FileUp className="size-4" aria-hidden />
                  Importar
                </Link>
                <Button variant="outline" onClick={() => setShowGroups((v) => !v)}>Grupos</Button>
                <Button variant="outline" onClick={() => setShowCfg((v) => !v)}>Recordatorios</Button>
                <Button onClick={() => setShowForm((v) => !v)} data-tutorial="module-primary-action">Anotar persona</Button>
              </>
            )}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Por cobrar" value={formatCurrency(overview.pending)} icon={Wallet} />
        <KpiCard label="Vencido" value={formatCurrency(overview.overdue)} icon={AlertTriangle} tone={overview.overdue > 0 ? 'danger' : 'neutral'} labelExtra={<span className="text-xs text-muted-foreground">{overview.overduePeople} {overview.overduePeople === 1 ? 'persona' : 'personas'}</span>} />
        <KpiCard label="Vence en 7 días" value={formatCurrency(overview.dueNext7Days)} icon={CalendarClock} tone="warning" />
        <KpiCard label="Cobrado este mes" value={formatCurrency(overview.collectedThisMonth)} icon={HandCoins} tone="success" />
      </div>

      {canWrite && showGroups && <GroupsPanel groups={groups} onClose={() => setShowGroups(false)} />}

      {canWrite && showCfg && (
        <form onSubmit={submitSettings} className="space-y-4 rounded-xl border border-border p-4">
          <h2 className="font-semibold">Recordatorios por correo</h2>
          <div className="flex items-center gap-3">
            <Switch checked={cfg.remindersEnabled} onCheckedChange={(v) => setCfg({ ...cfg, remindersEnabled: v })} label="Enviar recordatorios automáticos" />
            <span className="text-sm">Enviar recordatorios automáticos (una vez al día, a las personas con correo)</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="daysBefore">Avisar desde N días antes</Label>
              <Input id="daysBefore" type="number" min={0} max={30} value={cfg.daysBefore} onChange={(e) => setCfg({ ...cfg, daysBefore: Number(e.target.value) })} />
              <p className="text-xs text-muted-foreground">0 = no avisar antes</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="overdueEvery">Repetir atraso cada N días</Label>
              <Input id="overdueEvery" type="number" min={0} max={60} value={cfg.overdueEveryDays} onChange={(e) => setCfg({ ...cfg, overdueEveryDays: Number(e.target.value) })} />
              <p className="text-xs text-muted-foreground">0 = no avisar atrasos</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="overdueMax">Máximo de avisos de atraso</Label>
              <Input id="overdueMax" type="number" min={1} max={12} value={cfg.overdueMaxReminders} onChange={(e) => setCfg({ ...cfg, overdueMaxReminders: Number(e.target.value) })} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Switch checked={cfg.remindOnDueDay} onCheckedChange={(v) => setCfg({ ...cfg, remindOnDueDay: v })} label="Avisar el día del vencimiento" />
            <span className="text-sm">Avisar también el día del vencimiento</span>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="instructions">Cómo pagar (va al pie de cada correo)</Label>
            <textarea id="instructions" className={textareaClass} maxLength={600} placeholder="Ej.: Transferir a Banco X, cuenta corriente N° …, RUT …, correo …" value={cfg.paymentInstructions} onChange={(e) => setCfg({ ...cfg, paymentInstructions: e.target.value })} />
          </div>
          <div className="space-y-1 border-t border-border pt-4">
            <div className="flex items-center gap-3">
              <Switch checked={cfg.monthlyReportEnabled} onCheckedChange={(v) => setCfg({ ...cfg, monthlyReportEnabled: v })} label="Enviar el informe mensual al equipo" />
              <span className="text-sm">Enviar el informe mensual al equipo</span>
            </div>
            <p className="text-xs text-muted-foreground">El día 1 de cada mes llega por correo el informe del mes anterior, con el Excel adjunto, a quienes pueden ver Socios y Cobros.</p>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>Guardar</Button>
            <Button type="button" variant="ghost" onClick={() => setShowCfg(false)}>Cancelar</Button>
          </div>
        </form>
      )}

      {canWrite && showForm && (
        <form onSubmit={submitPerson} className="space-y-4 rounded-xl border border-border p-4">
          <h2 className="font-semibold">Anotar persona</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="p-name">Nombre</Label>
              <Input id="p-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-rut">RUT (opcional)</Label>
              <Input id="p-rut" placeholder="12.345.678-5" value={form.rut} onChange={(e) => setForm({ ...form, rut: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-email">Correo (para los recordatorios)</Label>
              <Input id="p-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-phone">Teléfono</Label>
              <Input id="p-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-group">Grupo</Label>
              <select id="p-group" className={nativeSelectClass} value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
                <option value="">Sin grupo</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-notes">Notas</Label>
            <textarea id="p-notes" className={textareaClass} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>Guardar y abrir ficha</Button>
            <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>Cancelar</Button>
          </div>
        </form>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Button key={f.id} size="sm" variant={filter === f.id ? 'default' : 'outline'} onClick={() => setFilter(f.id)}>{f.label}</Button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {groups.length > 0 && (
            <select aria-label="Filtrar por grupo" className={`${nativeSelectClass} sm:w-48`} value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
              <option value="ALL">Todos los grupos</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
              <option value="NONE">Sin grupo</option>
            </select>
          )}
          <Input className="sm:max-w-64" placeholder="Buscar por nombre, RUT o correo" aria-label="Buscar persona" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={people.length === 0 ? 'Todavía no hay personas anotadas' : 'Nadie coincide con este filtro'}
          description={people.length === 0 ? 'Anota a la primera persona y créale una mensualidad o un plan de cuotas, o súbelas todas de una vez con «Importar».' : undefined}
          actionLabel={canWrite && people.length === 0 ? 'Anotar persona' : undefined}
          onAction={canWrite && people.length === 0 ? () => setShowForm(true) : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Persona</th>
                <th className="px-3 py-2">Grupo</th>
                <th className="px-3 py-2">Correo</th>
                <th className="px-3 py-2">Mensualidades</th>
                <th className="px-3 py-2">Próximo vencimiento</th>
                <th className="px-3 py-2 text-right">Debe</th>
                <th className="px-3 py-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-t border-border hover:bg-muted/30">
                  <td className="px-3 py-2">
                    <Link href={`/dashboard/member-billing/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                    {p.rut && <div className="text-xs text-muted-foreground">{p.rut}</div>}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{p.groupName ?? '—'}</td>
                  <td className="px-3 py-2 text-muted-foreground">{p.email ?? <span title="Sin correo no recibe recordatorios">—</span>}</td>
                  <td className="px-3 py-2">{p.activeSubscriptions || '—'}</td>
                  <td className="px-3 py-2">{p.nextDueIso ? fmtDay(p.nextDueIso) : '—'}</td>
                  <td className="px-3 py-2 text-right">{formatCurrency(p.pending)}</td>
                  <td className="px-3 py-2">
                    {!p.isActive ? <StatusBadge tone="neutral">De baja</StatusBadge> : p.overdue > 0 ? <StatusBadge tone="danger">Moroso {formatCurrency(p.overdue)}</StatusBadge> : p.pending > 0 ? <StatusBadge tone="warning">Con saldo</StatusBadge> : <StatusBadge tone="success">Al día</StatusBadge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
