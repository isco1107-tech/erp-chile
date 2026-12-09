/**
 * Club de clientes: reglas puras (puntos, validaciones, segmento) y el correo
 * de campaña (todo escapado, solo imágenes https, remitente y enlace de baja).
 */
import {
  campaignDraftSchema,
  describeSegment,
  endOfSantiagoDay,
  greetingName,
  isPastValidity,
  loyaltyAdjustSchema,
  loyaltyEnrollSchema,
  loyaltySettingsSchema,
  measurementWindow,
  pointsForPurchase,
  santiagoTodayText,
  DEFAULT_MEASURE_DAYS,
  MAX_CAMPAIGN_PRODUCTS,
} from '@/lib/loyalty/club';
import { buildCampaignEmail } from '@/lib/loyalty/campaign-email';

describe('puntos por compra', () => {
  it('redondea hacia abajo sobre el total', () => {
    expect(pointsForPurchase(9_990, 1_000)).toBe(9);
    expect(pointsForPurchase(10_000, 1_000)).toBe(10);
    expect(pointsForPurchase(999, 1_000)).toBe(0);
  });

  it('sin tasa configurada o con montos inválidos no hay puntos', () => {
    expect(pointsForPurchase(50_000, null)).toBe(0);
    expect(pointsForPurchase(50_000, undefined)).toBe(0);
    expect(pointsForPurchase(50_000, 0)).toBe(0);
    expect(pointsForPurchase(50_000, -100)).toBe(0);
    expect(pointsForPurchase(0, 1_000)).toBe(0);
    expect(pointsForPurchase(-5_000, 1_000)).toBe(0);
    expect(pointsForPurchase(Number.NaN, 1_000)).toBe(0);
  });
});

describe('reglas del club', () => {
  const consent = 'Acepto que Almacén Sur me envíe ofertas a mi correo y sé que puedo darme de baja con el enlace de cada correo.';

  it('apagado se puede guardar sin tasa ni texto', () => {
    expect(loyaltySettingsSchema.safeParse({ enabled: false, spendPerPoint: null, consentText: null }).success).toBe(true);
  });

  it('para activarlo exige la tasa y un texto de consentimiento suficiente', () => {
    expect(loyaltySettingsSchema.safeParse({ enabled: true, spendPerPoint: null, consentText: consent }).success).toBe(false);
    expect(loyaltySettingsSchema.safeParse({ enabled: true, spendPerPoint: 1000, consentText: 'Acepto ofertas' }).success).toBe(false);
    expect(loyaltySettingsSchema.safeParse({ enabled: true, spendPerPoint: 1000, consentText: consent }).success).toBe(true);
  });

  it('la tasa es un entero positivo', () => {
    expect(loyaltySettingsSchema.safeParse({ enabled: false, spendPerPoint: 10.5, consentText: null }).success).toBe(false);
    expect(loyaltySettingsSchema.safeParse({ enabled: false, spendPerPoint: 0, consentText: null }).success).toBe(false);
  });
});

describe('inscripción y ajustes', () => {
  it('aceptar ofertas exige un correo; solo juntar puntos no', () => {
    expect(loyaltyEnrollSchema.safeParse({ rut: '12.345.678-5', marketingConsent: false }).success).toBe(true);
    const missing = loyaltyEnrollSchema.safeParse({ rut: '12.345.678-5', email: '', marketingConsent: true });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.message).toBe('Para recibir ofertas el cliente debe dar un correo');
    const ok = loyaltyEnrollSchema.safeParse({ rut: '12.345.678-5', email: ' ANA@Example.CL ', marketingConsent: true });
    expect(ok.success && ok.data.email).toBe('ana@example.cl');
  });

  it('el ajuste manual es entero, distinto de cero y con motivo', () => {
    expect(loyaltyAdjustSchema.safeParse({ memberId: 'm1', points: 0, reason: 'Corrección' }).success).toBe(false);
    expect(loyaltyAdjustSchema.safeParse({ memberId: 'm1', points: 1.5, reason: 'Corrección' }).success).toBe(false);
    expect(loyaltyAdjustSchema.safeParse({ memberId: 'm1', points: -20, reason: 'abc' }).success).toBe(false);
    expect(loyaltyAdjustSchema.safeParse({ memberId: 'm1', points: -20, reason: 'Compra sin RUT' }).success).toBe(true);
  });
});

