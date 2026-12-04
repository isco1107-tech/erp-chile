jest.mock('@/lib/auth/guards', () => {
  class AuthError extends Error {
    status = 401;
  }
  class TenantInactiveError extends Error {}
  return { AuthError, TenantInactiveError, getAuthContext: jest.fn(), authErrorMessage: () => null };
});
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));

import type { FunctionDeclaration } from '@google/genai';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { chatModels, pickDefaultModel } from '@/modules/personal-ai/catalog';
import { AiProviderError, listModels, runPersonalAi, type ProviderRequest } from '@/modules/personal-ai/services/providers';
import { connectPersonalAiAction, disconnectPersonalAiAction, getPersonalAiStatusAction } from '@/modules/personal-ai/actions/personal-ai.actions';
import { POST } from '@/app/api/ai/manual-assistant/route';

/** Claude y GPT dentro de Aether con la clave de la persona. Los proveedores se simulan: sin red. */

const KEY = 'sk-ant-api03-clave-secreta-de-prueba-9876';
const originalFetch = global.fetch;
const originalEnv = process.env;
const fetchMock = jest.fn();

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const sentBody = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

const tool: FunctionDeclaration = { name: 'findProducts', description: 'Busca', parametersJsonSchema: { type: 'object', properties: { query: { type: 'string' } } } };
const executor = jest.fn(async () => ({ stock: 7 }));
const request = (model: string): ProviderRequest => ({
  apiKey: KEY,
  model,
  system: 'instrucciones',
  messages: [
    { role: 'assistant', content: 'respuesta vieja' },
    { role: 'user', content: '¿stock?' },
  ],
  tools: [tool],
  executors: { findProducts: executor },
});

const session = { id: 'u1', companyId: 'c1', email: 'ana@empresa.cl', name: 'Ana', companyName: 'Empresa', permissions: [] as string[], features: {} };

beforeEach(() => {
  process.env = { ...originalEnv, TOTP_ENCRYPTION_KEY: 'a'.repeat(64) };
  delete process.env.GEMINI_API_KEY;
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.mocked(getAuthContext).mockResolvedValue(session as unknown as Awaited<ReturnType<typeof getAuthContext>>);
});
afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
  fetchMock.mockReset();
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

const allow = (enabled: boolean) =>
  jest.spyOn(prisma.companySettings, 'findUnique').mockResolvedValue({ mcpConnectorEnabled: enabled } as never);

describe('catálogo de modelos', () => {
  it('deja solo los de conversación y prefiere el recomendado', () => {
    const openai = chatModels('openai', ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-image-2', 'gpt-realtime', 'gpt-6-audio', 'text-embedding-3-large', 'gpt-4o']);
    expect(openai).toEqual(['gpt-6.2-sol', 'gpt-6.2-astra']);
    expect(pickDefaultModel('openai', openai)).toBe('gpt-6.2-sol');
    expect(pickDefaultModel('claude', ['claude-haiku-5-5'])).toBe('claude-haiku-5-5');
    expect(pickDefaultModel('claude', [])).toBeNull();
  });
});

describe('Claude', () => {
  it('usa la herramienta, devuelve intacto lo que pensó y responde con el texto final', async () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 'firma' },
      { type: 'tool_use', id: 't1', name: 'findProducts', input: { query: 'café' } },
    ];
    fetchMock
      .mockResolvedValueOnce(json({ stop_reason: 'tool_use', content }))
      .mockResolvedValueOnce(json({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Quedan 7' }] }));

    await expect(runPersonalAi('claude', request('claude-sonnet-5-5'))).resolves.toBe('Quedan 7');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe(KEY);
    expect(init.redirect).toBe('error');
    expect(sentBody(0)).not.toHaveProperty('temperature');
    // El historial recortado no puede empezar con una respuesta.
    expect(sentBody(0).messages[0]).toEqual({ role: 'user', content: '¿stock?' });
    expect(executor).toHaveBeenCalledWith({ query: 'café' });
    expect(sentBody(1).messages[1]).toEqual({ role: 'assistant', content });
    expect(sentBody(1).messages[2].content[0]).toEqual({ type: 'tool_result', tool_use_id: 't1', content: '{"stock":7}' });
  });

  it('no ejecuta herramientas que no se le ofrecieron', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'constructor', input: {} }] }))
      .mockResolvedValueOnce(json({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }));
    await runPersonalAi('claude', request('claude-sonnet-5-5'));
    expect(sentBody(1).messages[2].content[0].is_error).toBe(true);
    expect(executor).not.toHaveBeenCalled();
  });

  it('corta si la IA no deja de pedir herramientas', async () => {
    fetchMock.mockResolvedValue(json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'findProducts', input: {} }] }));
    await expect(runPersonalAi('claude', request('claude-sonnet-5-5'))).resolves.toMatch(/No logré terminar/);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});

