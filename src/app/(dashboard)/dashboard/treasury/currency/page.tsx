import { can, getAuthContext } from '@/lib/auth/guards';
import { PageHeader } from '@/components/ui/PageHeader';
import CurrencyClient from '@/components/treasury/CurrencyClient';
import { getRateBook } from '@/modules/currency/services/rates.service';
import { readDisplayCurrency } from '@/modules/currency/display';

export const metadata = { title: 'Monedas y tipo de cambio' };

export default async function CurrencyPage() {
  const context = await getAuthContext();
  const [book, displayCurrency] = await Promise.all([getRateBook(context.companyId, context.baseCurrency), readDisplayCurrency(context.baseCurrency)]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tesorería"
        title="Monedas y tipo de cambio"
        description="Convierte entre las monedas del mundo y elige en cuál ver los montos de Tesorería. Los tipos de cambio se actualizan solos cada día y puedes fijar el tuyo. Todo lo guardado sigue en la moneda base de tu empresa."
      />
      <CurrencyClient
        base={book.base}
        rates={book.ratePerUnit}
        manual={book.manual}
        providerUpdatedAt={book.providerUpdatedAt?.toISOString() ?? null}
        displayCurrency={displayCurrency}
        canWrite={can(context, 'treasury:write')}
      />
    </div>
  );
}
