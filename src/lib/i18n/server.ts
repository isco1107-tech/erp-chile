import 'server-only';
import { getAuthContext } from '@/lib/auth/guards';
import { intlLocaleTag } from './locales';
import { getMessages, createTranslator } from './translate';

/** Idioma, textos y traductor de la persona en sesión (para Server Components). */
export async function getI18n() {
  const context = await getAuthContext();
  const messages = getMessages(context.locale);
  return {
    locale: context.locale,
    timeZone: context.timeZone,
    intlTag: intlLocaleTag(context.locale, context.countryCode),
    messages,
    t: createTranslator(messages),
  };
}
