'use client';

import * as React from 'react';
import { Input } from './input';
import { cn } from '@/lib/utils';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { currencyDecimals, currencySymbol } from '@/lib/currency/codes';

export interface CurrencyInputProps extends Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> {
  /** Monto en la unidad menor de la moneda base de la empresa (pesos enteros en CLP, centavos en USD…). */
  value: number;
  onChange: (value: number) => void;
}


/** Descarta todo lo que no sea dígito y los ceros a la izquierda sobrantes. */
function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

/** Los dígitos tecleados SON la unidad menor: con 2 decimales, «1234» se ve «12,34» (como una caja registradora). */
function formatDigits(digits: string, decimals: number): string {
  if (digits === '') return '';
  return new Intl.NumberFormat('es-CL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(digits) / 10 ** decimals);
}

/**
 * Monto en la moneda base de la empresa: agrupa miles mientras se escribe y
 * descarta cualquier carácter que no sea dígito, así que nunca deja entrar una
 * coma o un punto por error. En CLP (sin decimales) se ve igual que siempre; en
 * monedas con centavos los dos últimos dígitos son los decimales.
 */
export function CurrencyInput({ value, onChange, className, ...props }: CurrencyInputProps) {
  const { base } = useMoney();
  const decimals = currencyDecimals(base);
  const [digits, setDigits] = React.useState(() => (value ? String(Math.round(value)) : ''));

  // Sincroniza cuando el valor cambia desde afuera (ej. al cargar un producto
  // para editar). Comparar contra el número ya tecleado evita pisar lo que el
  // usuario está escribiendo si el padre re-renderiza con el mismo valor.
  React.useEffect(() => {
    const current = digits === '' ? 0 : Number(digits);
    if (current !== value) setDigits(value ? String(Math.round(value)) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = digitsOnly(e.target.value);
    setDigits(next);
    onChange(next === '' ? 0 : Number(next));
  }

  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
        {currencySymbol(base)}
      </span>
      <Input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={formatDigits(digits, decimals)}
        onChange={handleChange}
        className={cn('pl-6', className)}
        {...props}
      />
    </div>
  );
}
