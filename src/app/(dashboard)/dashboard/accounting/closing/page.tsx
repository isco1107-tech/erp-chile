import { CalendarCheck2 } from 'lucide-react';
import type { AccountingPeriodStatus } from '@prisma/client';
import { checkPageAccess } from '@/lib/auth/guards';
import { PageAccessNotice } from '@/components/shared/PageAccessNotice';
import { getBaseMoney } from '@/modules/currency/server-money';
import { MONTH_LABELS } from '@/components/accounting/period';
import { getClosingOverview, type YearMonth } from '@/modules/accounting/services/period-closing.service';
import { ClosePeriodButton, ReopenPeriodForm } from '@/components/accounting/PeriodClosingActions';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Tone } from '@/components/ui/tone';

export const metadata = { title: 'Cierre de mes' };

const STATUS_BADGE: Record<AccountingPeriodStatus, { label: string; tone: Tone }> = {
  OPEN: { label: 'Abierto', tone: 'warning' },
  CLOSED: { label: 'Cerrado', tone: 'success' },
  LOCKED: { label: 'Bloqueado', tone: 'neutral' },
};

const monthName = ({ year, month }: YearMonth) => `${MONTH_LABELS[month - 1]} ${year}`;

const dateFormat = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' });

function formatRate(basisPoints: number): string {
  return `${(basisPoints / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })}%`;
}

export default async function AccountingClosingPage() {
  const { formatCurrency } = await getBaseMoney();
  const access = await checkPageAccess('accounting:close_period');
  if (access.denied) return <PageAccessNotice denied={access.denied} />;
  const { plan, rows, pendingF29 } = await getClosingOverview(access.context.companyId);
  const next = plan.nextToClose;
  const lastClosed = plan.lastClosed;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Contabilidad"
        title="Cierre de mes"
        description="Cerrar un mes impide registrar asientos nuevos en él y congela su F29 con la tasa de PPM vigente. Los meses se cierran en orden y solo se reabre el último cerrado."
      />

      <section className="rounded-xl border border-border bg-card p-5 shadow-card">
        {next ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Próximo mes por cerrar</p>
                <h2 className="text-lg font-semibold">{monthName(next)}</h2>
              </div>
              <ClosePeriodButton year={next.year} month={next.month} label={monthName(next)} />
            </div>
            {pendingF29 && (
              <div>
                <p className="text-sm text-muted-foreground">
                  F29 que quedará congelado (calculado ahora con la tasa de PPM {formatRate(pendingF29.ppmRateBasisPoints)}):
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">Débito fiscal</dt>
                    <dd className="font-semibold">{formatCurrency(pendingF29.debitVat)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Crédito fiscal</dt>
                    <dd className="font-semibold">{formatCurrency(pendingF29.creditVat)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">PPM</dt>
                    <dd className="font-semibold">{formatCurrency(pendingF29.ppmAmount)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Impuesto determinado</dt>
                    <dd className="font-semibold">{formatCurrency(pendingF29.determinedTax)}</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        ) : (
          <EmptyState
            icon={<CalendarCheck2 className="size-10 text-muted-foreground/50" aria-hidden="true" />}
            title="Todo al día"
            description="Todos los meses terminados están cerrados. El mes en curso se podrá cerrar cuando termine."
          />
        )}
      </section>

      <section className="relative min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-card">
        <h2 className="border-b border-border px-5 py-3 font-semibold">Períodos contables</h2>
        {rows.length === 0 ? (
          <EmptyState title="Sin períodos todavía" description="Un mes aparece aquí cuando recibe su primer asiento." />
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-2 font-medium">Mes</th>
                  <th className="px-3 py-2 text-right font-medium">Asientos</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                  <th className="px-3 py-2 font-medium">Cerrado</th>
                  <th className="px-5 py-2 text-right font-medium"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => {
                  const badge = STATUS_BADGE[row.status];
                  const canReopen =
                    row.status === 'CLOSED' && lastClosed !== null && lastClosed.year === row.year && lastClosed.month === row.month;
                  return (
                    <tr key={`${row.year}-${row.month}`}>
                      <td className="whitespace-nowrap px-5 py-2.5 font-medium">{monthName(row)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{row.entryCount}</td>
                      <td className="px-3 py-2.5">
                        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                        {row.closedAt ? `${dateFormat.format(row.closedAt)}${row.closedByName ? ` · ${row.closedByName}` : ''}` : '—'}
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex justify-end">
                          {canReopen && <ReopenPeriodForm year={row.year} month={row.month} label={monthName(row)} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
