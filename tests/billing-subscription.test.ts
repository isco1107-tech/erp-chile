/**
 * Suscripción con tarjeta (ADR 0019): (1) el monto sale SIEMPRE del tarifario en el servidor, (2) la página de
 * inscripción solo vale si es del servicio de cobros, (3) solo Dueño o Administrador actúa y deja constancia de los
 * términos, (4) un servicio caído o una respuesta rara nunca rompe la pantalla ni se muestra sin validar.
 */
jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
jest.mock('@/lib/prisma', () => ({ prisma: { company: { findFirst: jest.fn() } } }));
jest.mock('@/lib/auth/guards', () => ({
  requireAuthWithPermission: jest.fn(),
  authErrorMessage: (e: unknown) => (e instanceof Error && e.name === 'AuthError' ? e.message : null),
}));

import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/auth/audit';
import { requireAuthWithPermission } from '@/lib/auth/guards';
import { DEFAULT_FEATURES } from '@/lib/auth/modules';
import { PRICING_PLANS } from '@/lib/pricing/catalog';
import { calculateTotal } from '@/lib/chile/tax';
import { tenantListPrice } from '@/lib/pricing/presets';
import { BILLING_ACTION_RATE_LIMIT } from '@/lib/security/rate-limiter';
import * as limiter from '@/lib/security/rate-limiter';
import { BillingApiError, cancelSubscription, getSubscription, startCardChange, startCheckout } from '@/lib/billing/client';
import { cardReturnFlag, describeFailedAttempts, isTrustedInscriptionUrl, quoteSubscription } from '@/lib/billing/contract';
import { loadBillingOverview } from '@/lib/billing/overview';
import { cancelSubscriptionAction, changeCardAction, subscribeAction } from '@/modules/workspace/actions/billing.actions';

const BASE = 'https://pagos.aether.test';
const fetchMock = jest.fn();
const findCompany = prisma.company.findFirst as jest.Mock;
const requireAuth = requireAuthWithPermission as jest.Mock;

const subscription = {
  id: 'sub1', customer_id: 'cus1', status: 'active', plan_code: 'comercio', amount_clp: 11900, cancel_at_period_end: false,
  current_period_end: '2027-01-10', next_charge_date: '2027-01-10', failed_attempts: 0, card: { type: 'Visa', last4: '6623' },
};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body });

const planName = PRICING_PLANS[0]!.label;
const company = () => ({ rut: '76.123.456-7', taxIdType: null, businessName: 'Mi Pyme SpA', email: 'pagos@pyme.test', planName, maxUsers: 3, features: null });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  process.env.BILLING_API_URL = BASE;
  process.env.BILLING_API_KEY = 'llave-del-producto';
  process.env.BILLING_COMPANY_IDS = 'c1';
  delete process.env.VERCEL_ENV;
  requireAuth.mockResolvedValue({ id: 'u1', companyId: 'c1', email: 'dueno@pyme.test' });
  findCompany.mockResolvedValue(company());
});

describe('monto de la suscripción', () => {
  it('sale del tarifario con IVA incluido y un código de plan sin tildes ni espacios', () => {
    const quote = quoteSubscription({ planName, features: { ...DEFAULT_FEATURES }, maxUsers: 3 });
    const price = tenantListPrice(planName, { ...DEFAULT_FEATURES }, 3)!;
    expect(quote).toEqual({ planCode: expect.stringMatching(/^[a-z0-9_]+$/), planName, net: price.net, amountClp: calculateTotal(price.net) });
    expect(Number.isInteger(quote!.amountClp)).toBe(true);
  });

  it('un plan a medida o desconocido no tiene monto: no se inventa un precio', () => {
    expect(quoteSubscription({ planName: 'Plan que no existe', features: { ...DEFAULT_FEATURES }, maxUsers: 3 })).toBeNull();
  });
});

describe('contrato', () => {
  it('la página de inscripción solo vale si es https y del mismo origen que el servicio', () => {
    expect(isTrustedInscriptionUrl(`${BASE}/tbk/inscription/abc`, BASE)).toBe(true);
    expect(isTrustedInscriptionUrl('https://pagos.aether.test.evil.com/x', BASE)).toBe(false);
    expect(isTrustedInscriptionUrl('http://pagos.aether.test/x', BASE)).toBe(false);
    expect(isTrustedInscriptionUrl('javascript:alert(1)', BASE)).toBe(false);
    expect(isTrustedInscriptionUrl('no es una url', BASE)).toBe(false);
  });

  it('el resultado de volver de Transbank solo acepta ok o failed', () => {
    expect(cardReturnFlag('ok')).toBe('ok');
    expect(cardReturnFlag(['failed', 'ok'])).toBe('failed');
    expect(cardReturnFlag('<script>')).toBeNull();
    expect(cardReturnFlag(undefined)).toBeNull();
  });

  it('el aviso de pagos fallidos no sale si no hay fallos', () => {
    expect(describeFailedAttempts(0)).toBeNull();
    expect(describeFailedAttempts(3)).toContain('3 intentos');
  });
});

