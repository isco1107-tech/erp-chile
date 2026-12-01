/**
 * Descubrimiento de modelos vigentes.
 *
 * Los proveedores gratuitos retiran modelos sin aviso (NVIDIA ya dio de baja
 * el que estaba por defecto). Un ID escrito en el código o en una variable de
 * entorno tarde o temprano deja de existir, así que cuando uno cae se consulta
 * el catálogo del proveedor y se elige el mejor vigente. Las funciones de este
 * archivo son puras (reciben el catálogo y devuelven candidatos ordenados) para
 * poder probarlas sin red; quien llama decide qué hacer con ellos.
 */

/** Modelos que no sirven para chat con herramientas: embeddings, seguridad, visión, voz, código base… */
const NVIDIA_NOT_CHAT = /embed|guard|safety|clip|riva|detector|gliner|pii|rerank|retriev|cosmos|starcoder|topic-control|calibration|translate|\bvl\b|-vl-|vlm|omni|image|video|audio|tts|asr/i;

/** Tamaño en miles de millones de parámetros que anuncia el nombre (`550b`, `1t`); ignora los activos (`a52b`). */
function nameSizeInBillions(id: string): number {
  let best = 0;
  for (const match of id.matchAll(/(?<![a-z0-9.])(\d+(?:\.\d+)?)(t|b)(?![a-z0-9])/gi)) {
    const value = Number(match[1]) * (match[2]!.toLowerCase() === 't' ? 1000 : 1);
    if (value > best) best = value;
  }
  return best;
}

/**
 * Modelos de chat del catálogo de NVIDIA, del más capaz al menos capaz
 * (por tamaño anunciado en el nombre; sin tamaño, `pro`/`large`/`ultra` valen
 * como un modelo mediano). `exclude` deja fuera los que ya se probaron o
 * están retirados.
 */
export function rankNvidiaChatModels(ids: readonly string[], exclude: ReadonlySet<string> = new Set()): string[] {
  return [...new Set(ids)]
    .filter((id) => id && !exclude.has(id) && !NVIDIA_NOT_CHAT.test(id))
    .map((id) => ({ id, score: nameSizeInBillions(id) || (/[-/_](pro|large|ultra|max)(?![a-z])/i.test(id) ? 100 : 0) }))
    .filter((entry) => entry.score >= 30)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((entry) => entry.id);
}

export interface GeminiCatalogEntry {
  name?: string | null;
  supportedActions?: string[] | null;
}

const GEMINI_NOT_TEXT = /lite|image|tts|live|audio|embed|robotics|computer-use|learnlm|gemma|aqa|imagen|veo/i;

/** `gemini-3.6-flash` → [3, 6]; para ordenar versiones sin tratarlas como decimales. */
function versionParts(id: string): number[] {
  const match = /gemini-(\d+(?:\.\d+)*)/i.exec(id);
  return match ? match[1]!.split('.').map(Number) : [0];
}

function compareVersionsDesc(a: string, b: string): number {
  const left = versionParts(a);
  const right = versionParts(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (right[i] ?? 0) - (left[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return a.localeCompare(b);
}

/**
 * Modelos `flash` de Gemini que generan texto, el más nuevo primero y los
 * estables antes que los `preview`/`exp`. Solo `flash`: es el nivel de la
 * cuota gratuita; nunca se elige un `pro` por su cuenta (podría facturarse).
 */
export function rankGeminiTextModels(entries: readonly GeminiCatalogEntry[], exclude: ReadonlySet<string> = new Set()): string[] {
  const ids = entries
    .filter((entry) => !entry.supportedActions || entry.supportedActions.includes('generateContent'))
    .map((entry) => (entry.name ?? '').replace(/^models\//, ''))
    .filter((id) => /^gemini-[\d.]+-flash/i.test(id) && !GEMINI_NOT_TEXT.test(id) && !exclude.has(id));
  const unstable = (id: string) => /preview|exp|thinking/i.test(id);
  return [...new Set(ids)].sort((a, b) => Number(unstable(a)) - Number(unstable(b)) || compareVersionsDesc(a, b));
}

const NVIDIA_MODELS_URL = 'https://integrate.api.nvidia.com/v1/models';
const CATALOG_TTL_MS = 60 * 60 * 1000;

let nvidiaCache: { at: number; ids: string[] } | null = null;
let nvidiaInFlight: Promise<string[]> | null = null;

/** IDs del catálogo de NVIDIA, en caché una hora por instancia. Sin red o sin acceso devuelve `[]`: nunca lanza. */
export async function fetchNvidiaCatalog(apiKey: string): Promise<string[]> {
  if (nvidiaCache && Date.now() - nvidiaCache.at < CATALOG_TTL_MS) return nvidiaCache.ids;
  nvidiaInFlight ??= (async () => {
    try {
      const response = await fetch(NVIDIA_MODELS_URL, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) return nvidiaCache?.ids ?? [];
      const body = (await response.json()) as { data?: Array<{ id?: unknown }> };
      const ids = (body.data ?? []).map((model) => model.id).filter((id): id is string => typeof id === 'string');
      if (ids.length > 0) nvidiaCache = { at: Date.now(), ids };
      return ids;
    } catch {
      return nvidiaCache?.ids ?? [];
    } finally {
      nvidiaInFlight = null;
    }
  })();
  return nvidiaInFlight;
}

/** Solo para pruebas. */
export function resetCatalogCache(): void {
  nvidiaCache = null;
  nvidiaInFlight = null;
}
