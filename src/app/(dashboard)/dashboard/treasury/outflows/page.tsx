import { ArrowUpRight, Repeat, Route } from 'lucide-react';
import { can, getAuthContext } from '@/lib/auth/guards';
import { moduleEnabled } from '@/lib/auth/modules';
import { PageHeader } from '@/components/ui/PageHeader';
import { KpiCard } from '@/components/ui/KpiCard';
import { getDisplayMoney } from '@/modules/currency/money';
import OutflowsClient from '@/components/treasury/OutflowsClient';
import { listBankAccounts } from '@/modules/treasury/services/banks.service';
import { listExpenseAccounts, listOutflows, listTraceablePayments } from '@/modules/treasury/services/outflows.service';

export const metadata = { title: 'Egresos de Tesorería' };
export const dynamic = 'force-dynamic';

export default async function OutflowsPage() {
  const context = await getAuthContext();
  const { formatCurrency } = await getDisplayMoney(context.companyId, context.features, context.baseCurrency);
  const canTrace = moduleEnabled(context.features, 'hasMemberBilling') && can(context, 'memberbilling:read');
  const [outflows, banks, accounts, payments] = await Promise.all([
    listOutflows(context.companyId, { includeVoided: true }),
    listBankAccounts(context.companyId),
    context.features.hasAccounting ? listExpenseAccounts(context.companyId) : Promise.resolve([]),
    canTrace ? listTraceablePayments(context.companyId) : Promise.resolve([]),
  ]);
  const active = outflows.filter((o) => o.status === 'ACTIVE');
  const expenses = active.filter((o) => o.kind === 'EXPENSE').reduce((sum, o) => sum + o.amount, 0);
  const transfers = active.filter((o) => o.kind === 'TRANSFER').reduce((sum, o) => sum + o.amount, 0);
  const traced = active.reduce((sum, o) => sum + o.sources.reduce((s, x) => s + x.amount, 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tesorería"
        title="Egresos de Tesorería"
        description="Registra la plata que sale de la caja o del banco sin un documento de compra: un pago, un traspaso a otra cuenta o un depósito. Si quieres, deja la trazabilidad de qué cobros la financiaron y adjunta el comprobante de la transferencia."
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label="Pagos a terceros" value={formatCurrency(expenses)} icon={ArrowUpRight} tone="warning" hint="Egresos vigentes" />
        <KpiCard label="Traspasos propios" value={formatCurrency(transfers)} icon={Repeat} tone="info" hint="Entre tus cuentas y caja" />
        <KpiCard label="Dinero trazado" value={formatCurrency(traced)} icon={Route} tone="accent" hint="Atado a cobros de Socios y Cobros" />
      </div>
      <OutflowsClient
        outflows={outflows}
        bankAccounts={banks.filter((b) => b.isActive).map((b) => ({ id: b.id, label: `${b.name} · ${b.accountNumber}` }))}
        expenseAccounts={accounts}
        traceablePayments={payments}
        ledgerActive={Boolean(context.features.hasAccounting)}
        canWrite={can(context, 'treasury:write')}
      />
    </div>
  );
}
