/**
 * Idiomas del panel. El español es el idioma fuente (todo texto nace en
 * español); el resto son traducciones con la MISMA forma, que el compilador
 * exige completas (`messages/*.ts`).
 *
 * El idioma solo cambia los TEXTOS. Los montos siguen el formato del país de
 * la empresa (`$1.250.000` en Chile aunque la persona use el panel en inglés):
 * cambiar el separador de miles según el idioma haría que la misma cifra se
 * leyera distinto en la misma empresa.
 */
export const SUPPORTED_LOCALES = ['es', 'en', 'pt'] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'es';

/** Nombre de cada idioma en su propio idioma (así lo reconoce quien lo habla). */
export const LOCALE_LABELS: Record<Locale, string> = {
  es: 'Español',
  en: 'English',
  pt: 'Português',
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/** El de la persona si eligió uno válido; si no, el de la empresa; si no, español. */
export function resolveLocale(userLocale: string | null | undefined, companyLocale: string | null | undefined): Locale {
  if (isLocale(userLocale)) return userLocale;
  if (isLocale(companyLocale)) return companyLocale;
  return DEFAULT_LOCALE;
}

/**
 * Etiqueta BCP 47 para `Intl` al mostrar FECHAS y nombres (países, monedas):
 * idioma de la persona + país de la empresa (`en-CL`, `pt-BR`, `es-MX`).
 */
export function intlLocaleTag(locale: Locale, countryCode: string | null | undefined): string {
  const country = (countryCode ?? '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return locale;
  const tag = `${locale}-${country}`;
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([tag]).length > 0 ? tag : locale;
  } catch {
    return locale;
  }
}
