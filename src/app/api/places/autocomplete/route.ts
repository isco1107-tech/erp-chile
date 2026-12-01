import { NextResponse } from 'next/server';
import { isCountryCode } from '@/lib/country';
import { captureException } from '@/lib/observability';
import { autocompletePlaces, placesApiKey, SESSION_TOKEN_PATTERN } from '@/lib/places/google-places';
import { guardPlacesRequest } from '@/lib/places/route-helpers';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/places/autocomplete?q=…&session=…&country=CL` → sugerencias de
 * Google para el buscador de direcciones. Sin `country` se busca en el país de
 * la empresa; `country=any` busca en todo el mundo. Sin llave configurada
 * responde `configured: false` y el formulario sigue siendo de texto libre.
 */
export async function GET(req: Request) {
  const guard = await guardPlacesRequest();
  if ('response' in guard) return guard.response;
  const { context } = guard;

  const apiKey = placesApiKey();
  if (!apiKey) return NextResponse.json({ success: true, configured: false, suggestions: [] });

  const params = new URL(req.url).searchParams;
  const query = (params.get('q') ?? '').trim().slice(0, 200);
  if (query.length < 3) return NextResponse.json({ success: true, configured: true, suggestions: [] });
  const session = params.get('session');
  const countryParam = (params.get('country') ?? '').toUpperCase();
  const countryCode = countryParam === 'ANY' ? null : isCountryCode(countryParam) ? countryParam : context.countryCode;

  try {
    const suggestions = await autocompletePlaces(apiKey, {
      query,
      countryCode,
      languageCode: context.locale,
      sessionToken: session && SESSION_TOKEN_PATTERN.test(session) ? session : null,
    });
    return NextResponse.json({ success: true, configured: true, suggestions });
  } catch (error) {
    captureException(error, { module: 'direcciones', companyId: context.companyId, extra: { step: 'autocomplete' } });
    return NextResponse.json({ success: false, error: 'El buscador de direcciones no respondió' }, { status: 502 });
  }
}
