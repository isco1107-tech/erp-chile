import { NextResponse } from 'next/server';
import { captureException } from '@/lib/observability';
import { getPlaceDetails, PLACE_ID_PATTERN, placesApiKey, SESSION_TOKEN_PATTERN } from '@/lib/places/google-places';
import { guardPlacesRequest } from '@/lib/places/route-helpers';

export const dynamic = 'force-dynamic';

/** `GET /api/places/details?placeId=…&session=…` → la dirección elegida, ya separada en los campos del ERP. */
export async function GET(req: Request) {
  const guard = await guardPlacesRequest();
  if ('response' in guard) return guard.response;
  const { context } = guard;

  const apiKey = placesApiKey();
  if (!apiKey) return NextResponse.json({ success: true, configured: false, place: null });

  const params = new URL(req.url).searchParams;
  const placeId = params.get('placeId') ?? '';
  if (!PLACE_ID_PATTERN.test(placeId)) return NextResponse.json({ success: false, error: 'Lugar inválido' }, { status: 400 });
  const session = params.get('session');

  try {
    const place = await getPlaceDetails(apiKey, {
      placeId,
      languageCode: context.locale,
      sessionToken: session && SESSION_TOKEN_PATTERN.test(session) ? session : null,
    });
    return NextResponse.json({ success: true, configured: true, place });
  } catch (error) {
    captureException(error, { module: 'direcciones', companyId: context.companyId, extra: { step: 'details' } });
    return NextResponse.json({ success: false, error: 'El buscador de direcciones no respondió' }, { status: 502 });
  }
}
