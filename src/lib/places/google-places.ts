import 'server-only';
import { parseAddressComponents, type ParsedAddress, type PlaceAddressComponent } from './address';

/**
 * Cliente mínimo de Google Places (API nueva) para el buscador de direcciones.
 * La llave (`GOOGLE_MAPS_API_KEY`) vive solo en el servidor: el navegador habla
 * con `/api/places/*`, que exige sesión y tiene tope por persona. Sin llave el
 * buscador no se ofrece y la dirección se escribe a mano, como siempre.
 *
 * Hosts fijos (nunca una URL que venga del cliente) y tiempo máximo de espera:
 * una dirección no puede dejar colgado un formulario.
 */
const AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const DETAILS_URL = 'https://places.googleapis.com/v1/places/';
const TIMEOUT_MS = 5000;

export const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{10,300}$/;
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export function placesApiKey(): string | null {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  return key ? key : null;
}

export class PlacesProviderError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
  }
}

export interface PlaceSuggestion {
  placeId: string;
  main: string;
  secondary: string;
}

export interface PlaceDetails extends ParsedAddress {
  placeId: string;
  formattedAddress: string;
  latitude: number | null;
  longitude: number | null;
}

interface AutocompleteResponse {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
    };
  }>;
}

interface DetailsResponse {
  id?: string;
  formattedAddress?: string;
  addressComponents?: PlaceAddressComponent[];
  location?: { latitude?: number; longitude?: number };
}

export async function autocompletePlaces(
  apiKey: string,
  input: { query: string; countryCode: string | null; languageCode: string; sessionToken: string | null }
): Promise<PlaceSuggestion[]> {
  const response = await fetch(AUTOCOMPLETE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
    body: JSON.stringify({
      input: input.query,
      languageCode: input.languageCode,
      ...(input.countryCode ? { includedRegionCodes: [input.countryCode.toLowerCase()] } : {}),
      ...(input.sessionToken ? { sessionToken: input.sessionToken } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!response.ok) throw new PlacesProviderError(`Places autocomplete respondió ${response.status}`, response.status);
  const body = (await response.json()) as AutocompleteResponse;
  const suggestions: PlaceSuggestion[] = [];
  for (const suggestion of body.suggestions ?? []) {
    const prediction = suggestion.placePrediction;
    if (!prediction?.placeId || !PLACE_ID_PATTERN.test(prediction.placeId)) continue;
    const main = prediction.structuredFormat?.mainText?.text ?? prediction.text?.text ?? '';
    if (!main) continue;
    suggestions.push({ placeId: prediction.placeId, main, secondary: prediction.structuredFormat?.secondaryText?.text ?? '' });
  }
  return suggestions.slice(0, 5);
}

export async function getPlaceDetails(
  apiKey: string,
  input: { placeId: string; languageCode: string; sessionToken: string | null }
): Promise<PlaceDetails> {
  const url = new URL(DETAILS_URL + encodeURIComponent(input.placeId));
  url.searchParams.set('languageCode', input.languageCode);
  if (input.sessionToken) url.searchParams.set('sessionToken', input.sessionToken);
  const response = await fetch(url, {
    headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'id,formattedAddress,addressComponents,location' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!response.ok) throw new PlacesProviderError(`Places details respondió ${response.status}`, response.status);
  const body = (await response.json()) as DetailsResponse;
  const formattedAddress = body.formattedAddress ?? '';
  const latitude = typeof body.location?.latitude === 'number' && Number.isFinite(body.location.latitude) ? body.location.latitude : null;
  const longitude = typeof body.location?.longitude === 'number' && Number.isFinite(body.location.longitude) ? body.location.longitude : null;
  return {
    placeId: body.id && PLACE_ID_PATTERN.test(body.id) ? body.id : input.placeId,
    formattedAddress,
    latitude,
    longitude,
    ...parseAddressComponents(body.addressComponents ?? [], formattedAddress),
  };
}
