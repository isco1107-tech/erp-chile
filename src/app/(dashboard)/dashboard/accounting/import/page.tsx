import JournalImportClient from '@/components/accounting/JournalImportClient';
import { PageAccessNotice } from '@/components/shared/PageAccessNotice';
import { can, getAuthContext } from '@/lib/auth/guards';

export const metadata = { title: 'Importar asientos — Contabilidad' };
export const dynamic = 'force-dynamic';

export default async function AccountingImportPage() {
  const context = await getAuthContext();
  // Contabiliza asientos: exige el permiso de asientos manuales, no solo ver los libros.
  if (!can(context, 'accounting:manual_entry')) return <PageAccessNotice denied="permission" />;
  return <JournalImportClient />;
}
