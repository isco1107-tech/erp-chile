'use client';

import { AlertTriangle } from 'lucide-react';
import { currenciesBetween, type MoneyAt } from '@/lib/currency/eras';
import { useMoney } from './DisplayCurrencyProvider';

/**
 * Aviso de que lo que se ve junto está en monedas distintas: la empresa cambió
 * su moneda base y lo anterior quedó congelado en la moneda de entonces. Los
 * registros se muestran cada uno en la suya, pero un TOTAL suma cifras sueltas
 * sin convertir. No dibuja nada si el rango (`from`–`to`, sin límites si se omite) cae en una sola moneda.
 */
export function MixedCurrencyNotice({ from, to }: { from?: MoneyAt; to?: MoneyAt }) {
  const { eras } = useMoney();
  const currencies = currenciesBetween(eras, from, to);
  if (currencies.length < 2) return null;
  return (
    <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        Esta vista incluye registros en {currencies.join(' y ')}: la empresa cambió su moneda base y lo anterior se conserva en la moneda de entonces, sin convertir.
        Cada registro se muestra en su moneda, pero los totales suman montos de monedas distintas: no los uses para comparar.
      </span>
    </div>
  );
}