describe('cliente del servicio de cobros', () => {
  it('autentica con la llave del producto, sin seguir redirecciones, y valida la respuesta', async () => {
    fetchMock.mockReturnValue(json(subscription));
    expect(await getSubscription('c1')).toMatchObject({ id: 'sub1', card: { last4: '6623' } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/v1/subscriptions/c1`);
    expect(init.headers.Authorization).toBe('Bearer llave-del-producto');
    expect(init.redirect).toBe('error');
  });

  it('el id de la cuenta se escapa en la ruta', async () => {
    fetchMock.mockReturnValue(json(subscription));
    await getSubscription('../../admin?x=1');
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/v1/subscriptions/..%2F..%2Fadmin%3Fx%3D1`);
  });

  it('sin suscripción (404) devuelve null; otros errores se propagan', async () => {
    fetchMock.mockReturnValueOnce(json({}, 404));
    expect(await getSubscription('c1')).toBeNull();
    fetchMock.mockReturnValueOnce(json({}, 500));
    await expect(getSubscription('c1')).rejects.toBeInstanceOf(BillingApiError);
  });

  it('una respuesta con otra forma se rechaza en vez de mostrarse', async () => {
    fetchMock.mockReturnValue(json({ ...subscription, status: 'hackeada' }));
    await expect(getSubscription('c1')).rejects.toMatchObject({ status: 502 });
  });

  it('no llama a nadie sin configuración, ni en producción con una URL que no es https', async () => {
    delete process.env.BILLING_API_KEY;
    await expect(getSubscription('c1')).rejects.toMatchObject({ status: 503 });
    process.env.BILLING_API_KEY = 'k';
    process.env.BILLING_API_URL = 'http://pagos.aether.test';
    process.env.VERCEL_ENV = 'production';
    await expect(getSubscription('c1')).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('descarta una página de inscripción de otro origen aunque el servicio la devuelva', async () => {
    fetchMock.mockReturnValue(json({ status: 'pending_card', inscription_url: 'https://phishing.example/tarjeta' }));
    await expect(startCardChange('cus1', 'https://aether.test/x')).rejects.toMatchObject({ status: 502 });
    fetchMock.mockReturnValue(json({ status: 'pending_card', inscription_url: `${BASE}/tbk/inscription/start?t=1` }));
    await expect(startCardChange('cus1', 'https://aether.test/x')).resolves.toMatchObject({ inscription_url: expect.stringContaining(BASE) });
  });

  it('checkout manda los datos del servidor y los términos aceptados; cancelar usa el id de la suscripción', async () => {
    fetchMock.mockReturnValue(json({ status: 'active' }));
    await startCheckout({ accountId: 'c1', rut: '76.123.456-7', businessName: 'X', billingEmail: 'a@b.cl', planCode: 'comercio', amountClp: 11900, returnUrl: 'https://aether.test/r', termsVersion: 'v', termsAcceptedAt: '2026-12-03T00:00:00Z' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ account_id: 'c1', amount_clp: 11900, terms_version: 'v' });
    fetchMock.mockReturnValue(json({ ...subscription, cancel_at_period_end: true }));
    await cancelSubscription('sub1');
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/v1/subscriptions/sub1/cancel`);
  });
});

describe('estado para la pantalla', () => {
  it('sin configuración lo dice, sin llamar al servicio', async () => {
    delete process.env.BILLING_API_URL;
    expect(await loadBillingOverview('c1')).toEqual({ state: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('si el servicio cae, la pantalla degrada («unavailable») en vez de lanzar', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    expect(await loadBillingOverview('c1')).toEqual({ state: 'unavailable' });
  });

  it('sin suscripción → none; con suscripción trae el historial, y si el historial falla igual muestra el estado', async () => {
    fetchMock.mockReturnValueOnce(json({}, 404));
    expect(await loadBillingOverview('c1')).toEqual({ state: 'none' });
    fetchMock.mockReturnValueOnce(json(subscription)).mockReturnValueOnce(json({}, 500));
    expect(await loadBillingOverview('c1')).toMatchObject({ state: 'ready', charges: [] });
  });
});

describe('acciones', () => {
  it('suscribirse exige aceptar los términos', async () => {
    expect((await subscribeAction({ acceptTerms: false })).success).toBe(false);
    expect((await subscribeAction({})).success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('el monto lo calcula el servidor: un monto enviado por el navegador se ignora', async () => {
    fetchMock.mockReturnValue(json({ status: 'pending_card', inscription_url: `${BASE}/tbk/inscription/start` }));
    const r = await subscribeAction({ acceptTerms: true, amountClp: 1, planCode: 'gratis' });
    expect(r).toMatchObject({ success: true, data: { redirectUrl: `${BASE}/tbk/inscription/start` } });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.amount_clp).toBe(quoteSubscription({ planName, features: { ...DEFAULT_FEATURES }, maxUsers: 3 })!.amountClp);
    expect(body.plan_code).not.toBe('gratis');
    expect(body.account_id).toBe('c1'); // sale de la sesión
  });

  it('deja constancia de los términos (versión y fecha) en Auditoría', async () => {
    fetchMock.mockReturnValue(json({ status: 'pending_card', inscription_url: `${BASE}/tbk/inscription/start` }));
    await subscribeAction({ acceptTerms: true });
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', userId: 'u1', entity: 'Subscription', metadata: expect.objectContaining({ termsVersion: expect.any(String), termsAcceptedAt: expect.any(String) }) }));
  });

  it('sin RUT o con identificador de otro país no se cobra', async () => {
    findCompany.mockResolvedValue({ ...company(), rut: null });
    expect(await subscribeAction({ acceptTerms: true })).toMatchObject({ success: false, error: expect.stringContaining('RUT') });
    findCompany.mockResolvedValue({ ...company(), taxIdType: 'CUIT' });
    expect(await subscribeAction({ acceptTerms: true })).toMatchObject({ success: false, error: expect.stringContaining('Chile') });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('quien no tiene permiso no llega al servicio de cobros', async () => {
    const error = Object.assign(new Error('No autorizado para esta acción'), { name: 'AuthError' });
    requireAuth.mockRejectedValue(error);
    expect(await subscribeAction({ acceptTerms: true })).toEqual({ success: false, error: 'No autorizado para esta acción' });
    expect((await changeCardAction()).success).toBe(false);
    expect((await cancelSubscriptionAction()).success).toBe(false);
    expect(requireAuth).toHaveBeenCalledWith('settings:company');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cambiar de tarjeta usa el cliente de la suscripción de SU empresa, nunca uno que mande el navegador', async () => {
    fetchMock.mockReturnValueOnce(json(subscription)).mockReturnValueOnce(json({ status: 'active', inscription_url: `${BASE}/tbk/inscription/start` }));
    expect(await changeCardAction()).toMatchObject({ success: true });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/v1/subscriptions/c1`);
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/v1/customers/cus1/card`);
  });

  it('cancelar informa hasta cuándo sigue activa', async () => {
    fetchMock.mockReturnValueOnce(json(subscription)).mockReturnValueOnce(json({ ...subscription, cancel_at_period_end: true }));
    expect(await cancelSubscriptionAction()).toMatchObject({ success: true, data: { validUntil: '2027-01-10' } });
  });

  it('un fallo del servicio vuelve como mensaje accionable, sin detalles técnicos', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET 10.0.0.5'));
    const r = await cancelSubscriptionAction();
    expect(r.success).toBe(false);
    expect(JSON.stringify(r)).not.toContain('ECONNRESET');
  });

  it('tiene tope de intentos por empresa', async () => {
    const spy = jest.spyOn(limiter, 'checkRateLimit').mockReturnValue({ allowed: false } as ReturnType<typeof limiter.checkRateLimit>);
    expect((await changeCardAction()).success).toBe(false);
    expect(spy).toHaveBeenCalledWith('c1', BILLING_ACTION_RATE_LIMIT);
    expect(fetchMock).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('empresas habilitadas (BILLING_COMPANY_IDS)', () => {
  it.each([[undefined], [''], ['otra-empresa'], ['c10']])('con %p no se puede suscribir ni se llama al servicio', async (value) => {
    if (value === undefined) delete process.env.BILLING_COMPANY_IDS;
    else process.env.BILLING_COMPANY_IDS = value;

    expect((await subscribeAction({ acceptTerms: true })).success).toBe(false);
    expect((await changeCardAction()).success).toBe(false);
    expect(await loadBillingOverview('c1')).toEqual({ state: 'unconfigured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([['*'], ['otra, c1']])('con %p la empresa queda habilitada', async (value) => {
    process.env.BILLING_COMPANY_IDS = value;
    fetchMock.mockReturnValue(json(subscription));
    expect((await loadBillingOverview('c1')).state).toBe('ready');
  });
});
