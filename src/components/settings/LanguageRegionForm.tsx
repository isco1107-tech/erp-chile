'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useI18n } from '@/components/i18n/I18nProvider';
import { LOCALE_LABELS, SUPPORTED_LOCALES, intlLocaleTag, type Locale } from '@/lib/i18n/locales';
import { allTimeZones, timeZoneOffsetLabel } from '@/lib/i18n/timezones';
import { saveCompanyLanguageRegionAction } from '@/lib/actions/language-region';

const SAMPLE_DATE = new Date(Date.UTC(2026, 11, 31, 18, 30));

interface Props {
  locale: Locale;
  timeZone: string;
  countryCode: string;
}

/** Idioma predeterminado y zona horaria de la empresa (Configuración → Perfil de Empresa). */
export default function LanguageRegionForm(initial: Props) {
  const router = useRouter();
  const { t, locale: viewerLocale } = useI18n();
  const [pending, startTransition] = useTransition();
  const [locale, setLocale] = useState<Locale>(initial.locale);
  const [timeZone, setTimeZone] = useState(initial.timeZone);

  const zones = useMemo(() => allTimeZones(), []);
  // La zona del equipo solo existe en el navegador: se lee después de montar (el servidor no la conoce).
  const [deviceZone, setDeviceZone] = useState<string | null>(null);
  useEffect(() => {
    try {
      setDeviceZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {
      setDeviceZone(null);
    }
  }, []);
  const countryName = useMemo(() => {
    try {
      return new Intl.DisplayNames([viewerLocale], { type: 'region' }).of(initial.countryCode) ?? initial.countryCode;
    } catch {
      return initial.countryCode;
    }
  }, [viewerLocale, initial.countryCode]);
  const preview = useMemo(() => {
    try {
      // Fecha fija de ejemplo: la misma en el servidor y en el navegador.
      return new Intl.DateTimeFormat(intlLocaleTag(locale, initial.countryCode), { dateStyle: 'full', timeStyle: 'short', timeZone }).format(SAMPLE_DATE);
    } catch {
      return '';
    }
  }, [locale, timeZone, initial.countryCode]);

  function save() {
    startTransition(async () => {
      const result = await saveCompanyLanguageRegionAction({ locale, timeZone });
      if (result.success) {
        toast.success(t('region.savedMessage'));
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <section className="max-w-2xl space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="idioma-region-titulo">
      <div>
        <h2 id="idioma-region-titulo" className="text-base font-semibold">{t('region.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('region.description')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="idioma-empresa">{t('region.language')}</Label>
          <select id="idioma-empresa" className={nativeSelectClass} value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
            {SUPPORTED_LOCALES.map((code) => (
              <option key={code} value={code}>{LOCALE_LABELS[code]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="zona-horaria">{t('region.timeZone')}</Label>
          <select id="zona-horaria" className={nativeSelectClass} value={timeZone} onChange={(event) => setTimeZone(event.target.value)}>
            {zones.map((zone) => (
              <option key={zone} value={zone}>{zone.replace(/_/g, ' ')} {timeZoneOffsetLabel(zone)}</option>
            ))}
          </select>
          {deviceZone && deviceZone !== timeZone && zones.includes(deviceZone) && (
            <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => setTimeZone(deviceZone)}>
              {t('region.useDeviceTimeZone', { zone: deviceZone.replace(/_/g, ' ') })}
            </button>
          )}
        </div>
      </div>
      <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
        <p><span className="text-muted-foreground">{t('region.country')}:</span> <span className="font-medium">{countryName}</span></p>
        <p className="mt-1 text-xs text-muted-foreground">{t('region.countryHint')}</p>
      </div>
      {preview && <p className="text-xs text-muted-foreground">{t('region.preview', { date: preview })}</p>}
      <Button type="button" disabled={pending} onClick={save}>{pending ? t('common.saving') : t('region.saveButton')}</Button>
    </section>
  );
}
