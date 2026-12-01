'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useT } from '@/components/i18n/I18nProvider';
import { LOCALE_LABELS, SUPPORTED_LOCALES, isLocale, type Locale } from '@/lib/i18n/locales';
import { saveMyLocaleAction } from '@/lib/actions/language-region';

const COMPANY_DEFAULT = '';

/** Idioma personal del panel (Mi Perfil). Vacío = el de la empresa. */
export default function MyLanguageCard({ userLocale, companyLocale }: { userLocale: Locale | null; companyLocale: Locale }) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState<string>(userLocale ?? COMPANY_DEFAULT);

  function save() {
    startTransition(async () => {
      const result = await saveMyLocaleAction({ locale: isLocale(value) ? value : null });
      if (result.success) {
        toast.success(t('profileLanguage.savedMessage'));
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="mi-idioma-titulo">
      <div>
        <h2 id="mi-idioma-titulo" className="font-semibold">{t('profileLanguage.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('profileLanguage.description')}</p>
      </div>
      <div className="max-w-sm space-y-1.5">
        <Label htmlFor="mi-idioma">{t('profileLanguage.label')}</Label>
        <select id="mi-idioma" className={nativeSelectClass} value={value} onChange={(event) => setValue(event.target.value)}>
          <option value={COMPANY_DEFAULT}>{t('common.companyDefault', { language: LOCALE_LABELS[companyLocale] })}</option>
          {SUPPORTED_LOCALES.map((code) => (
            <option key={code} value={code}>{LOCALE_LABELS[code]}</option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">{t('profileLanguage.partialNotice')}</p>
      <Button type="button" disabled={pending} onClick={save}>{pending ? t('common.saving') : t('profileLanguage.saveButton')}</Button>
    </section>
  );
}
