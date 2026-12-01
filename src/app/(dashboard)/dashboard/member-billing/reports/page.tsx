import BillingReportClient from '@/components/member-billing/BillingReportClient';
import { getAuthContext } from '@/lib/auth/guards';
import { todayIso } from '@/lib/member-billing/calc';
import { addPeriods, parseGroupParam, parsePeriod, periodLabel } from '@/lib/member-billing/report';
import { listGroups } from '@/modules/member-billing/services/member-billing.service';
import { loadBillingReport } from '@/modules/member-billing/services/report.service';

export const metadata = { title: 'Reportes de Socios y Cobros' };
export const dynamic = 'force-dynamic';

/** Meses que se pueden elegir: los últimos 24, del más reciente al más antiguo. */
const MONTH_OPTIONS = 24;

export default async function MemberBillingReportsPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[]; grupo?: string | string[] }> }) {
  const { mes, grupo } = await searchParams;
  const context = await getAuthContext();
  const today = todayIso();
  // El mismo `parsePeriod` que usa la descarga: pantalla y Excel muestran siempre el mismo mes.
  const period = parsePeriod(typeof mes === 'string' ? mes : null, today);
  const [report, groups] = await Promise.all([
    loadBillingReport(context.companyId, period, new Date(), parseGroupParam(typeof grupo === 'string' ? grupo : null)),
    listGroups(context.companyId),
  ]);
  const current = today.slice(0, 7);
  const months = Array.from({ length: MONTH_OPTIONS }, (_, i) => {
    const value = addPeriods(current, -i);
    return { value, label: periodLabel(value) };
  });
  return <BillingReportClient report={report} months={months} groups={groups.map((g) => ({ id: g.id, name: g.name }))} />;
}
