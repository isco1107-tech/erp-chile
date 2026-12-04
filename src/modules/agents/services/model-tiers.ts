/**
 * Nivel de capacidad que pide cada uso de IA del ERP, para no pagar (en cuota
 * o en latencia) un modelo de razonamiento donde basta uno liviano, ni quedarse
 * corto donde la tarea lo exige:
 *
 * - `lite`: emparejar o mapear en volumen (productos de una factura, columnas
 *   de una importación). Mucho texto de entrada, respuesta mecánica.
 * - `standard`: recomendaciones estructuradas sobre métricas ya calculadas
 *   (CFO, COO, Ventas, organigrama).
 * - `reasoning`: síntesis entre varias fuentes (prioridades del CEO) y el
 *   Asistente, que encadena consultas a los datos con tool-calling.
 *
 * Cada nivel se elige por variable de entorno y, si no está definida, cae al
 * mismo modelo que se usaba antes para todo: configurar un nivel nunca es
 * obligatorio y el comportamiento por defecto no cambia. Ojo con el tier
 * gratuito de Gemini: los modelos de razonamiento tienen cuotas por minuto más
 * bajas, y la cuota se comparte entre todas las empresas de la plataforma.
 */
export type AgentModelTier = 'lite' | 'standard' | 'reasoning';

export const DEFAULT_AGENT_MODEL = 'gemini-3.6-flash';

const TIER_ENV: Record<AgentModelTier, string> = {
  lite: 'GEMINI_MODEL_LITE',
  standard: 'GEMINI_MODEL_STANDARD',
  reasoning: 'GEMINI_MODEL_REASONING',
};

export function resolveAgentModel(
  tier: AgentModelTier,
  env: Record<string, string | undefined> = process.env
): string {
  const configured = env[TIER_ENV[tier]]?.trim();
  return configured ? configured : DEFAULT_AGENT_MODEL;
}

/**
 * Respaldo del Asistente: cada modelo de Gemini tiene su propia cuota gratuita,
 * así que cuando el principal la agota se sigue con este (`GEMINI_MODEL_FALLBACK`).
 */
export const DEFAULT_ASSISTANT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

/** Modelos de Gemini que prueba el Asistente, en orden y sin repetir. */
export function resolveAssistantModels(
  tier: AgentModelTier,
  env: Record<string, string | undefined> = process.env
): string[] {
  const primary = resolveAgentModel(tier, env);
  const fallback = env.GEMINI_MODEL_FALLBACK?.trim() || DEFAULT_ASSISTANT_FALLBACK_MODEL;
  return fallback === primary ? [primary] : [primary, fallback];
}

/**
 * Modelo del catálogo de NVIDIA (build.nvidia.com) para el nivel `reasoning`
 * cuando no se define `NVIDIA_MODEL_REASONING`. Los IDs del catálogo cambian:
 * confirmar el vigente con `GET https://integrate.api.nvidia.com/v1/models`.
 */
export const DEFAULT_NVIDIA_REASONING_MODEL = 'deepseek-ai/deepseek-v4-pro';

export interface NvidiaTarget {
  apiKey: string;
  model: string;
  /** Endpoint `/chat/completions` de otro proveedor compatible con OpenAI; sin él, NVIDIA. */
  url?: string;
  /** Tope de salida; 4096 por defecto, insuficiente para devolver un sitio completo en JSON. */
  maxTokens?: number;
}

/** Salida suficiente para el diseño completo de una página sin cortarse a mitad del JSON. */
export const DESIGNER_MAX_OUTPUT_TOKENS = 16_000;

/**
 * Proveedor gratuito adicional, a elección del administrador, para repartir la
 * cuota entre varios (Mistral, Groq, OpenRouter…: todos hablan el formato de
 * OpenAI). Se configura con tres variables y no hay modelo por defecto a
 * propósito: los catálogos gratuitos cambian y un ID viejo solo fallaría.
 */
export function resolveExtraLlmTarget(
  env: Record<string, string | undefined> = process.env
): NvidiaTarget | null {
  const target = openAiTarget(env.EXTRA_LLM_API_KEY, env.EXTRA_LLM_BASE_URL, env.EXTRA_LLM_MODEL);
  return target ? { ...target, maxTokens: DESIGNER_MAX_OUTPUT_TOKENS } : null;
}

/**
 * Último respaldo del Asistente, de otra empresa que Google (cualquier API
 * compatible con OpenAI). Tiene variables propias y no reutiliza `EXTRA_LLM_*`
 * a propósito: el Asistente envía cifras de la empresa (consultas de datos) y
 * eso solo puede ir a un proveedor elegido para ello.
 */
export function resolveAssistantBackupTarget(
  env: Record<string, string | undefined> = process.env
): NvidiaTarget | null {
  return openAiTarget(env.ASSISTANT_BACKUP_API_KEY, env.ASSISTANT_BACKUP_BASE_URL, env.ASSISTANT_BACKUP_MODEL);
}

/** `null` si falta algún dato o la dirección no es `https://`. */
function openAiTarget(rawKey?: string, rawBaseUrl?: string, rawModel?: string): NvidiaTarget | null {
  const apiKey = rawKey?.trim();
  const baseUrl = rawBaseUrl?.trim().replace(/\/+$/, '');
  const model = rawModel?.trim();
  if (!apiKey || !baseUrl || !model || !baseUrl.startsWith('https://')) return null;
  return { apiKey, model, url: `${baseUrl}/chat/completions` };
}

/**
 * Si un nivel debe ir a NVIDIA en vez de Gemini. Hoy solo `reasoning` (CEO y
 * Asistente): es donde un modelo más grande se nota, y sus llamadas son texto
 * libre o tool-calling, que la API compatible con OpenAI de NVIDIA cubre. Las
 * respuestas JSON con esquema (`lite`/`standard`) siguen en Gemini.
 *
 * Sin `NVIDIA_API_KEY` devuelve `null` y todo sigue en Gemini, como siempre.
 */
export function resolveNvidiaTarget(
  tier: AgentModelTier,
  env: Record<string, string | undefined> = process.env
): NvidiaTarget | null {
  if (tier !== 'reasoning') return null;
  const apiKey = env.NVIDIA_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.NVIDIA_MODEL_REASONING?.trim();
  return { apiKey, model: model ? model : DEFAULT_NVIDIA_REASONING_MODEL };
}
