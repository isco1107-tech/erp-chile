import 'server-only';

import type { FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import { AI_PROVIDER_INFO, chatModels, type AiProvider } from '../catalog';

/**
 * Llamadas a Claude y GPT con la clave de la persona. Los dos destinos son fijos (la clave nunca viaja
 * a otra parte) y ningún error de aquí lleva la clave ni el cuerpo que se envió.
 */

const ANTHROPIC_URL = 'https://api.anthropic.com/v1';
const OPENAI_URL = 'https://api.openai.com/v1';
const MAX_TOOL_ROUNDS = 6;
const MAX_OUTPUT_TOKENS = 8_000;
const TURN_TIMEOUT_MS = 55_000;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProviderRequest {
  apiKey: string;
  model: string;
  system: string;
  messages: ChatTurn[];
  tools: FunctionDeclaration[];
  executors: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
}

/** Error que se le puede mostrar tal cual a la persona. */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

function errorFor(provider: AiProvider, status: number): AiProviderError {
  const { label, company } = AI_PROVIDER_INFO[provider];
  if (status === 401) return new AiProviderError(`${company} rechazó tu clave. Vuelve a conectar ${label}.`, 400);
  if (status === 403) return new AiProviderError(`Tu clave de ${company} no tiene permiso para esto. Revisa sus permisos.`, 400);
  if (status === 429) return new AiProviderError(`Tu cuenta de ${company} llegó a su límite o no tiene saldo.`, 429);
  if (status === 400 || status === 404) return new AiProviderError(`${company} no aceptó la consulta. Prueba con otro modelo o revisa el saldo de tu cuenta.`, 400);
  return new AiProviderError(`${label} no está respondiendo ahora. Intenta de nuevo en un momento.`, 502);
}

function headers(provider: AiProvider, apiKey: string): Record<string, string> {
  return provider === 'claude'
    ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }
    : { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' };
}

async function call(provider: AiProvider, url: string, apiKey: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: headers(provider, apiKey),
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal,
    });
  } catch {
    throw errorFor(provider, 0);
  }
  if (!response.ok) throw errorFor(provider, response.status);
  return response.json();
}

const modelListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

/** Modelos de conversación que la clave puede usar. Sirve además para comprobarla. */
export async function listModels(provider: AiProvider, apiKey: string): Promise<string[]> {
  const url = provider === 'claude' ? `${ANTHROPIC_URL}/models?limit=100` : `${OPENAI_URL}/models`;
  const json = modelListSchema.parse(await call(provider, url, apiKey, AbortSignal.timeout(15_000)));
  return chatModels(provider, json.data.map((model) => model.id));
}

function schemaOf(declaration: FunctionDeclaration): Record<string, unknown> {
  return (declaration.parametersJsonSchema as Record<string, unknown> | undefined) ?? { type: 'object', properties: {} };
}

async function runTool(request: ProviderRequest, name: string, args: unknown): Promise<{ output: string; failed: boolean }> {
  const executor = Object.hasOwn(request.executors, name) ? request.executors[name] : undefined;
  if (!executor) return { output: JSON.stringify({ error: `No existe la herramienta ${name}` }), failed: true };
  try {
    const result = await executor(args && typeof args === 'object' ? (args as Record<string, unknown>) : {});
    return { output: JSON.stringify(result ?? null), failed: false };
  } catch {
    return { output: JSON.stringify({ error: 'La herramienta falló' }), failed: true };
  }
}

const TOO_MANY_ROUNDS = 'No logré terminar con esos datos. Pídelo en pasos más chicos.';
const NO_TEXT = 'No obtuve una respuesta. Intenta reformular la pregunta.';

const claudeSchema = z.object({
  stop_reason: z.string().nullish(),
  content: z.array(z.looseObject({ type: z.string(), text: z.string().optional(), id: z.string().optional(), name: z.string().optional(), input: z.unknown().optional() })),
});

async function runClaude(request: ProviderRequest, signal: AbortSignal): Promise<string> {
  // La conversación tiene que empezar con la persona (el recorte del historial puede dejar antes una respuesta).
  const first = request.messages.findIndex((message) => message.role === 'user');
  const messages: unknown[] = request.messages.slice(Math.max(first, 0)).map(({ role, content }) => ({ role, content }));
  const tools = request.tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: schemaOf(tool) }));

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const reply = claudeSchema.parse(
      await call('claude', `${ANTHROPIC_URL}/messages`, request.apiKey, signal, {
        model: request.model,
        max_tokens: MAX_OUTPUT_TOKENS,
        // El manual es largo y se repite en cada vuelta: con caché le cuesta bastante menos a la persona.
        system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
        tools,
        messages,
      })
    );
    if (reply.stop_reason !== 'tool_use') {
      const text = reply.content.filter((block) => block.type === 'text').map((block) => block.text ?? '').join('').trim();
      return text || NO_TEXT;
    }
    // El contenido vuelve intacto (incluidos los bloques de razonamiento que exige la API).
    messages.push({ role: 'assistant', content: reply.content });
    const results: unknown[] = [];
    for (const block of reply.content) {
      if (block.type !== 'tool_use') continue;
      const { output, failed } = await runTool(request, block.name ?? '', block.input);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: output, ...(failed ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results });
  }
  return TOO_MANY_ROUNDS;
}

const openAiSchema = z.object({
  output: z.array(
    z.looseObject({
      type: z.string(),
      call_id: z.string().optional(),
      name: z.string().optional(),
      arguments: z.string().optional(),
      content: z.array(z.looseObject({ type: z.string(), text: z.string().optional(), refusal: z.string().optional() })).nullish(),
    })
  ),
});

function parseArguments(raw: string | undefined): unknown {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

async function runOpenAi(request: ProviderRequest, signal: AbortSignal): Promise<string> {
  const input: unknown[] = request.messages.map(({ role, content }) => ({ role, content }));
  const tools = request.tools.map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: schemaOf(tool), strict: false }));

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const reply = openAiSchema.parse(
      await call('openai', `${OPENAI_URL}/responses`, request.apiKey, signal, {
        model: request.model,
        instructions: request.system,
        input,
        tools,
        max_output_tokens: MAX_OUTPUT_TOKENS,
        // Nada queda guardado en OpenAI; el razonamiento vuelve cifrado para poder seguir entre vueltas.
        store: false,
        include: ['reasoning.encrypted_content'],
      })
    );
    const calls = reply.output.filter((item) => item.type === 'function_call');
    if (calls.length === 0) {
      const text = reply.output
        .flatMap((item) => (item.type === 'message' ? (item.content ?? []) : []))
        .map((part) => part.text ?? part.refusal ?? '')
        .join('')
        .trim();
      return text || NO_TEXT;
    }
    input.push(...reply.output);
    for (const item of calls) {
      const { output } = await runTool(request, item.name ?? '', parseArguments(item.arguments));
      input.push({ type: 'function_call_output', call_id: item.call_id, output });
    }
  }
  return TOO_MANY_ROUNDS;
}

export async function runPersonalAi(provider: AiProvider, request: ProviderRequest): Promise<string> {
  const signal = AbortSignal.timeout(TURN_TIMEOUT_MS);
  return provider === 'claude' ? runClaude(request, signal) : runOpenAi(request, signal);
}
