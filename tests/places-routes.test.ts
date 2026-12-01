/**
 * Rutas del buscador de direcciones (`/api/places/*`): sesión obligatoria,
 * tope por persona, sin llave no llama a Google, el país sale de la empresa
 * salvo uno válido pedido, y la llave nunca viaja al navegador.
 */
jest.mock('jose', () => ({ jwtVerify: jest.fn(), SignJWT: jest.fn() }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/security/durable-rate-limit', () => {
  const { checkRateLimit } = jest.requireActual('@/lib/security/rate-limiter');
  return {
    checkLayeredRateLimit: async (id: string, config: unknown) => checkRateLimit(id, config),
    retryAfterSeconds: () => 60,
  };
});
jest.mock('@/lib/auth/guards', () => ({ ...jest.requireActual('@/lib/auth/guards'), getAuthContext: jest.fn() }));

import { GET as autocompleteGET } from '@/app/api/places/autocomplete/route';
import { GET as detailsGET } from '@/app/api/places/details/route';
import { AuthError, getAuthContext } from '@/lib/auth/guards';

const auth = getAuthContext as jest.Mock;
const originalFetch = global.fetch;
let userSeq = 0;

beforeEach(() => {
  jest.clearAllMocks();
  userSeq += 1;
  auth.mockResolvedValue({ id: `u${userSeq}`, companyId: 'co1', countryCode: 'MX', locale: 'en' });
  process.env.GOOGLE_MAPS_API_KEY = 'SECRET-KEY';
});
afterEach(() => {
  global.fetch = originalFetch;
  delete process.env.GOOGLE_MAPS_API_KEY;
});

const req = (path: string) => new Request(`https://app.test${path}`);

it('sin sesión responde 401 en JSON y no llama a Google', async () => {
  auth.mockRejectedValue(new AuthError('Sesión inválida o expirada', 401));
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  const response = await autocompleteGET(req('/api/places/autocomplete?q=reforma'));
  expect(response.status).toBe(401);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('sin llave configurada dice configured:false sin salir a la red', async () => {
  delete process.env.GOOGLE_MAPS_API_KEY;
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  const body = await (await autocompleteGET(req('/api/places/autocomplete?q=reforma'))).json();
  expect(body).toEqual({ success: true, configured: false, suggestions: [] });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('busca en el país y el idioma de la empresa, y la respuesta no lleva la llave', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ suggestions: [] }) });
  global.fetch = fetchMock as unknown as typeof fetch;
  const response = await autocompleteGET(req('/api/places/autocomplete?q=reforma&country=zz'));
  const text = await response.text();
  expect(text).not.toContain('SECRET-KEY');
  const sent = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
  expect(sent.includedRegionCodes).toEqual(['mx']);
  expect(sent.languageCode).toBe('en');
});

it('country=any busca en todo el mundo y un país válido lo reemplaza', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ suggestions: [] }) });
  global.fetch = fetchMock as unknown as typeof fetch;
  await autocompleteGET(req('/api/places/autocomplete?q=reforma&country=any'));
  await autocompleteGET(req('/api/places/autocomplete?q=reforma&country=cl'));
  expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).includedRegionCodes).toBeUndefined();
  expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string).includedRegionCodes).toEqual(['cl']);
});

it('menos de 3 letras no llega a Google', async () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  const body = await (await autocompleteGET(req('/api/places/autocomplete?q=ab'))).json();
  expect(body.suggestions).toEqual([]);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('rechaza un lugar con forma inválida antes de llamar a Google', async () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  const response = await detailsGET(req('/api/places/details?placeId=../../etc'));
  expect(response.status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('si Google falla responde 502 con un mensaje para la persona', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }) as unknown as typeof fetch;
  const response = await detailsGET(req('/api/places/details?placeId=ChIJabcdefghij'));
  expect(response.status).toBe(502);
  expect((await response.json()).error).toBe('El buscador de direcciones no respondió');
});

it('corta a quien supera el tope de búsquedas por minuto', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ suggestions: [] }) }) as unknown as typeof fetch;
  let last = 200;
  for (let i = 0; i < 125; i += 1) last = (await autocompleteGET(req('/api/places/autocomplete?q=reforma'))).status;
  expect(last).toBe(429);
});
