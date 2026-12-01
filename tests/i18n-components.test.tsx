/**
 * Tarjetas de idioma y buscador de direcciones: se dibujan en el idioma de la
 * persona (proveedor del panel) y, sin proveedor, en español.
 */
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn(), push: jest.fn() }) }));
jest.mock('@/lib/actions/language-region', () => ({ saveCompanyLanguageRegionAction: jest.fn(), saveMyLocaleAction: jest.fn() }));
jest.mock('@/modules/currency/actions/country.actions', () => ({ saveCountryCurrencyAction: jest.fn() }));

import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '@/components/i18n/I18nProvider';
import LanguageRegionForm from '@/components/settings/LanguageRegionForm';
import MyLanguageCard from '@/components/settings/MyLanguageCard';
import CountryCurrencyForm from '@/components/settings/CountryCurrencyForm';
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
  expect(html).toContain('quinta-feira, 31 de dezembro de 2026');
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

it('la tarjeta de país lista los países en el idioma de la persona', () => {
  const html = inLocale('en', <CountryCurrencyForm countryCode="DE" baseCurrency="EUR" taxName="MwSt" taxRateBps={1900} />);
  expect(html).toContain('Country and base currency');
  expect(html).toContain('<option value="DE" selected="">Germany</option>');
  expect(html).toContain('EUR · Euro');
  expect(html).not.toContain('Your base currency is still');
});

it('avisa si la empresa es de otro país y sigue en pesos chilenos', () => {
  const html = inLocale('es', <CountryCurrencyForm countryCode="MX" baseCurrency="CLP" taxName="IVA" taxRateBps={1600} />);
  expect(html).toContain('Tu moneda base sigue siendo CLP. Si tu empresa trabaja en la moneda de México');
});
