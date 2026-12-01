import { es } from './messages/es';
import { en } from './messages/en';
import { pt } from './messages/pt';
import { DEFAULT_LOCALE, type Locale } from './locales';
import type { MessageKey, Messages, MessageVars } from './types';

const CATALOG: Record<Locale, Messages> = { es, en, pt };

export function getMessages(locale: Locale): Messages {
  return CATALOG[locale] ?? CATALOG[DEFAULT_LOCALE];
}

/** Reemplaza `{nombre}` por su valor; una variable que no llegó queda tal cual (se nota al probar). */
export function interpolate(template: string, vars?: MessageVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export type Translator = (key: MessageKey, vars?: MessageVars) => string;

/**
 * `t('sección.clave', vars)`. Una clave vacía en la traducción cae al español,
 * nunca a la clave cruda: la pantalla jamás muestra «shell.logout».
 */
export function createTranslator(messages: Messages): Translator {
  return (key, vars) => {
    const [section, name] = key.split('.') as [keyof Messages, string];
    const own = (messages[section] as Record<string, string> | undefined)?.[name];
    const fallback = (es[section] as Record<string, string>)[name];
    return interpolate(own || fallback || key, vars);
  };
}

export function translatorFor(locale: Locale): Translator {
  return createTranslator(getMessages(locale));
}
