import 'server-only';

import { GoogleGenAI, type Content, type FunctionDeclaration, type Part } from '@google/genai';

import { captureException, captureMessage } from '@/lib/observability';

import { resolveAgentModel, resolveExtraLlmTarget, resolveNvidiaTarget, type AgentModelTier, type NvidiaTarget } from './model-tiers';
import { fetchNvidiaCatalog, rankGeminiTextModels, rankNvidiaChatModels } from './model-catalog';
import { generateNvidiaText, generateNvidiaWithTools, isNvidiaModelRetired, markIfModelRetired } from './nvidia-agent';

/**
 * Cliente Gemini compartido por todos los agentes automáticos.
 *
 * Extrae el mismo patrón ya probado en
 * src/modules/import/services/ai-scan.service.ts (modelo, throttling,
 * reintento ante 429) en vez de reinventarlo: mismo modelo por defecto
 * (`gemini-3.6-flash`, tier gratuito; cada llamada elige su nivel de capacidad,
 * ver `model-tiers.ts`), misma variable de entorno (`GEMINI_API_KEY`) y el mismo
 * espaciado de ~10 solicitudes/minuto entre llamadas dentro de un mismo
 * proceso — relevante acá porque el cron de agentes (`/api/agents/run`)
 * puede llamar a este cliente varias veces seguidas dentro del mismo ciclo
 * (una empresa por vez, en secuencia, nunca en paralelo).
 *
 * Igual que en ai-scan.service.ts: tier gratuito de Google, así que el
 * contenido enviado puede usarse para mejorar sus productos. Los agentes solo
 * envían datos ya agregados/anonimizables de la propia empresa (ventas,
 * datos de un lead) — nunca credenciales ni datos de terceros ajenos al lead.
 *
 * Requiere `GEMINI_API_KEY` en el entorno (mismo valor que usa el escaneo de
 * facturas). Sin ella, cualquier llamada de un agente falla y `runAgent()` la
 * registra como `AgentRun.status = FAILED` sin tumbar el resto del cron.
 *
 * Nivel `reasoning` con `NVIDIA_API_KEY` configurada: el texto libre y el
 * tool-calling van primero a NVIDIA (`nvidia-agent.ts`) y, si esa llamada
 * falla por lo que sea (cuota, modelo inexistente, timeout), se repite
 * completa con Gemini. Ojo: en ese caso las tools del Asistente se ejecutan de
 * nuevo: son consultas de lectura o `proposeAction`, que solo firma una
 * propuesta sin escribir nada.
 */

/** Espaciado mínimo entre llamadas para no superar ~10 solicitudes/minuto del tier gratuito. */
const MIN_INTERVAL_MS = 6_500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let cachedClient: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!cachedClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('Falta configurar GEMINI_API_KEY en el servidor');
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

function isRateLimitError(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ?? (error as { code?: number })?.code;
  return status === 429;
}

/** Errores de red/servidor transitorios — vale la pena reintentarlos igual que un 429, no son culpa del caller. */
function isTransientError(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ?? (error as { code?: number })?.code;
  return status === 500 || status === 502 || status === 503 || status === 504;
}

let lastCallAt = 0;
async function throttle(): Promise<void> {
  const wait = lastCallAt + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
}

/**
 * Reintentos con backoff ante 429/5xx, antes de darle un error al usuario.
 * Compartido por todas las formas de llamar a Gemini de este archivo.
 *
 * El backoff es corto y fijo (no exponencial sobre `MIN_INTERVAL_MS`) a
 * propósito: esto corre dentro de una función serverless de Vercel que
 * responde a un usuario esperando en el chat — un backoff de decenas de
 * segundos haría que la plataforma corte la función por timeout antes de
 * terminar de reintentar, cambiando "falla al toque" por "falla lento", sin
 * arreglar nada. 2 reintentos cortos alcanzan para absorber una ráfaga
 * normal de uso sin acercarse al límite de duración de la función.
 */
const MAX_RETRIES = 2;
const RETRY_BACKOFF_MS = [1_500, 3_000];

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  for (;;) {
    await throttle();
    try {
      return await fn();
    } catch (error) {
      if (attempt >= MAX_RETRIES || (!isRateLimitError(error) && !isTransientError(error))) throw error;
      await sleep(RETRY_BACKOFF_MS[attempt] ?? RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1]!);
      attempt++;
      lastCallAt = Date.now();
    }
  }
}

/**
 * Auto-recuperación de modelos retirados. Google también da de baja IDs
 * (404 NOT_FOUND): se consulta el catálogo, se elige el `flash` vigente más
 * nuevo y se recuerda en esta instancia para no volver a pisar el caído.
 */
const geminiReplacements = new Map<string, string>();

