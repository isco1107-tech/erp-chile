/** Proveedores que una persona puede conectar al panel del Asistente. Sin I/O: lo usan navegador y servidor. */

export const AI_PROVIDERS = ['claude', 'openai'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface AiProviderInfo {
  label: string;
  company: string;
  keyUrl: string;
  keyPlaceholder: string;
  defaultModel: string;
  /**
   * Logo oficial de la marca. No viene en el repositorio: se descarga del kit de marca de cada
   * empresa y se deja en `public/brands/`. Mientras no exista, se muestra solo el nombre.
   */
  logoSrc: string;
}

export const AI_PROVIDER_INFO: Record<AiProvider, AiProviderInfo> = {
  claude: {
    label: 'Claude',
    company: 'Anthropic',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyPlaceholder: 'sk-ant-…',
    defaultModel: 'claude-sonnet-5-5',
    logoSrc: '/brands/claude.svg',
  },
  openai: {
    label: 'GPT',
    company: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-…',
    defaultModel: 'gpt-6.2-sol',
    logoSrc: '/brands/openai.svg',
  },
};

/** De todo lo que lista el proveedor, lo que sirve para conversar con herramientas. */
export function chatModels(provider: AiProvider, ids: readonly string[]): string[] {
  const usable =
    provider === 'claude'
      ? ids.filter((id) => id.startsWith('claude-'))
      : ids.filter((id) => /^gpt-([5-9]|\d{2})/.test(id) && !/audio|realtime|image|transcribe|tts|search|codex|embedding|moderation|live|chat-latest/.test(id));
  return [...new Set(usable)].sort().reverse();
}

export function pickDefaultModel(provider: AiProvider, models: readonly string[]): string | null {
  const preferred = AI_PROVIDER_INFO[provider].defaultModel;
  return models.includes(preferred) ? preferred : (models[0] ?? null);
}