describe('GPT', () => {
  it('usa Responses sin guardar nada y reenvía todo lo que devolvió antes del resultado', async () => {
    const output = [
      { type: 'reasoning', id: 'r1', encrypted_content: 'xyz' },
      { type: 'function_call', call_id: 'f1', name: 'findProducts', arguments: '{"query":"café"}' },
    ];
    fetchMock
      .mockResolvedValueOnce(json({ output }))
      .mockResolvedValueOnce(json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Quedan 7' }] }] }));

    await expect(runPersonalAi('openai', request('gpt-6.2-sol'))).resolves.toBe('Quedan 7');

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.openai.com/v1/responses');
    expect(sentBody(0)).toMatchObject({ store: false, include: ['reasoning.encrypted_content'], instructions: 'instrucciones' });
    expect(sentBody(0).tools[0]).toMatchObject({ type: 'function', name: 'findProducts' });
    expect(sentBody(1).input.slice(-3)).toEqual([...output, { type: 'function_call_output', call_id: 'f1', output: '{"stock":7}' }]);
  });
});

describe('errores del proveedor', () => {
  it.each([
    [401, /rechazó tu clave/],
    [429, /límite o no tiene saldo/],
    [500, /no está respondiendo/],
  ])('con %i dice qué pasa sin repetir la clave', async (status, expected) => {
    fetchMock.mockResolvedValue(json({ error: { message: `mala clave ${KEY}` } }, status));
    const error = await listModels('claude', KEY).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as Error).message).toMatch(expected);
    expect((error as Error).message).not.toContain(KEY);
  });
});

describe('conectar la clave', () => {
  it('no llama a nadie si la empresa no lo permite', async () => {
    allow(false);
    const result = await connectPersonalAiAction({ provider: 'claude', apiKey: KEY });
    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('la comprueba, la guarda cifrada y ni la bitácora ni la respuesta la llevan', async () => {
    allow(true);
    const upsert = jest.spyOn(prisma.aiProviderKey, 'upsert').mockResolvedValue({ id: 'k1' } as never);
    fetchMock.mockResolvedValue(json({ data: [{ id: 'claude-sonnet-5-5' }] }));

    const result = await connectPersonalAiAction({ provider: 'claude', apiKey: `  ${KEY}  ` });

    expect(result).toEqual({ success: true, data: { provider: 'claude', model: 'claude-sonnet-5-5', keyHint: '9876' } });
    const saved = upsert.mock.calls[0][0];
    expect(saved.where).toEqual({ companyId_userId_provider: { companyId: 'c1', userId: 'u1', provider: 'claude' } });
    expect(JSON.stringify(saved)).not.toContain(KEY);
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ entity: 'AiProviderKey', entityId: 'k1' }));
    expect(JSON.stringify(jest.mocked(createAuditLog).mock.calls)).not.toContain(KEY);
  });

  it('no guarda una clave que el proveedor rechaza', async () => {
    allow(true);
    const upsert = jest.spyOn(prisma.aiProviderKey, 'upsert');
    fetchMock.mockResolvedValue(json({}, 401));
    expect((await connectPersonalAiAction({ provider: 'openai', apiKey: KEY })).success).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('el estado no incluye la clave, y quitarla solo toca la propia', async () => {
    allow(true);
    const findMany = jest.spyOn(prisma.aiProviderKey, 'findMany').mockResolvedValue([{ provider: 'claude', keyHint: '9876', model: 'm' }] as never);
    await getPersonalAiStatusAction();
    expect(findMany.mock.calls[0]?.[0]).toMatchObject({ where: { companyId: 'c1', userId: 'u1' }, select: { provider: true, keyHint: true, model: true } });

    jest.spyOn(prisma.aiProviderKey, 'findUnique').mockResolvedValue({ id: 'k1' } as never);
    const remove = jest.spyOn(prisma.aiProviderKey, 'deleteMany').mockResolvedValue({ count: 1 });
    await disconnectPersonalAiAction('claude');
    expect(remove).toHaveBeenCalledWith({ where: { id: 'k1', companyId: 'c1', userId: 'u1' } });
  });
});

describe('el Asistente con la clave propia', () => {
  const ask = () =>
    POST(new Request('http://aether.test/api/ai/manual-assistant', { method: 'POST', body: JSON.stringify({ provider: 'claude', messages: [{ role: 'user', content: 'hola' }] }) }));

  async function storedKey() {
    const { encryptIntegrationCredential } = await import('@/lib/integrations/crypto');
    return jest.spyOn(prisma.aiProviderKey, 'findUnique').mockResolvedValue({ apiCredential: encryptIntegrationCredential(KEY), model: 'claude-sonnet-5-5' } as never);
  }

  it('responde con Claude aunque la plataforma no tenga IA propia', async () => {
    allow(true);
    const findUnique = await storedKey();
    fetchMock.mockResolvedValue(json({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hola Ana' }] }));
    const response = await ask();
    await expect(response.json()).resolves.toEqual({ success: true, data: { reply: 'Hola Ana', pendingAction: null } });
    expect(findUnique.mock.calls[0][0].where).toEqual({ companyId_userId_provider: { companyId: 'c1', userId: 'u1', provider: 'claude' } });
    expect(fetchMock.mock.calls[0][1].headers['x-api-key']).toBe(KEY);
  });

  it('se corta si la empresa lo apagó, aunque la clave siga guardada', async () => {
    allow(false);
    await storedKey();
    expect((await ask()).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('le dice a la persona que su cuenta no tiene saldo', async () => {
    allow(true);
    await storedKey();
    fetchMock.mockResolvedValue(json({}, 429));
    const response = await ask();
    expect(response.status).toBe(429);
    expect((await response.json()).error).toMatch(/saldo/);
  });
});
