import { buildSheetPayload, nextSend, reportErrorToSheet, resetErrorSheetThrottle } from '@/lib/observability/error-sheet';

describe('Puente error → planilla de errores', () => {
  const env = { ...process.env };

  afterEach(() => {
    process.env = { ...env };
    resetErrorSheetThrottle();
    jest.restoreAllMocks();
  });

  it('sanea el mensaje y el stack, y no manda userId', () => {
    const error = new Error('Falla con ana@empresa.cl folio 1234567');
    const payload = buildSheetPayload(
      { level: 'error', module: 'ventas', message: error.message, error, companyId: 'cmp_1' },
      'abc123def456',
      1,
      's3creto',
    );
    expect(payload.mensaje).not.toMatch(/ana@empresa\.cl|1234567/);
    expect(payload.empresa).toBe('cmp_1');
    expect(JSON.stringify(payload)).not.toMatch(/userId/);
  });

  it('agrupa la misma huella por un minuto y suma las repeticiones al siguiente envío', () => {
    expect(nextSend('h1', 0)).toBe(1);
    expect(nextSend('h1', 10_000)).toBeNull();
    expect(nextSend('h1', 20_000)).toBeNull();
    expect(nextSend('h1', 61_000)).toBe(3);
    expect(nextSend('h2', 61_000)).toBe(1);
  });

  it('sin variables o fuera de producción no hace ninguna llamada de red', async () => {
    delete process.env.ERROR_SHEET_URL;
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await reportErrorToSheet({ level: 'error', module: 'ventas', message: 'Boom' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('en producción envía a la URL de Apps Script con el secreto, y nunca lanza', async () => {
    process.env.ERROR_SHEET_URL = 'https://script.google.com/macros/s/abc/exec';
    process.env.ERROR_SHEET_SECRET = 's3creto';
    process.env.VERCEL_ENV = 'production';
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('red caída'));
    await expect(reportErrorToSheet({ level: 'error', module: 'ventas', message: 'Boom' })).resolves.toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://script.google.com/macros/s/abc/exec');
    expect(JSON.parse(String(init?.body))).toMatchObject({ secret: 's3creto', modulo: 'ventas', veces: 1 });
  });

  it('rechaza una URL que no sea de Apps Script', async () => {
    process.env.ERROR_SHEET_URL = 'https://otro-sitio.com/hook';
    process.env.ERROR_SHEET_SECRET = 's3creto';
    process.env.VERCEL_ENV = 'production';
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await reportErrorToSheet({ level: 'error', module: 'ventas', message: 'Boom' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
