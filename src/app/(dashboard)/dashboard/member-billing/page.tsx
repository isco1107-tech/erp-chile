import MemberBillingClient from '@/components/member-billing/MemberBillingClient';
import { can, getAuthContext } from '@/lib/auth/guards';
import * as service from '@/modules/member-billing/services/member-billing.service';

export const metadata = { title: 'Socios y Cobros' };
export const dynamic = 'force-dynamic';

export default async function MemberBillingPage() {
  const context = await getAuthContext();
  const [overview, people, groups, settings] = await Promise.all([
    service.getOverview(context.companyId),
    service.listPeople(context.companyId),
    service.listGroups(context.companyId),
    service.getSettings(context.companyId),
  ]);
  return <MemberBillingClient overview={overview} people={people} groups={groups} settings={settings} canWrite={can(context, 'memberbilling:write')} />;
}
