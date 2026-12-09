/**
 * Ruta pública de baja de las ofertas del club: el token es la autenticación,
 * la baja en un clic (RFC 8058) responde 200 sin redirigir y el botón de la
 * página vuelve a ella (303). No hay GET: los antivirus abren los enlaces solos.
 */
import * as campaigns from '@/modules/loyalty/services/campaign.service';
import * as limiter from '@/lib/security/durable-rate-limit';
import * as route from '@/app/api/club/baja/[token]/route';

jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/modules/loyalty/services/campaign.service', () => ({ unsubscribeByToken: jest.fn() }));
jest.mock('@/lib/security/durable-rate-limit', () => ({
  checkLayeredRateLimit: jest.fn(async () => ({ allowed: true })),
  retryAfterSeconds: () => 60,
}));

const TOKEN = 'a'.repeat(43);
const params = { params: Promise.resolve({ token: TOKEN }) };

function post(body: string) {
  return new Request(`https://app.example.cl/api/club/baja/${TOKEN}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(campaigns.unsubscribeByToken).mockResolvedValue({ companyName: 'Almacén Sur', alreadyUnsubscribed: true });
});

it('no expone GET', () => {
  expect((route as Record<string, unknown>).GET).toBeUndefined();
});

it('la baja en un clic del proveedor de correo responde 200 sin redirigir', async () => {
  const response = await route.POST(post('List-Unsubscribe=One-Click'), params);
  expect(response.status).toBe(200);
  expect(campaigns.unsubscribeByToken).toHaveBeenCalledWith(TOKEN);
});

it('el botón de la página vuelve a la página con 303', async () => {
  const response = await route.POST(post('origen=pagina'), params);
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toBe(`https://app.example.cl/baja/${TOKEN}`);
});

it('un enlace que no existe responde 404', async () => {
  jest.mocked(campaigns.unsubscribeByToken).mockResolvedValue(null);
  expect((await route.POST(post('List-Unsubscribe=One-Click'), params)).status).toBe(404);
});

it('el tope es por enlace y responde 429 sin tocar la base', async () => {
  jest.mocked(limiter.checkLayeredRateLimit).mockResolvedValueOnce({ allowed: false } as Awaited<ReturnType<typeof limiter.checkLayeredRateLimit>>);
  const response = await route.POST(post('List-Unsubscribe=One-Click'), params);
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('60');
  expect(limiter.checkLayeredRateLimit).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ prefix: 'club-unsubscribe-token' }));
  expect(campaigns.unsubscribeByToken).not.toHaveBeenCalled();
});
