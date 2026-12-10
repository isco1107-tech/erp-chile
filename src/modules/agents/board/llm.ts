import 'server-only';

import { GoogleGenAI } from '@google/genai';
import { generateAgentText } from '../services/gemini-agent';
import { resolveAgentModel } from '../services/model-tiers';

/**
 * Modelo del Directorio IA. Con `GEMINI_BOARD_API_KEY` (clave de PAGO de Google
 * AI Studio) el directorio usa esa clave y su propio modelo
 * (`GEMINI_MODEL_BOARD`, o el del nivel de razonamiento): en el plan de pago
 * Google no usa el contenido para mejorar sus productos y el directorio no
 * gasta la cuota gratuita que comparten los demás agentes. Sin esa clave sigue
 * con el cliente compartido de los agentes (NVIDIA si está configurado, si no
 * el Gemini gratuito), y la pantalla lo avisa.
 */

export interface BoardGenerateOptions {
  json?: boolean;
  maxOutputTokens?: number;
}

export type BoardGenerate = (system: string, user: string, options?: BoardGenerateOptions) => Promise<string>;

export function boardUsesPaidKey(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.GEMINI_BOARD_API_KEY?.trim());
}

export function boardModel(env: Record<string, string | undefined> = process.env): string {
  return env.GEMINI_MODEL_BOARD?.trim() || resolveAgentModel('reasoning', env);
}

/** Etiqueta para la sesión: qué proveedor la hizo (sin secretos). */
export function boardProviderLabel(env: Record<string, string | undefined> = process.env): string {
  return boardUsesPaidKey(env) ? `gemini-pago:${boardModel(env)}` : 'compartido';
}

let paidClient: GoogleGenAI | null = null;

function retryable(error: unknown): boolean {
  const status = (error as { status?: number; code?: number })?.status ?? (error as { code?: number })?.code;
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function generateWithPaidKey(system: string, user: string, options: BoardGenerateOptions): Promise<string> {
  paidClient ??= new GoogleGenAI({ apiKey: process.env.GEMINI_BOARD_API_KEY!.trim() });
  const request = {
    model: boardModel(),
    contents: [{ role: 'user', parts: [{ text: user }] }],
    config: {
      systemInstruction: system,
      ...(options.json ? { responseMimeType: 'application/json' } : {}),
      maxOutputTokens: options.maxOutputTokens ?? 2048,
    },
  };
  // Un reintento corto ante cuota o caída: el turno completo cabe en el límite de la función.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await paidClient.models.generateContent(request);
      const text = response.text?.trim();
      if (!text) throw new Error('El modelo no devolvió una respuesta');
      return text;
    } catch (error) {
      if (attempt >= 1 || !retryable(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

export const generateBoardText: BoardGenerate = async (system, user, options = {}) => {
  if (boardUsesPaidKey()) return generateWithPaidKey(system, user, options);
  return generateAgentText(system, user, 'standard', { json: options.json, maxOutputTokens: options.maxOutputTokens ?? 2048 });
};