function activeGeminiModel(model: string): string {
  return geminiReplacements.get(model) ?? model;
}

function isGeminiModelGone(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ?? (error as { code?: number })?.code;
  if (status === 404) return true;
  const message = error instanceof Error ? error.message : '';
  return status === 400 && /no longer available|not found|retired|deprecated/i.test(message);
}

async function discoverGeminiReplacement(dead: string): Promise<string | null> {
  try {
    const entries: Array<{ name?: string | null; supportedActions?: string[] | null }> = [];
    const pager = await getClient().models.list({ config: { pageSize: 100 } });
    for await (const model of pager) entries.push({ name: model.name, supportedActions: model.supportedActions });
    return rankGeminiTextModels(entries, new Set([dead]))[0] ?? null;
  } catch (error) {
    captureException(error, { module: 'agents', extra: { provider: 'gemini', call: 'list-models', dead } });
    return null;
  }
}

async function withGeminiModelRecovery<T>(model: string, run: (model: string) => Promise<T>): Promise<T> {
  const current = activeGeminiModel(model);
  try {
    return await run(current);
  } catch (error) {
    if (!isGeminiModelGone(error)) throw error;
    const replacement = await discoverGeminiReplacement(current);
    if (!replacement) throw error;
    geminiReplacements.set(model, replacement);
    captureMessage(
      `Gemini retiró el modelo ${current}: se usa ${replacement} automáticamente. Define GEMINI_MODEL_* con un modelo vigente para dejarlo fijo.`,
      'warn',
      { module: 'agents', extra: { provider: 'gemini', dead: current, replacement } }
    );
    return run(replacement);
  }
}

/**
 * Prueba un modelo de NVIDIA y, si fue retirado (404/410), el catálogo del
 * proveedor aporta el siguiente mejor (hasta 3 en total). Devuelve `null` si
 * ninguno respondió: el caller sigue con Gemini. El que funcionó se recuerda
 * para las próximas llamadas de esta instancia.
 */
const nvidiaReplacements = new Map<string, string>();
const MAX_NVIDIA_MODELS_TRIED = 3;

async function nextNvidiaTarget(target: NvidiaTarget, tried: Set<string>): Promise<NvidiaTarget | null> {
  // Un proveedor adicional (`url` propia) tiene otro catálogo: no se adivina.
  if (target.url) return null;
  const ids = await fetchNvidiaCatalog(target.apiKey);
  const exclude = new Set([...tried].filter(Boolean));
  for (const id of rankNvidiaChatModels(ids, exclude)) {
    if (!isNvidiaModelRetired(id)) return { ...target, model: id };
  }
  return null;
}

async function runWithNvidia<T>(
  target: NvidiaTarget,
  call: 'text' | 'tools',
  run: (target: NvidiaTarget) => Promise<T>
): Promise<{ value: T; model: string } | null> {
  const remembered = nvidiaReplacements.get(target.model);
  let current: NvidiaTarget | null = remembered && !isNvidiaModelRetired(remembered) ? { ...target, model: remembered } : target;
  const tried = new Set<string>([target.model]);
  for (let attempt = 0; attempt < MAX_NVIDIA_MODELS_TRIED && current; attempt++) {
    tried.add(current.model);
    if (!isNvidiaModelRetired(current.model)) {
      try {
        const value = await run(current);
        if (current.model !== target.model) nvidiaReplacements.set(target.model, current.model);
        return { value, model: current.model };
      } catch (error) {
        reportNvidiaFallback(error, current, call);
        // Un error que no es "el modelo ya no existe" (cuota, timeout) no se arregla cambiando de modelo.
        if (!isNvidiaModelRetired(current.model)) return null;
      }
    }
    current = await nextNvidiaTarget(target, tried);
  }
  return null;
}

interface GenerateContentRequest {
  model: string;
  contents: Array<{ role: string; parts: Array<{ text: string }> }>;
  config: {
    systemInstruction: string;
    maxOutputTokens?: number;
    responseMimeType?: string;
    responseJsonSchema?: Record<string, unknown>;
  };
}

async function callWithRetry(request: GenerateContentRequest): Promise<string | undefined> {
  const client = getClient();
  const response = await withGeminiModelRecovery(request.model, (model) =>
    withRetry(() => client.models.generateContent({ ...request, model }))
  );
  return response.text;
}

/** El usuario igual recibe respuesta (de Gemini); esto deja rastro de que NVIDIA falló y por qué. */
function reportNvidiaFallback(error: unknown, target: NvidiaTarget, call: 'text' | 'tools'): void {
  // Modelo dado de baja: es configuración, no un error por consulta. Un aviso
  // (una vez por instancia) con lo que hay que hacer, y no se vuelve a intentar.
  if (markIfModelRetired(error, target.model)) {
    captureMessage(
      `NVIDIA retiró el modelo ${target.model}: los agentes siguen con Gemini. Define NVIDIA_MODEL_REASONING con un modelo vigente del catálogo.`,
      'warn',
      { module: 'agents', extra: { provider: 'nvidia', model: target.model, call } }
    );
    return;
  }
  captureException(error, { module: 'agents', extra: { provider: 'nvidia', model: target.model, call, fallback: 'gemini' } });
}

