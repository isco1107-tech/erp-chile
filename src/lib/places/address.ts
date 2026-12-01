/**
 * Traduce los componentes de dirección de Google Places (API nueva) a los
 * campos del ERP. Función pura: sin red ni llaves, para poder probarla.
 *
 * En Chile «comuna» es la comuna (Google la entrega como
 * `administrative_area_level_3` o como `locality`); fuera de Chile el mismo
 * campo guarda el distrito o municipio. Lo que Google no trae queda vacío:
 * nunca se rellena con un valor inventado.
 */
export interface PlaceAddressComponent {
  longText: string;
  shortText?: string;
  types: string[];
}

export interface ParsedAddress {
  /** Calle y número en el orden del país («Av. Apoquindo 3000», «350 Fifth Avenue»). */
  address: string;
  comuna: string;
  ciudad: string;
  region: string;
  postalCode: string;
  /** ISO 3166-1 alfa-2 según Google, o `null` si no lo trajo. */
  countryCode: string | null;
}

/** Países donde el número va ANTES de la calle. */
const NUMBER_FIRST = new Set(['US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'FR', 'BE', 'LU', 'IL', 'PH', 'SG', 'MY', 'ZA', 'IN', 'TH', 'HK']);

function pick(components: readonly PlaceAddressComponent[], type: string, short = false): string {
  const found = components.find((component) => component.types.includes(type));
  if (!found) return '';
  return (short ? found.shortText || found.longText : found.longText || found.shortText || '').trim();
}

function firstOf(components: readonly PlaceAddressComponent[], types: readonly string[]): string {
  for (const type of types) {
    const value = pick(components, type);
    if (value) return value;
  }
  return '';
}

export function parseAddressComponents(
  components: readonly PlaceAddressComponent[],
  formattedAddress = ''
): ParsedAddress {
  const rawCountry = pick(components, 'country', true).toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

  const route = pick(components, 'route');
  const number = pick(components, 'street_number');
  const subpremise = pick(components, 'subpremise');
  let address = '';
  if (route) {
    address = number ? (countryCode && NUMBER_FIRST.has(countryCode) ? `${number} ${route}` : `${route} ${number}`) : route;
    if (subpremise) address = `${address}, ${subpremise}`;
  } else {
    // Un lugar sin calle (un edificio, un comercio): la primera parte de la dirección formateada.
    address = formattedAddress.split(',')[0]?.trim() ?? '';
  }

  const locality = firstOf(components, ['locality', 'postal_town']);
  const level3 = pick(components, 'administrative_area_level_3');
  const level2 = pick(components, 'administrative_area_level_2');
  const sublocality = firstOf(components, ['sublocality_level_1', 'sublocality', 'neighborhood']);

  const comuna = countryCode === 'CL' ? level3 || locality : sublocality || level3 || (locality ? '' : level2);
  const ciudad = locality || level2 || level3;

  return {
    address,
    comuna,
    ciudad,
    region: pick(components, 'administrative_area_level_1'),
    postalCode: pick(components, 'postal_code'),
    countryCode,
  };
}
