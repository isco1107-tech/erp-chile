import type { ReactNode } from 'react';
import { getAuthContext } from '@/lib/auth/guards';
import { getDisplayMoney } from '@/modules/currency/money';
import { DisplayCurrencyProvider } from './DisplayCurrencyProvider';

/**
 * Envuelve una sección del panel para que sus pantallas de cliente muestren los
 * montos en la moneda elegida (`useMoney`). Sin Multimoneda es transparente.
 */
export default async function DisplayCurrencyScope({ children }: { children: ReactNode }) {
  const context = await getAuthContext();
  const money = await getDisplayMoney(context.companyId, context.features);
  return (
    <DisplayCurrencyProvider currency={money.currency} clpPerUnit={money.clpPerUnit}>
      {children}
    </DisplayCurrencyProvider>
  );
}
