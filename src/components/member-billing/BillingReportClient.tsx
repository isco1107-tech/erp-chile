'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Download, FileText, HandCoins, Percent } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { buttonVariants } from '@/components/ui/button';
import { ChartCard, ChartLegendItem, ChartTooltip } from '@/components/ui/ChartCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { KpiCard } from '@/components/ui/KpiCard';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { formatCompactClp } from '@/lib/intelligence/format';
import { NO_GROUP, NO_GROUP_LABEL, type BillingReport } from '@/lib/member-billing/report';
import { PAYMENT_METHOD_LABELS } from '@/modules/member-billing/schema';

const fmtDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const methodLabel = (method: string) => PAYMENT_METHOD_LABELS[method as keyof typeof PAYMENT_METHOD_LABELS] ?? method;
const BILLED_COLOR = 'var(--chart-2)';
const COLLECTED_COLOR = 'var(--chart-1)';

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-card">
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      <div className="mt-3 overflow-x-auto">{children}</div>
    </section>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`px-2 py-1.5 font-medium ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
}

function Td({ children, right, muted }: { children: React.ReactNode; right?: boolean; muted?: boolean }) {
  return <td className={`px-2 py-1.5 ${right ? 'text-right tabular-nums' : ''} ${muted ? 'text-muted-foreground' : ''}`}>{children}</td>;
}

export default function BillingReportClient({ report, months, groups }: { report: BillingReport; months: Array<{ value: string; label: string }>; groups: Array<{ id: string; name: string }> }) {
  const { formatBase: formatCurrency } = useMoney();
  const router = useRouter();
  const groupParam = report.group?.id ?? '';
  // La pantalla y el Excel leen el mismo `?mes=&grupo=`: siempre muestran lo mismo.
  const query = (mes: string, grupo: string) => `mes=${mes}${grupo ? `&grupo=${encodeURIComponent(grupo)}` : ''}`;
  const s = report.summary;
  const hasSeries = report.series.some((m) => m.billed > 0 || m.collected > 0);
  const agingTotal = report.aging.reduce((sum, b) => sum + b.amount, 0);

  const details: Array<[string, string]> = [
    ['Ya vencido en el mes (al corte)', formatCurrency(s.dueSoFar)],
    ['De lo vencido, pagado al corte', formatCurrency(s.collectedOfDue)],
    ['Pagos de deuda de meses anteriores', formatCurrency(s.recoveredFromPrevious)],
    ['Pagos adelantados (vencen después)', formatCurrency(s.collectedInAdvance)],
    [`Anulado en el mes (${s.cancelledCharges} ${s.cancelledCharges === 1 ? 'cobro' : 'cobros'})`, formatCurrency(s.cancelled)],
    ['Por cobrar hasta fin de mes', formatCurrency(s.pending)],
    ['Personas activas (hoy)', String(s.activePeople)],
    ['Personas anotadas en el mes', String(s.newPeople)],
    ['Personas de baja (hoy)', String(s.inactivePeople)],
    ['Mensualidades activas (hoy)', String(s.activeSubscriptions)],
    ['Ingreso mensual recurrente (hoy)', formatCurrency(s.monthlyRecurring)],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Socios y Cobros"
        title={`Reporte de ${report.periodLabel}${report.group ? ` · ${report.group.name}` : ''}`}
        description={
          report.inProgress
            ? `Mes en curso: cifras al ${fmtDay(report.cutoffIso)}. El día 1 de cada mes llega por correo el informe del mes anterior con este mismo Excel.`
            : `Cifras al cierre del mes (${fmtDay(report.cutoffIso)}): los pagos registrados después con fecha posterior no cambian este reporte.`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/dashboard/member-billing" className={buttonVariants({ variant: 'ghost' })}>
              <ArrowLeft className="size-4" aria-hidden />
              Volver
            </Link>
            <select
              aria-label="Mes del reporte"
              className={`${nativeSelectClass} w-auto`}
              value={report.period}
              onChange={(e) => router.push(`/dashboard/member-billing/reports?${query(e.target.value, groupParam)}`)}
            >
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            {groups.length > 0 && (
              <select
                aria-label="Grupo del reporte"
                className={`${nativeSelectClass} w-auto`}
                value={groupParam}
                onChange={(e) => router.push(`/dashboard/member-billing/reports?${query(report.period, e.target.value)}`)}
              >
                <option value="">Todos los grupos</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value={NO_GROUP}>{NO_GROUP_LABEL}</option>
              </select>
            )}
            <a href={`/api/member-billing/report?${query(report.period, groupParam)}`} className={buttonVariants({ variant: 'default' })}>
              <Download className="size-4" aria-hidden />
              Descargar Excel
            </a>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Emitido del mes" value={formatCurrency(s.billed)} icon={FileText} trend={`${s.billedCharges} ${s.billedCharges === 1 ? 'cobro' : 'cobros'}`} hint="vencen en el mes" />
        <KpiCard label="Cobrado en el mes" value={formatCurrency(s.collected)} icon={HandCoins} tone="success" trend={`${s.payments} ${s.payments === 1 ? 'pago' : 'pagos'}`} hint="en el mes" />
        <KpiCard
          label="Tasa de cobranza"
          value={s.collectionRate === null ? '—' : `${s.collectionRate.toLocaleString('es-CL')} %`}
          icon={Percent}
          tone="info"
        />
        <KpiCard label="Vencido al corte" value={formatCurrency(s.overdue)} icon={AlertTriangle} tone={s.overdue > 0 ? 'danger' : 'neutral'} trend={`${s.debtors} ${s.debtors === 1 ? 'persona' : 'personas'}`} hint="morosas" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[2fr_1fr]">
        <ChartCard
          title="Emitido y cobrado, últimos 12 meses"
          subtitle="Emitido: lo que vencía en el mes. Cobrado: los pagos con fecha en el mes."
          height={280}
          legend={
            hasSeries ? (
              <>
                <ChartLegendItem color={BILLED_COLOR} label="Emitido" />
                <ChartLegendItem color={COLLECTED_COLOR} label="Cobrado" />
              </>
            ) : undefined
          }
        >
          {hasSeries ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.series} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <YAxis tickFormatter={(v: number) => formatCompactClp(v)} tickLine={false} axisLine={false} width={64} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
                <Tooltip content={ChartTooltip} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} />
                <Bar dataKey="billed" name="Emitido" fill={BILLED_COLOR} radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="collected" name="Cobrado" fill={COLLECTED_COLOR} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyState title="Todavía no hay cobros ni pagos" description="Cuando registres mensualidades y pagos verás aquí cómo evoluciona la cobranza." />
          )}
        </ChartCard>

        <Card title="Más cifras del mes">
          <dl className="space-y-2 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      {hasSeries && (
        <details className="rounded-lg border border-border bg-card p-4 text-sm shadow-card">
          <summary className="cursor-pointer font-medium">Ver la tabla de los 12 meses</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <Th>Mes</Th>
                  <Th right>Emitido</Th>
                  <Th right>Cobrado en el mes</Th>
                  <Th right>De lo emitido, pagado</Th>
                </tr>
              </thead>
              <tbody>
                {report.series.map((m) => (
                  <tr key={m.period} className="border-t border-border">
                    <Td>{m.label}</Td>
                    <Td right>{formatCurrency(m.billed)}</Td>
                    <Td right>{formatCurrency(m.collected)}</Td>
                    <Td right>{formatCurrency(m.collectedOfBilled)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Antigüedad de la deuda vencida" subtitle={`Días de atraso al ${fmtDay(report.cutoffIso)}`}>
          {agingTotal === 0 ? (
            <p className="text-sm text-muted-foreground">No había deuda vencida al corte.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <Th>Atraso</Th>
                  <Th right>Monto</Th>
                  <Th right>Cobros</Th>
                  <Th right>Personas</Th>
                </tr>
              </thead>
              <tbody>
                {report.aging.map((b) => (
                  <tr key={b.id} className="border-t border-border">
                    <Td>{b.label}</Td>
                    <Td right>{formatCurrency(b.amount)}</Td>
                    <Td right muted>{b.charges}</Td>
                    <Td right muted>{b.people}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Cobrado por medio de pago">
          {report.byMethod.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hubo pagos con fecha en este mes.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <Th>Medio</Th>
                  <Th right>Monto</Th>
                  <Th right>Pagos</Th>
                  <Th right>%</Th>
                </tr>
              </thead>
              <tbody>
                {report.byMethod.map((m) => (
                  <tr key={m.method} className="border-t border-border">
                    <Td>{methodLabel(m.method)}</Td>
                    <Td right>{formatCurrency(m.amount)}</Td>
                    <Td right muted>{m.payments}</Td>
                    <Td right muted>{s.collected > 0 ? `${Math.round((m.amount / s.collected) * 100)} %` : '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Lo que viene" subtitle="Cuotas y cobros ya creados más las mensualidades activas que aún no se generan">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <Th>Mes</Th>
                <Th right>Esperado</Th>
                <Th right>De mensualidades</Th>
                <Th right>Ya pagado</Th>
              </tr>
            </thead>
            <tbody>
              {report.projection.map((p) => (
                <tr key={p.period} className="border-t border-border">
                  <Td>{p.label}</Td>
                  <Td right>{formatCurrency(p.expected)}</Td>
                  <Td right muted>{formatCurrency(p.fromSubscriptions)}</Td>
                  <Td right muted>{formatCurrency(p.prepaid)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {report.byGroup.length > 0 && (
          <div className="lg:col-span-2">
            <Card title="Por grupo" subtitle="Emitido y cobranza de lo que venció en el mes, pagos del mes y deuda vencida al corte">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <Th>Grupo</Th>
                    <Th right>Activas</Th>
                    <Th right>Emitido</Th>
                    <Th right>Cobranza</Th>
                    <Th right>Cobrado en el mes</Th>
                    <Th right>Vencido</Th>
                    <Th right>Morosas</Th>
                  </tr>
                </thead>
                <tbody>
                  {report.byGroup.map((g) => (
                    <tr key={g.groupId ?? NO_GROUP} className="border-t border-border">
                      <Td>
                        <Link href={`/dashboard/member-billing/reports?${query(report.period, g.groupId ?? NO_GROUP)}`} className="font-medium hover:underline">
                          {g.name}
                        </Link>
                      </Td>
                      <Td right muted>{g.activePeople}</Td>
                      <Td right>{formatCurrency(g.billed)}</Td>
                      <Td right>{g.collectionRate === null ? '—' : `${g.collectionRate.toLocaleString('es-CL')} %`}</Td>
                      <Td right>{formatCurrency(g.collected)}</Td>
                      <Td right>{formatCurrency(g.overdue)}</Td>
                      <Td right muted>{g.debtors}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        <Card title="Por concepto" subtitle="Vencimientos del mes">
          {report.concepts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No venció ningún cobro en este mes.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <Th>Concepto</Th>
                  <Th right>Emitido</Th>
                  <Th right>Pagado</Th>
                  <Th right>Pendiente</Th>
                </tr>
              </thead>
              <tbody>
                {report.concepts.map((c) => (
                  <tr key={c.concept} className="border-t border-border">
                    <Td>{c.concept}</Td>
                    <Td right>{formatCurrency(c.billed)}</Td>
                    <Td right muted>{formatCurrency(c.collected)}</Td>
                    <Td right muted>{formatCurrency(c.pending)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title="Morosos al corte" subtitle="Personas con cobros vencidos e impagos, de mayor a menor deuda">
        {report.debtors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nadie tenía cobros vencidos al corte.</p>
        ) : (
          <div>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <Th>Persona</Th>
                  <Th>Contacto</Th>
                  <Th right>Vencido</Th>
                  <Th right>Cobros</Th>
                  <Th>Desde</Th>
                  <Th right>Días de atraso</Th>
                  <Th>Estado</Th>
                </tr>
              </thead>
              <tbody>
                {report.debtors.map((d) => (
                  <tr key={d.personId} className="border-t border-border">
                    <Td>
                      <Link href={`/dashboard/member-billing/${d.personId}`} className="font-medium hover:underline">
                        {d.name}
                      </Link>
                      {(d.rut || d.groupName) && <div className="text-xs text-muted-foreground">{[d.groupName, d.rut].filter(Boolean).join(' · ')}</div>}
                    </Td>
                    <Td muted>{d.email ?? d.phone ?? '—'}</Td>
                    <Td right>{formatCurrency(d.overdue)}</Td>
                    <Td right muted>{d.overdueCharges}</Td>
                    <Td muted>{fmtDay(d.oldestDueIso)}</Td>
                    <Td right>{d.daysLate}</Td>
                    <Td>{d.isActive ? <StatusBadge tone="danger">Moroso</StatusBadge> : <StatusBadge tone="neutral">De baja</StatusBadge>}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
