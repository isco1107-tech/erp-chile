import { buildAvailableWorkspaceNav } from '@/lib/navigation/workspace-nav';
import { MODULE_KEYS, type CompanyFeatureFlags } from '@/lib/auth/modules';
import { ALL_PERMISSIONS } from '@/lib/auth/permissions';
import { intlLocaleTag, isLocale, resolveLocale, SUPPORTED_LOCALES } from '@/lib/i18n/locales';
import { createTranslator, getMessages, interpolate, translatorFor } from '@/lib/i18n/translate';
import { translateNav } from '@/lib/i18n/nav';
import { allTimeZones, isTimeZone, timeZoneOffsetLabel } from '@/lib/i18n/timezones';
import { companyLanguageRegionSchema, myLocaleSchema } from '@/lib/i18n/schema';
import { es } from '@/lib/i18n/messages/es';
import type { Messages } from '@/lib/i18n/types';

const allFeatures = Object.fromEntries(MODULE_KEYS.map((key) => [key, true])) as CompanyFeatureFlags;
const fullNav = (isChile: boolean) => buildAvailableWorkspaceNav({ permissions: [...ALL_PERMISSIONS], features: allFeatures, isChile });

describe('idioma de la persona', () => {
  it('usa el de la persona, si no el de la empresa, si no español', () => {
    expect(resolveLocale('en', 'pt')).toBe('en');
    expect(resolveLocale(null, 'pt')).toBe('pt');
    expect(resolveLocale('fr', 'xx')).toBe('es');
    expect(resolveLocale(undefined, undefined)).toBe('es');
  });

  it('solo acepta los idiomas disponibles', () => {
    expect(SUPPORTED_LOCALES).toEqual(['es', 'en', 'pt']);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('EN')).toBe(false);
    expect(isLocale(null)).toBe(false);
  });

  it('arma la etiqueta Intl con el país de la empresa', () => {
    expect(intlLocaleTag('en', 'CL')).toBe('en-CL');
    expect(intlLocaleTag('pt', 'BR')).toBe('pt-BR');
    expect(intlLocaleTag('es', null)).toBe('es');
    expect(intlLocaleTag('es', 'chile')).toBe('es');
  });
});

describe('traducción de textos', () => {
  it('reemplaza variables y deja visible la que falta', () => {
    expect(interpolate('Hola {name}', { name: 'Ana' })).toBe('Hola Ana');
    expect(interpolate('Hola {name}', {})).toBe('Hola {name}');
  });

  it('traduce por clave en cada idioma', () => {
    expect(translatorFor('es')('shell.logout')).toBe('Cerrar sesión');
    expect(translatorFor('en')('shell.logout')).toBe('Log out');
    expect(translatorFor('pt')('shell.myProfile', { name: 'Ana' })).toBe('Meu perfil: Ana');
  });

  it('un texto vacío en la traducción cae al español, nunca a la clave', () => {
    const base = getMessages('en');
    const broken: Messages = { ...base, shell: { ...base.shell, logout: '' } };
    expect(createTranslator(broken)('shell.logout')).toBe(es.shell.logout);
  });

  it('ninguna traducción tiene textos vacíos ni pierde variables del español', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const messages = getMessages(locale);
      for (const section of Object.keys(es) as (keyof Messages)[]) {
        if (section === 'navGroups' || section === 'navLinks') continue;
        const source = es[section] as Record<string, string>;
        const own = messages[section] as Record<string, string>;
        for (const [key, text] of Object.entries(source)) {
          expect(own[key]?.trim()).toBeTruthy();
          const vars = (text.match(/\{\w+\}/g) ?? []).sort();
          expect((own[key].match(/\{\w+\}/g) ?? []).sort()).toEqual(vars);
        }
      }
    }
  });
});

describe('menú traducido', () => {
  it.each(['en', 'pt'] as const)('%s traduce todo grupo y todo enlace del menú (Chile y otros países)', (locale) => {
    const messages = getMessages(locale);
    for (const isChile of [true, false]) {
      for (const group of fullNav(isChile)) {
        expect(messages.navGroups[group.label]).toBeTruthy();
        for (const link of group.links) expect(messages.navLinks[link.id]).toBeTruthy();
      }
    }
  });

  it('no hay traducciones sobrantes de enlaces que ya no existen', () => {
    const ids = new Set([...fullNav(true), ...fullNav(false)].flatMap((group) => group.links.map((link) => link.id)));
    for (const locale of ['en', 'pt'] as const) {
      for (const id of Object.keys(getMessages(locale).navLinks)) expect(ids.has(id)).toBe(true);
    }
  });

  it('cambia solo el texto: id y href intactos, y el nombre en español queda como palabra clave', () => {
    const original = fullNav(true);
    const translated = translateNav(original, getMessages('en'));
    const home = translated[0].links.find((link) => link.id === 'home');
    expect(home?.label).toBe('Home');
    expect(home?.href).toBe('/dashboard');
    expect(home?.keywords).toContain('inicio');
    expect(translated.flatMap((g) => g.links.map((l) => l.id))).toEqual(original.flatMap((g) => g.links.map((l) => l.id)));
  });

  it('en español el menú queda igual', () => {
    const original = fullNav(true);
    expect(translateNav(original, getMessages('es'))).toEqual(original);
  });
});

describe('zona horaria y validación', () => {
  it('reconoce zonas IANA y rechaza el resto', () => {
    expect(isTimeZone('America/Santiago')).toBe(true);
    expect(isTimeZone('Europe/Madrid')).toBe(true);
    expect(isTimeZone('Marte/Olympus')).toBe(false);
    expect(isTimeZone('')).toBe(false);
    expect(allTimeZones()).toContain('America/Mexico_City');
    expect(timeZoneOffsetLabel('UTC')).toMatch(/GMT/);
  });

  it('valida lo que guarda la empresa y la persona', () => {
    expect(companyLanguageRegionSchema.safeParse({ locale: 'en', timeZone: 'America/Bogota' }).success).toBe(true);
    expect(companyLanguageRegionSchema.safeParse({ locale: 'fr', timeZone: 'America/Bogota' }).success).toBe(false);
    expect(companyLanguageRegionSchema.safeParse({ locale: 'es', timeZone: 'Nada' }).success).toBe(false);
    expect(myLocaleSchema.safeParse({ locale: null }).success).toBe(true);
    expect(myLocaleSchema.safeParse({ locale: 'pt' }).success).toBe(true);
  });
});
