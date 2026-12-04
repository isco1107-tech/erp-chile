'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useConfirm } from '@/components/ui/confirm-provider';
import { useI18n } from '@/components/i18n/I18nProvider';
import { allCurrencyCodes } from '@/lib/currency/codes';
import { allCountryCodes, countryName, CHILE } from '@/lib/country';
import { saveCountryCurrencyAction } from '@/modules/currency/actions/country.actions';

interface Props {
  countryCode: string;
  baseCurrency: string;
  taxName: string;
  taxRateBps: number;
  /** La empresa ya tiene documentos, pagos, asientos o precios: cambiar la moneda base congela ese historial. */
  hasMoneyData?: boolean;
}

/**
 * País, moneda base e impuesto de la empresa. Toda empresa lo elige (no
 * depende de Multimoneda): el país decide si aplica lo tributario chileno, y la
 * moneda base, en qué se guarda cada monto.
 */
export default function CountryCurrencyForm({ hasMoneyData = false, ...initial }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const { t, locale } = useI18n();
  const [pending, startTransition] = useTransition();
  const [countryCode, setCountryCode] = useState(initial.countryCode);
  const [baseCurrency, setBaseCurrency] = useState(initial.baseCurrency);
  const [taxName, setTaxName] = useState(initial.taxName);
  const [taxRate, setTaxRate] = useState(String(initial.taxRateBps / 100).replace('.', ','));
  const isChile = countryCode === CHILE;

  const countries = useMemo(() => allCountryCodes(locale).map((code) => ({ code, name: countryName(code, locale) })), [locale]);
  const currencies = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: 'currency' });
    return allCurrencyCodes().map((code) => ({ code, name: names.of(code) ?? code }));
  }, [locale]);
  const selectedCountryName = countries.find((country) => country.code === countryCode)?.name ?? countryCode;
  // Una empresa de otro país que sigue en pesos chilenos casi siempre olvidó cambiar la moneda.
  const currencyMismatch = !isChile && baseCurrency === 'CLP';

  async function save() {
    const changesChile = (initial.countryCode === CHILE) !== isChile;
    if (changesChile) {
      const ok = await confirm({
        title: isChile ? t('country.enterChileTitle') : t('country.leaveChileTitle', { country: selectedCountryName }),
        description: isChile ? t('country.enterChileDescription') : t('country.leaveChileDescription'),
        confirmLabel: t('country.confirm'),
        destructive: false,
      });
      if (!ok) return;
    }
    const changesBase = baseCurrency !== initial.baseCurrency;
    if (changesBase && hasMoneyData) {
      const ok = await confirm({
        title: t('country.changeBaseTitle', { from: initial.baseCurrency, to: baseCurrency }),
        description: t('country.changeBaseDescription', { from: initial.baseCurrency, to: baseCurrency }),
        confirmLabel: t('country.changeBaseConfirm'),
        destructive: true,
      });
      if (!ok) return;
    }
    const taxRatePercent = Number(taxRate.replace(',', '.'));
    startTransition(async () => {
      const result = await saveCountryCurrencyAction({ countryCode, baseCurrency, taxName, taxRatePercent: Number.isFinite(taxRatePercent) ? taxRatePercent : -1, acceptFrozenHistory: changesBase && hasMoneyData });
      if (result.success) {
        toast.success(t('country.savedMessage'));
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <section className="max-w-2xl space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="pais-moneda-titulo">
      <div>
        <h2 id="pais-moneda-titulo" className="text-base font-semibold">{t('country.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('country.description')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="pais">{t('country.country')}</Label>
          <select id="pais" className={nativeSelectClass} value={countryCode} onChange={(event) => setCountryCode(event.target.value)}>
            {countries.map((country) => (
              <option key={country.code} value={country.code}>{country.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="moneda-base">{t('country.baseCurrency')}</Label>
          <select id="moneda-base" className={nativeSelectClass} value={baseCurrency} onChange={(event) => setBaseCurrency(event.target.value)}>
            {currencies.map((currency) => (
              <option key={currency.code} value={currency.code}>{currency.code} · {currency.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="impuesto-nombre">{t('country.taxName')}</Label>
          <Input id="impuesto-nombre" value={isChile ? 'IVA' : taxName} disabled={isChile} onChange={(event) => setTaxName(event.target.value)} maxLength={20} placeholder={t('country.taxNamePlaceholder')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="impuesto-tasa">{t('country.taxRate')}</Label>
          <Input id="impuesto-tasa" inputMode="decimal" value={isChile ? '19' : taxRate} disabled={isChile} onChange={(event) => setTaxRate(event.target.value)} placeholder={t('country.taxRatePlaceholder')} />
        </div>
      </div>
      {isChile && <p className="text-xs text-muted-foreground">{t('country.chileTaxNote')}</p>}
      {currencyMismatch && (
        <p role="status" className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
          {t('country.currencyMismatch', { currency: baseCurrency, country: selectedCountryName })}
        </p>
      )}
      <Button type="button" disabled={pending} onClick={() => void save()}>{pending ? t('common.saving') : t('country.saveButton')}</Button>
    </section>
  );
}
