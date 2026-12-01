'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { Coins } from 'lucide-react';
import { buildDisplayMoney } from '@/lib/currency/display';
import { currencyName, formatMoney } from '@/lib/currency/codes';

interface MoneyContextValue {
  /** Moneda base de la empresa (en la que está guardado todo). */
  base: string;
  /** Moneda en que se muestra (la base salvo que se haya elegido otra). */
  currency: string;
  /** Unidades base por unidad de `currency`. */
  ratePerUnit: number;
  /** Recibe un monto guardado (unidad menor de la base) y lo muestra con su símbolo. */
  formatCurrency: (stored: number) => string;
  /** Siempre en la moneda base (formularios y saldos que se pagan). */
  formatBase: (stored: number) => string;
  /** Impuesto a las ventas de la empresa: nombre y tasa en basis points (1900 = 19%). */
  taxName: string;
  taxRateBps: number;
}

const fallback = buildDisplayMoney('CLP', 'CLP', null);
const MoneyContext = createContext<MoneyContextValue>({ ...fallback, taxName: 'IVA', taxRateBps: 1900 });

/** `formatCurrency` que respeta la moneda base de la empresa y la moneda de visualización elegida. */
export function useMoney(): MoneyContextValue {
  return useContext(MoneyContext);
}

interface ProviderProps {
  base: string;
  currency: string;
  ratePerUnit: number;
  taxName: string;
  taxRateBps: number;
  children: ReactNode;
}

export function DisplayCurrencyProvider({ base, currency, ratePerUnit, taxName, taxRateBps, children }: ProviderProps) {
  const value = useMemo(() => {
    const money = buildDisplayMoney(base, currency, ratePerUnit);
    return { base: money.base, currency: money.currency, ratePerUnit: money.ratePerUnit, formatCurrency: money.formatCurrency, formatBase: money.formatBase, taxName, taxRateBps };
  }, [base, currency, ratePerUnit, taxName, taxRateBps]);
  return <MoneyContext.Provider value={value}>{children}</MoneyContext.Provider>;
}

/** Aviso de que los montos se ven convertidos; no dibuja nada si se ven en la moneda base. */
export function DisplayCurrencyBanner() {
  const { base, currency, ratePerUnit } = useMoney();
  if (currency === base) return null;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">
      <Coins className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span>
        Viendo los montos en <strong>{currencyName(currency)} ({currency})</strong> al tipo de cambio de hoy (1 {currency} = {formatMoney(ratePerUnit, base)}).
        Los formularios de pago y la conciliación siguen en {currencyName(base)}.
      </span>
      <Link href="/dashboard/treasury/currency" className="font-medium underline underline-offset-2">Cambiar moneda</Link>
    </div>
  );
}
