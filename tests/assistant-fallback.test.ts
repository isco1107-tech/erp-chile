import { generateAgentWithTools } from '@/modules/agents/services/gemini-agent';

/**
 * El Asistente no puede quedarse mudo porque un modelo agotó su cuota diaria.
 * Se simula Gemini (por modelo) y el proveedor externo, sin red.
 */

const mockGenerate = jest.fn();
jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn(() => ({ models: { generateContent: mockGenerate } })),
}));

const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });
const ask = () => generateAgentWithTools('sistema', [{ role: 'user', parts: [{ text: 'hola' }] }], [], {}, 'reasoning');
const modelsAsked = () => mockGenerate.mock.calls.map(([request]) => (request as { model: string }).model);

const ORIGINAL_ENV = process.env;
const originalFetch = global.fetch;

beforeEach(() => {
  mockGenerate.mockReset();
  process.env = { ...ORIGINAL_ENV, GEMINI_API_KEY: 'prueba', GEMINI_MODEL_REASONING: 'principal', GEMINI_MODEL_FALLBACK: 'respaldo' };
  delete process.env.NVIDIA_API_KEY;
  delete process.env.ASSISTANT_BACKUP_API_KEY;
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  process.env = ORIGINAL_ENV;
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

function configureBackup(reply: string) {
  Object.assign(process.env, { ASSISTANT_BACKUP_API_KEY: 'k', ASSISTANT_BACKUP_BASE_URL: 'https://ia.example/v1', ASSISTANT_BACKUP_MODEL: 'externo' });
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: reply } }] }) });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

it('con la cuota del principal agotada responde el de respaldo, sin insistir ni esperar', async () => {
  mockGenerate.mockRejectedValueOnce(httpError(429)).mockResolvedValueOnce({ text: 'listo' });
  const started = Date.now();
  await expect(ask()).resolves.toBe('listo');
  expect(modelsAsked()).toEqual(['principal', 'respaldo']);
  expect(Date.now() - started).toBeLessThan(1_000);
});

it('un modelo retirado (404) también pasa al de respaldo', async () => {
  mockGenerate.mockRejectedValueOnce(httpError(404)).mockResolvedValueOnce({ text: 'listo' });
  await expect(ask()).resolves.toBe('listo');
  expect(modelsAsked()).toEqual(['principal', 'respaldo']);
});

it('si fallan los dos modelos de Google responde el proveedor externo', async () => {
  const fetchMock = configureBackup('desde fuera');
  mockGenerate.mockRejectedValue(httpError(429));
  await expect(ask()).resolves.toBe('desde fuera');
  expect(modelsAsked()).toEqual(['principal', 'respaldo']);
  expect(fetchMock.mock.calls[0]?.[0]).toBe('https://ia.example/v1/chat/completions');
});

it('una llave rechazada no se repite con otro modelo de Google, va directo al externo', async () => {
  configureBackup('desde fuera');
  mockGenerate.mockRejectedValue(httpError(401));
  await expect(ask()).resolves.toBe('desde fuera');
  expect(modelsAsked()).toEqual(['principal']);
});

it('sin proveedor externo, una llave rechazada llega como error', async () => {
  mockGenerate.mockRejectedValue(httpError(401));
  await expect(ask()).rejects.toMatchObject({ status: 401 });
  expect(modelsAsked()).toEqual(['principal']);
});

it('al último modelo sí se le insiste ante un 429', async () => {
  mockGenerate.mockRejectedValueOnce(httpError(429)).mockRejectedValueOnce(httpError(429)).mockResolvedValueOnce({ text: 'al segundo intento' });
  await expect(ask()).resolves.toBe('al segundo intento');
  expect(modelsAsked()).toEqual(['principal', 'respaldo', 'respaldo']);
}, 10_000);
