import type { ReactNode } from 'react';
import type { CompanyFeatureFlags } from '@/lib/auth/modules';
import { getDisplayMoney } from '@/modules/currency/money';
import { DisplayCurrencyProvider } from './DisplayCurrencyProvider';

/**
 * Da a todo el panel la moneda base de la empresa y, si eligió otra, la de
 * visualización (`useMoney`). Va en el layout del dashboard.
 */
export default async function DisplayCurrencyScope({
  companyId,
  features,
  baseCurrency,
  taxName,
  taxRateBps,
  children,
}: {
  companyId: string;
  features: CompanyFeatureFlags;
  baseCurrency: string;
  taxName: string;
  taxRateBps: number;
  children: ReactNode;
}) {
  const money = await getDisplayMoney(companyId, features, baseCurrency);
  return (
    <DisplayCurrencyProvider base={money.base} currency={money.currency} ratePerUnit={money.ratePerUnit} taxName={taxName} taxRateBps={taxRateBps}>
      {children}
    </DisplayCurrencyProvider>
  );
}