describe('campañas', () => {
  const base = { name: 'Ofertas', subject: 'Ofertas de la semana', intro: 'Esta semana tenemos frutas a precio de feria.' };

  it('limita los productos destacados y valida la fecha', () => {
    const ids = Array.from({ length: MAX_CAMPAIGN_PRODUCTS + 1 }, (_, index) => `p${index}`);
    expect(campaignDraftSchema.safeParse({ ...base, productIds: ids }).success).toBe(false);
    expect(campaignDraftSchema.safeParse({ ...base, validUntil: '31/12/2026' }).success).toBe(false);
    const ok = campaignDraftSchema.safeParse({ ...base, validUntil: '2026-12-31' });
    expect(ok.success && ok.data.segment).toEqual({});
  });

  it('el segmento rechaza rangos absurdos', () => {
    expect(campaignDraftSchema.safeParse({ ...base, segment: { inactiveDays: 3 } }).success).toBe(false);
    expect(campaignDraftSchema.safeParse({ ...base, segment: { inactiveDays: 30, minPoints: 0 } }).success).toBe(false);
    expect(campaignDraftSchema.safeParse({ ...base, segment: { inactiveDays: 30, minPoints: 100 } }).success).toBe(true);
  });

  it('describe el segmento siempre desde los socios con permiso', () => {
    expect(describeSegment({})).toBe('Socios que aceptaron recibir ofertas y tienen correo');
    expect(describeSegment({ inactiveDays: 60, categoryId: 'c1', minPoints: 1500 }, 'Lácteos')).toBe(
      'Socios que aceptaron recibir ofertas y tienen correo, sin compras en los últimos 60 días, que compraron «Lácteos» en los últimos 90 días, con 1.500 puntos o más',
    );
  });

  it('la oferta vence al final del día en Santiago', () => {
    const end = endOfSantiagoDay('2026-12-31');
    expect(santiagoTodayText(end)).toBe('2026-12-31');
    expect(santiagoTodayText(new Date(end.getTime() + 1))).toBe('2027-01-01');
    expect(isPastValidity(end, new Date(end.getTime() - 1000))).toBe(false);
    expect(isPastValidity(end, new Date(end.getTime() + 1000))).toBe(true);
    expect(isPastValidity(null, new Date())).toBe(false);
  });

  it('mide hasta el término de la oferta o, sin fecha, una semana', () => {
    const start = new Date('2026-12-01T15:00:00Z');
    const until = new Date('2026-12-10T02:59:59Z');
    expect(measurementWindow(start, until)).toEqual({ from: start, to: until });
    expect(measurementWindow(start, null).to.getTime() - start.getTime()).toBe(DEFAULT_MEASURE_DAYS * 86_400_000);
    // Una fecha anterior al envío no deja una ventana vacía.
    expect(measurementWindow(start, new Date('2026-11-01T00:00:00Z')).to.getTime()).toBeGreaterThan(start.getTime());
  });

  it('saluda por el primer nombre, nunca con una ficha creada solo con el RUT', () => {
    expect(greetingName('Ana María Soto')).toBe('Ana');
    expect(greetingName('Cliente 12.345.678-5')).toBe('');
    expect(greetingName('Cliente 9.876.543-K')).toBe('');
    expect(greetingName('   ')).toBe('');
  });
});

describe('correo de campaña', () => {
  const input = {
    companyName: 'Almacén <Sur> & Cía',
    companyTaxId: '76.123.456-7',
    subject: 'Ofertas <b>de la semana</b>',
    intro: 'Hola <script>alert(1)</script>\n\nSegunda línea',
    products: [
      { name: 'Palta Hass <kg>', grossPrice: 3990, imageUrl: 'https://cdn.example.cl/palta.jpg' },
      { name: 'Pan', grossPrice: 1590, imageUrl: 'http://inseguro.example.cl/pan.jpg' },
      { name: 'Leche', grossPrice: 1090, imageUrl: 'javascript:alert(1)' },
    ],
    validUntilLabel: 'Válido hasta el 31 de diciembre',
    firstName: 'Ana',
    unsubscribeUrl: 'https://app.example.cl/baja/abc123',
  };

  it('escapa todo lo que escribe la empresa', () => {
    const { html } = buildCampaignEmail(input);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Almacén &lt;Sur&gt; &amp; Cía');
    expect(html).toContain('Palta Hass &lt;kg&gt;');
    expect(html).not.toContain('<b>de la semana</b>');
  });

  it('solo carga imágenes por https', () => {
    const { html } = buildCampaignEmail(input);
    expect(html).toContain('https://cdn.example.cl/palta.jpg');
    expect(html).not.toContain('http://inseguro.example.cl');
    expect(html).not.toContain('javascript:');
  });

  it('identifica al remitente y trae el enlace de baja en el HTML y en el texto', () => {
    const { html, text } = buildCampaignEmail(input);
    expect(html).toContain('href="https://app.example.cl/baja/abc123"');
    expect(html).toContain('No quiero recibir más ofertas');
    expect(html).toContain('76.123.456-7');
    expect(text).toContain('https://app.example.cl/baja/abc123');
    expect(text).toContain('Ana');
  });
});
