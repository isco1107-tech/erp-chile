import { parseAddressComponents, type PlaceAddressComponent } from '@/lib/places/address';
import { matchChileRegion, matchChileRegionComuna } from '@/lib/places/chile-match';
import { autocompletePlaces, getPlaceDetails, PlacesProviderError } from '@/lib/places/google-places';
import { normalizeCompanyTaxId } from '@/lib/tax-id';

const c = (longText: string, types: string[], shortText?: string): PlaceAddressComponent => ({ longText, shortText, types });

describe('dirección de Google → campos del ERP', () => {
  it('Chile: calle antes del número, comuna, ciudad y región', () => {
    const parsed = parseAddressComponents([
      c('3000', ['street_number']),
      c('Avenida Apoquindo', ['route']),
      c('Las Condes', ['locality', 'political']),
      c('Las Condes', ['administrative_area_level_3', 'political']),
      c('Santiago', ['administrative_area_level_2', 'political']),
      c('Región Metropolitana', ['administrative_area_level_1', 'political'], 'RM'),
      c('Chile', ['country', 'political'], 'CL'),
      c('7550000', ['postal_code']),
    ]);
    expect(parsed).toEqual({
      address: 'Avenida Apoquindo 3000',
      comuna: 'Las Condes',
      ciudad: 'Las Condes',
      region: 'Región Metropolitana',
      postalCode: '7550000',
      countryCode: 'CL',
    });
  });

  it('Estados Unidos: número antes de la calle, con departamento', () => {
    const parsed = parseAddressComponents([
      c('350', ['street_number']),
      c('5th Avenue', ['route']),
      c('Suite 300', ['subpremise']),
      c('Manhattan', ['sublocality_level_1', 'sublocality']),
      c('New York', ['locality']),
      c('New York County', ['administrative_area_level_2']),
      c('New York', ['administrative_area_level_1'], 'NY'),
      c('United States', ['country'], 'US'),
      c('10118', ['postal_code']),
    ]);
    expect(parsed.address).toBe('350 5th Avenue, Suite 300');
    expect(parsed.comuna).toBe('Manhattan');
    expect(parsed.ciudad).toBe('New York');
    expect(parsed.countryCode).toBe('US');
  });

  it('sin calle usa la primera parte de la dirección y nunca inventa campos', () => {
    const parsed = parseAddressComponents([c('México', ['country'], 'MX')], 'Museo Soumaya, Ciudad de México, CDMX, México');
    expect(parsed).toEqual({ address: 'Museo Soumaya', comuna: '', ciudad: '', region: '', postalCode: '', countryCode: 'MX' });
  });
});

describe('región y comuna de Google → lista oficial de Chile', () => {
  it.each([
    ['Región Metropolitana', 'Región Metropolitana de Santiago'],
    ['Santiago Metropolitan Region', 'Región Metropolitana de Santiago'],
    ['Valparaíso', 'Región de Valparaíso'],
    ['Biobío', 'Región del Biobío'],
    ["O'Higgins", 'Región del Libertador General Bernardo O’Higgins'],
    ['Araucanía', 'Región de La Araucanía'],
    ['Magallanes y la Antártica Chilena', 'Región de Magallanes y de la Antártica Chilena'],
  ])('%s → %s', (google, expected) => {
    expect(matchChileRegion(google)).toBe(expected);
  });

  it('empareja la comuna sin importar tildes y no inventa una que no está', () => {
    expect(matchChileRegionComuna('Región Metropolitana', 'nunoa')).toEqual({ region: 'Región Metropolitana de Santiago', comuna: 'Ñuñoa' });
    expect(matchChileRegionComuna('Región Metropolitana', 'Springfield')).toEqual({ region: 'Región Metropolitana de Santiago', comuna: null });
    expect(matchChileRegionComuna('California', 'Los Angeles')).toBeNull();
  });
});

describe('cliente de Google Places', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('autocompleta en el país pedido con la llave en cabecera, nunca en la URL', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        suggestions: [
          { placePrediction: { placeId: 'ChIJabcdefghij', structuredFormat: { mainText: { text: 'Av. Apoquindo 3000' }, secondaryText: { text: 'Las Condes, Chile' } } } },
          { placePrediction: { placeId: 'bad id!', text: { text: 'x' } } },
        ],
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const result = await autocompletePlaces('KEY', { query: 'apoquindo', countryCode: 'CL', languageCode: 'es', sessionToken: 'abc-12345' });
    expect(result).toEqual([{ placeId: 'ChIJabcdefghij', main: 'Av. Apoquindo 3000', secondary: 'Las Condes, Chile' }]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://places.googleapis.com/v1/places:autocomplete');
    expect(url).not.toContain('KEY');
    expect((init.headers as Record<string, string>)['X-Goog-Api-Key']).toBe('KEY');
    expect(JSON.parse(init.body as string)).toEqual({ input: 'apoquindo', languageCode: 'es', includedRegionCodes: ['cl'], sessionToken: 'abc-12345' });
  });

  it('pide solo los campos de dirección y ubicación del lugar', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'ChIJabcdefghij',
        formattedAddress: 'Av. Apoquindo 3000, Las Condes, Chile',
        addressComponents: [c('3000', ['street_number']), c('Avenida Apoquindo', ['route']), c('Chile', ['country'], 'CL')],
        location: { latitude: -33.41, longitude: -70.6 },
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const place = await getPlaceDetails('KEY', { placeId: 'ChIJabcdefghij', languageCode: 'en', sessionToken: null });
    expect(place).toMatchObject({ placeId: 'ChIJabcdefghij', address: 'Avenida Apoquindo 3000', countryCode: 'CL', latitude: -33.41, longitude: -70.6 });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe('https://places.googleapis.com/v1/places/ChIJabcdefghij?languageCode=en');
    expect((init.headers as Record<string, string>)['X-Goog-FieldMask']).toBe('id,formattedAddress,addressComponents,location');
  });

  it('un error de Google se informa como error del proveedor', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }) as unknown as typeof fetch;
    await expect(autocompletePlaces('KEY', { query: 'abc', countryCode: null, languageCode: 'es', sessionToken: null })).rejects.toBeInstanceOf(PlacesProviderError);
  });
});

describe('identificación tributaria de la empresa', () => {
  it('en Chile exige un RUT válido y lo deja en formato canónico', () => {
    expect(normalizeCompanyTaxId('76086428-5', true)).toBe('76.086.428-5');
    expect(() => normalizeCompanyTaxId('76086428-1', true)).toThrow('RUT inválido');
  });

  it('fuera de Chile acepta el identificador del país, normalizado', () => {
    expect(normalizeCompanyTaxId('  gode561231gr8 ', false)).toBe('GODE561231GR8');
    expect(normalizeCompanyTaxId('30-71234567-9', false)).toBe('30-71234567-9');
    expect(normalizeCompanyTaxId('ÑAF&800101AB1', false)).toBe('ÑAF&800101AB1');
    expect(() => normalizeCompanyTaxId('ab', false)).toThrow();
    expect(() => normalizeCompanyTaxId('<script>', false)).toThrow();
  });
});
