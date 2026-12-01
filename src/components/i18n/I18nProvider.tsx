'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n/locales';
import { DEFAULT_TIME_ZONE } from '@/lib/i18n/timezones';
import { createTranslator, getMessages, type Translator } from '@/lib/i18n/translate';
import type { Messages } from '@/lib/i18n/types';

interface I18nValue {
  locale: Locale;
  timeZone: string;
  /** Etiqueta BCP 47 para `Intl` (idioma de la persona + país de la empresa). */
  intlTag: string;
  messages: Messages;
  t: Translator;
  /** Fecha en el idioma de la persona y la zona horaria de la empresa. */
  formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (value: Date | string | number) => string;
}

function build(locale: Locale, timeZone: string, intlTag: string, messages: Messages): I18nValue {
  const format = (value: Date | string | number, options: Intl.DateTimeFormatOptions) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(intlTag, { timeZone, ...options }).format(date);
  };
  return {
    locale,
    timeZone,
    intlTag,
    messages,
    t: createTranslator(messages),
    formatDate: (value, options) => format(value, options ?? { dateStyle: 'medium' }),
    formatDateTime: (value) => format(value, { dateStyle: 'medium', timeStyle: 'short' }),
  };
}

// Fuera del panel (apps instalables, páginas públicas) no hay proveedor: español y Santiago, como siempre.
const I18nContext = createContext<I18nValue>(build(DEFAULT_LOCALE, DEFAULT_TIME_ZONE, 'es-CL', getMessages(DEFAULT_LOCALE)));

export function I18nProvider({
  locale,
  timeZone,
  intlTag,
  messages,
  children,
}: {
  locale: Locale;
  timeZone: string;
  intlTag: string;
  messages: Messages;
  children: ReactNode;
}) {
  const value = useMemo(() => build(locale, timeZone, intlTag, messages), [locale, timeZone, intlTag, messages]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

export function useT(): Translator {
  return useContext(I18nContext).t;
}
