'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { Coins } from 'lucide-react';
import { buildDisplayMoney } from '@/lib/currency/display';
import { currencyName, formatMoney } from '@/lib/currency/codes';

interface MoneyContextValue {
  currency: string;
  formatCurrency: (clp: number) => string;
}

const baseMoney = buildDisplayMoney('CLP', null);
const MoneyContext = createContext<MoneyContextValue>({ currency: baseMoney.currency, formatCurrency: baseMoney.formatCurrency });

/** `formatCurrency` que respeta la moneda de visualización elegida (pesos si no hay proveedor). */
export function useMoney(): MoneyContextValue {
  return useContext(MoneyContext);
}

interface ProviderProps {
  currency: string;
  clpPerUnit: number;
  children: ReactNode;
}

export function DisplayCurrencyProvider({ currency, clpPerUnit, children }: ProviderProps) {
  const value = useMemo(() => {
    const money = buildDisplayMoney(currency, clpPerUnit);
    return { currency: money.currency, formatCurrency: money.formatCurrency };
  }, [currency, clpPerUnit]);

  return (
    <MoneyContext.Provider value={value}>
      {value.currency !== 'CLP' && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">
          <Coins className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            Viendo los montos en <strong>{currencyName(value.currency)} ({value.currency})</strong> al tipo de cambio de hoy (1 {value.currency} = {formatMoney(clpPerUnit, 'CLP')}).
            Los formularios de pago y la conciliación siguen en pesos chilenos.
          </span>
          <Link href="/dashboard/treasury/currency" className="font-medium underline underline-offset-2">Cambiar moneda</Link>
        </div>
      )}
      {children}
    </MoneyContext.Provider>
  );
}
