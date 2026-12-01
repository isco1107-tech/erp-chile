import ImportClient from '@/components/member-billing/ImportClient';
import { PageAccessNotice } from '@/components/shared/PageAccessNotice';
import { can, getAuthContext } from '@/lib/auth/guards';

export const metadata = { title: 'Importar personas — Socios y Cobros' };
export const dynamic = 'force-dynamic';

export default async function MemberBillingImportPage() {
  const context = await getAuthContext();
  // Importar crea personas, mensualidades y cobros: exige escritura, no solo lectura.
  if (!can(context, 'memberbilling:write')) return <PageAccessNotice denied="permission" />;
  return <ImportClient />;
}
