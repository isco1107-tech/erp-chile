/**
 * Tarjetas de idioma y buscador de direcciones: se dibujan en el idioma de la
 * persona (proveedor del panel) y, sin proveedor, en español.
 */
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }) }));
jest.mock('@/lib/actions/language-region', () => ({ saveCompanyLanguageRegionAction: jest.fn(), saveMyLocaleAction: jest.fn() }));

import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '@/components/i18n/I18nProvider';
import LanguageRegionForm from '@/components/settings/LanguageRegionForm';
import MyLanguageCard from '@/components/settings/MyLanguageCard';
import { AddressAutocomplete } from '@/components/ui/AddressAutocomplete';
import { getMessages } from '@/lib/i18n/translate';
import type { Locale } from '@/lib/i18n/locales';

function inLocale(locale: Locale, node: React.ReactNode) {
  return renderToStaticMarkup(
    <I18nProvider locale={locale} timeZone="America/Santiago" intlTag={`${locale}-CL`} messages={getMessages(locale)}>
      {node}
    </I18nProvider>
  );
}

it('la tarjeta de la empresa sale en inglés con la vista previa de fecha', () => {
  const html = inLocale('en', <LanguageRegionForm locale="pt" timeZone="America/Santiago" countryCode="CL" />);
  expect(html).toContain('Language and region');
  expect(html).toContain('Save language and region');
  expect(html).toContain('Chile');
  expect(html).toContain('Português');
  expect(html).toContain('America/Santiago');
});

it('la tarjeta personal ofrece el idioma de la empresa por defecto', () => {
  const html = inLocale('pt', <MyLanguageCard userLocale={null} companyLocale="es" />);
  expect(html).toContain('Idioma do painel');
  expect(html).toContain('O da empresa (Español)');
});

it('sin proveedor el buscador de direcciones queda en español', () => {
  const html = renderToStaticMarkup(<AddressAutocomplete id="dir" value="" onChange={() => undefined} onSelect={() => undefined} />);
  expect(html).toContain('Escribe la calle y el número…');
  expect(html).toContain('role="combobox"');
});
