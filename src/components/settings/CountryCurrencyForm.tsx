'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { allCurrencyCodes, currencyName } from '@/lib/currency/codes';
import { allCountryCodes, countryName } from '@/lib/country';
import { saveCountryCurrencyAction } from '@/modules/currency/actions/country.actions';

interface Props {
  countryCode: string;
  baseCurrency: string;
  taxName: string;
  taxRateBps: number;
}

export default function CountryCurrencyForm(initial: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [countryCode, setCountryCode] = useState(initial.countryCode);
  const [baseCurrency, setBaseCurrency] = useState(initial.baseCurrency);
  const [taxName, setTaxName] = useState(initial.taxName);
  const [taxRate, setTaxRate] = useState(String(initial.taxRateBps / 100).replace('.', ','));
  const isChile = countryCode === 'CL';

  function save() {
    const taxRatePercent = Number(taxRate.replace(',', '.'));
    startTransition(async () => {
      const result = await saveCountryCurrencyAction({ countryCode, baseCurrency, taxName, taxRatePercent: Number.isFinite(taxRatePercent) ? taxRatePercent : -1 });
      if (result.success) {
        toast.success(result.message ?? 'Guardado');
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="pais-moneda-titulo">
      <div>
        <h2 id="pais-moneda-titulo" className="text-base font-semibold">País y moneda base</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          En Chile se activan el SII, las facturas electrónicas, el F29, el RCV, los honorarios y las remuneraciones. En cualquier otro país la empresa trabaja en su propia moneda y con su propio impuesto, sin esos módulos. La moneda base se elige antes de registrar movimientos: después no se puede cambiar.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="pais">País</Label>
          <select id="pais" className={nativeSelectClass} value={countryCode} onChange={(event) => setCountryCode(event.target.value)}>
            {allCountryCodes().map((code) => (
              <option key={code} value={code}>{countryName(code)}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="moneda-base">Moneda base</Label>
          <select id="moneda-base" className={nativeSelectClass} value={baseCurrency} onChange={(event) => setBaseCurrency(event.target.value)}>
            {allCurrencyCodes().map((code) => (
              <option key={code} value={code}>{code} · {currencyName(code)}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="impuesto-nombre">Nombre del impuesto a las ventas</Label>
          <Input id="impuesto-nombre" value={isChile ? 'IVA' : taxName} disabled={isChile} onChange={(event) => setTaxName(event.target.value)} maxLength={20} placeholder="IVA, VAT, ITBIS…" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="impuesto-tasa">Tasa del impuesto (%)</Label>
          <Input id="impuesto-tasa" inputMode="decimal" value={isChile ? '19' : taxRate} disabled={isChile} onChange={(event) => setTaxRate(event.target.value)} placeholder="Ej.: 16" />
        </div>
      </div>
      {isChile && <p className="text-xs text-muted-foreground">En Chile el impuesto es el IVA del SII (19%) y no se edita.</p>}
      <Button type="button" disabled={pending} onClick={save}>Guardar país y moneda</Button>
    </section>
  );
}
