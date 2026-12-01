import { notFound } from 'next/navigation';
import PersonDetailClient from '@/components/member-billing/PersonDetailClient';
import { can, getAuthContext } from '@/lib/auth/guards';
import { todayIso } from '@/lib/member-billing/calc';
import { listBankAccounts } from '@/modules/treasury/services/banks.service';
import * as service from '@/modules/member-billing/services/member-billing.service';

export const metadata = { title: 'Ficha de Socios y Cobros' };
export const dynamic = 'force-dynamic';

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAuthContext();
  const [detail, groups, banks] = await Promise.all([
    service.getPersonDetail(context.companyId, id),
    service.listGroups(context.companyId),
    // Los datos de las cuentas bancarias solo los ve quien puede ver Tesorería.
    can(context, 'treasury:read') ? listBankAccounts(context.companyId) : Promise.resolve([]),
  ]);
  if (!detail) notFound();
  return <PersonDetailClient detail={detail} groups={groups.map((g) => ({ id: g.id, name: g.name }))} bankAccounts={banks.map((b) => ({ id: b.id, label: `${b.name} · ${b.accountNumber}` }))} today={todayIso()} canWrite={can(context, 'memberbilling:write')} />;
}
