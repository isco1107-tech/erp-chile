import { PageHeader } from '@/components/ui/PageHeader';
import ClubClient from '@/components/loyalty/ClubClient';

export const metadata = { title: 'Club de clientes' };

export default function LoyaltyClubPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Ventas"
        title="Club de clientes"
        description="Socios que juntan puntos al comprar en caja con su RUT y campañas de ofertas por correo a quienes aceptaron recibirlas."
      />
      <ClubClient />
    </div>
  );
}