/**
 * Texto libre corto (resúmenes, copys, borradores de correo). Usado por los
 * roles CEO, CMO y OUTREACH.
 */
export async function generateAgentText(
  systemPrompt: string,
  userPrompt: string,
  tier: AgentModelTier = 'standard',
  options?: { geminiModel?: string; maxOutputTokens?: number; json?: boolean; extraProvider?: boolean }
): Promise<string> {
  // Proveedores gratuitos primero (NVIDIA, luego el adicional que configure el
  // administrador): Gemini queda de respaldo y solo gasta su cuota si ambos fallan.
  const targets = [resolveNvidiaTarget(tier), options?.extraProvider ? resolveExtraLlmTarget() : null];
  for (const target of targets) {
    if (!target) continue;
    const result = await runWithNvidia(target, 'text', (candidate) =>
      generateNvidiaText(
        options?.maxOutputTokens ? { ...candidate, maxTokens: options.maxOutputTokens } : candidate,
        systemPrompt,
        userPrompt
      )
    );
    if (result) return result.value;
  }

  const text = await callWithRetry({
    model: options?.geminiModel ?? resolveAgentModel(tier),
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    config: {
      systemInstruction: systemPrompt,
      ...(options?.json ? { responseMimeType: 'application/json' } : {}),
      ...(options?.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
    },
  });
  if (!text) throw new Error('El modelo no devolvió una respuesta');
  return text.trim();
}

/**
 * Respuesta JSON estructurada validada contra un schema. Mismo subconjunto de
 * JSON Schema que soporta Gemini que en ai-scan.service.ts (sin `nullable` ni
 * arrays de tipos): los campos opcionales se dejan fuera de `required`.
 * `parse` valida/normaliza el JSON crudo (ej. con Zod) y lanza si no calza —
 * `runAgent()` capturará ese error y marcará la corrida como `FAILED`.
 */
export async function generateAgentJson<T>(
  systemPrompt: string,
  userPrompt: string,
  jsonSchema: Record<string, unknown>,
  parse: (raw: unknown) => T,
  tier: AgentModelTier = 'standard'
): Promise<T> {
  const text = await callWithRetry({
    model: resolveAgentModel(tier),
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
      responseJsonSchema: jsonSchema,
    },
  });
  if (!text) throw new Error('El modelo no devolvió una respuesta estructurada');

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(text);
  } catch {
    throw new Error('La respuesta del modelo no tuvo el formato JSON esperado');
  }
  return parse(rawJson);
}

/**
 * Texto con búsqueda en Google (grounding): el modelo consulta la web antes
 * de responder y `sources` trae los sitios que citó. Solo Gemini ofrece esto,
 * por eso no pasa por NVIDIA en ningún nivel. La búsqueda con Google no admite
 * `responseJsonSchema`: si se necesita JSON, se pide en el prompt y el caller
 * lo extrae del texto.
 */
export async function generateGroundedText(
  systemPrompt: string,
  userPrompt: string,
  tier: AgentModelTier = 'standard'
): Promise<{ text: string; sources: string[] }> {
  const client = getClient();
  const response = await withGeminiModelRecovery(resolveAgentModel(tier), (model) =>
    withRetry(() =>
      client.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        config: { systemInstruction: systemPrompt, tools: [{ googleSearch: {} }] },
      })
    )
  );
  const text = response.text?.trim();
  if (!text) throw new Error('El modelo no devolvió una respuesta');
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources = [...new Set(chunks.map((chunk) => chunk.web?.title?.trim() ?? '').filter(Boolean))];
  return { text, sources };
}

/** Tope de vueltas del loop de tool-calling: corta un modelo que no converge en vez de encadenar llamadas indefinidamente. */
const MAX_TOOL_ITERATIONS = 4;

/**
 * Conversación con tool-calling (function calling de Gemini): el modelo puede
 * pedir una o más `FunctionCall` en vez de responder texto directo; acá se
 * ejecutan contra `executors` y se le devuelve el resultado como
 * `functionResponse`, en el mismo turno si pidió varias a la vez, hasta que
 * responda texto o se agoten las vueltas. Usado por el Asistente
 * (`src/app/api/ai/manual-assistant/route.ts`) — nunca por los agentes CEO/CFO/COO
 * automáticos, que no necesitan tools todavía.
 */
