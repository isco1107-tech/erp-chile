import type { Metadata } from 'next';
import AcademyPaymentForm from '@/components/academy/AcademyPaymentForm';
import { PublicStatus } from '@/components/public/PublicShell';
import { findPaymentStudent, getAcademyPaymentPortal } from '@/modules/academy/services/academy-payment.service';

export const metadata: Metadata = { title: 'Mensualidades de Academia', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

export default async function AcademyPaymentsPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ mes?: string }> }) {
  const [{ token }, { mes }] = await Promise.all([params, searchParams]);
  const student = await findPaymentStudent(token);
  if (!student) return <PublicStatus accent="violet" variant="error" title="Enlace de pago no disponible" message="Pide a la academia que revise tu ficha o te comparta el enlace vigente." />;
  const portal = await getAcademyPaymentPortal(student);
  return <AcademyPaymentForm portal={portal} token={token} initialPeriod={mes} />;
}
