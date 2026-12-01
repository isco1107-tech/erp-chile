import { notFound } from 'next/navigation';
import PersonDetailClient from '@/components/member-billing/PersonDetailClient';
import { can, getAuthContext } from '@/lib/auth/guards';
import { todayIso } from '@/lib/member-billing/calc';
import * as service from '@/modules/member-billing/services/member-billing.service';

export const metadata = { title: 'Ficha de Socios y Cobros' };
export const dynamic = 'force-dynamic';

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getAuthContext();
  const [detail, groups] = await Promise.all([service.getPersonDetail(context.companyId, id), service.listGroups(context.companyId)]);
  if (!detail) notFound();
  return <PersonDetailClient detail={detail} groups={groups.map((g) => ({ id: g.id, name: g.name }))} today={todayIso()} canWrite={can(context, 'memberbilling:write')} />;
}