export async function generateAgentWithTools(
  systemPrompt: string,
  initialContents: Content[],
  tools: FunctionDeclaration[],
  executors: Record<string, (args: Record<string, unknown>) => Promise<unknown>>,
  tier: AgentModelTier = 'standard'
): Promise<string> {
  const nvidia = resolveNvidiaTarget(tier);
  if (nvidia) {
    const result = await runWithNvidia(nvidia, 'tools', (candidate) =>
      generateNvidiaWithTools(candidate, systemPrompt, initialContents, tools, executors, MAX_TOOL_ITERATIONS)
    );
    if (result) return result.value;
  }

  const client = getClient();
  const contents: Content[] = [...initialContents];
  const model = resolveAgentModel(tier);

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    // Antes esta llamada iba directo a `client.models.generateContent`, sin
    // pasar por `withRetry` — un solo 429 (muy fácil de gatillar: la cuota
    // gratuita de ~10 req/min se comparte entre el Asistente del
    // Manual y el cron de agentes CEO/CFO/COO de TODAS las empresas) tumbaba
    // la respuesta de inmediato en vez de reintentar. Con `withRetry` (hasta
    // 4 reintentos con backoff exponencial) absorbe ráfagas normales de uso.
    const response = await withGeminiModelRecovery(model, (activeModel) =>
      withRetry(() =>
        client.models.generateContent({
          model: activeModel,
          contents,
          config: {
            systemInstruction: systemPrompt,
            // Solo se manda `tools` cuando hay funciones reales que ofrecer — el
            // asistente del Manual de Usuario reusa esta función únicamente por
            // el soporte de historial multi-turno (`initialContents`), sin
            // ninguna tool, y no vale la pena arriesgarse a que la API rechace
            // `functionDeclarations: []` como config inválida.
            ...(tools.length > 0 ? { tools: [{ functionDeclarations: tools }] } : {}),
          },
        })
      )
    );

    const calls = response.functionCalls;
    if (!calls || calls.length === 0) {
      const text = response.text;
      if (!text) throw new Error('El modelo no devolvió una respuesta');
      return text.trim();
    }

    const modelTurn = response.candidates?.[0]?.content;
    if (modelTurn) contents.push(modelTurn);

    const responseParts: Part[] = [];
    for (const call of calls) {
      const executor = call.name ? executors[call.name] : undefined;
      let output: unknown;
      if (!executor) {
        output = { error: `Herramienta desconocida: ${call.name ?? '(sin nombre)'}` };
      } else {
        try {
          output = await executor(call.args ?? {});
        } catch (error) {
          output = { error: error instanceof Error ? error.message : String(error) };
        }
      }
      responseParts.push({ functionResponse: { name: call.name, id: call.id, response: { output } } });
    }
    contents.push({ role: 'user', parts: responseParts });
  }

  throw new Error('El copiloto no pudo terminar de responder tras varias consultas a los datos — intenta reformular la pregunta');
}

export interface ModelProbe {
  configured: boolean;
  ok: boolean;
  model?: string;
}

/**
 * Prueba real (una llamada mínima) de cada proveedor del nivel `reasoning`,
 * el del Asistente. Pasa por las mismas rutas de auto-recuperación: si un
 * modelo fue retirado, la sonda ya deja elegido el reemplazo y lo informa.
 * La usa el cron diario `/api/agents/models-health/cron`.
 */
export async function probeAgentModels(): Promise<{ nvidia: ModelProbe; gemini: ModelProbe }> {
  const nvidiaTarget = resolveNvidiaTarget('reasoning');
  let nvidia: ModelProbe = { configured: false, ok: false };
  if (nvidiaTarget) {
    const result = await runWithNvidia(nvidiaTarget, 'text', (candidate) =>
      generateNvidiaText({ ...candidate, maxTokens: 768 }, 'Responde solo: OK', 'OK')
    );
    nvidia = { configured: true, ok: result !== null, model: result?.model ?? nvidiaTarget.model };
  }

  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY);
  let gemini: ModelProbe = { configured: geminiConfigured, ok: false };
  if (geminiConfigured) {
    const configuredModel = resolveAgentModel('reasoning');
    try {
      await withGeminiModelRecovery(configuredModel, (model) =>
        withRetry(() => getClient().models.generateContent({ model, contents: 'Responde solo: OK', config: { maxOutputTokens: 16 } }))
      );
      gemini = { configured: true, ok: true, model: activeGeminiModel(configuredModel) };
    } catch (error) {
      captureException(error, { module: 'agents', extra: { provider: 'gemini', call: 'probe', model: activeGeminiModel(configuredModel) } });
      gemini = { configured: true, ok: false, model: activeGeminiModel(configuredModel) };
    }
  }
  return { nvidia, gemini };
}
