import { rankGeminiTextModels, rankNvidiaChatModels } from '@/modules/agents/services/model-catalog';

describe('rankNvidiaChatModels', () => {
  const catalog = [
    'bigcode/starcoder2-15b',
    'fastino/gliner2-pii',
    'google/gemma-3-4b-it',
    'google/gemma-3-12b-it',
    'minimaxai/minimax-m3.1-flash',
    'mistralai/mistral-large-4-1t-a52b',
    'moonshotai/kimi-k3.1-pro',
    'nvidia/embed-qa-4',
    'nvidia/llama-3.1-nemotron-safety-guard-8b-v3',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    'nvidia/nemotron-3-ultra-550b-a55b',
    'nvidia/nemotron-3.5-super-vl-120b-a12b',
    'z-ai/glm-5.3-flash',
  ];

  it('deja fuera embeddings, seguridad, visión y modelos diminutos', () => {
    const ranked = rankNvidiaChatModels(catalog);
    expect(ranked).not.toContain('nvidia/embed-qa-4');
    expect(ranked).not.toContain('nvidia/llama-3.1-nemotron-safety-guard-8b-v3');
    expect(ranked).not.toContain('nvidia/nemotron-3.5-super-vl-120b-a12b');
    expect(ranked).not.toContain('bigcode/starcoder2-15b');
    expect(ranked).not.toContain('google/gemma-3-4b-it');
  });

  it('ordena del más grande al más chico, sin contar los parámetros activos', () => {
    expect(rankNvidiaChatModels(catalog).slice(0, 3)).toEqual([
      'mistralai/mistral-large-4-1t-a52b',
      'nvidia/nemotron-3-ultra-550b-a55b',
      'moonshotai/kimi-k3.1-pro',
    ]);
  });

  it('respeta la lista de excluidos (retirados o ya probados)', () => {
    const ranked = rankNvidiaChatModels(catalog, new Set(['mistralai/mistral-large-4-1t-a52b']));
    expect(ranked[0]).toBe('nvidia/nemotron-3-ultra-550b-a55b');
  });

  it('con un catálogo vacío no inventa nada', () => {
    expect(rankNvidiaChatModels([])).toEqual([]);
  });
});

describe('rankGeminiTextModels', () => {
  const entry = (name: string, supportedActions: string[] = ['generateContent']) => ({ name: `models/${name}`, supportedActions });

  it('elige el flash más nuevo y estable primero; nunca un pro', () => {
    const ranked = rankGeminiTextModels([
      entry('gemini-2.5-flash'),
      entry('gemini-3.6-flash'),
      entry('gemini-3.10-flash'),
      entry('gemini-4-flash-preview'),
      entry('gemini-3.6-pro'),
      entry('gemini-3.6-flash-lite'),
      entry('gemini-3.6-flash-image'),
      entry('gemini-3.6-flash-tts'),
      entry('text-embedding-9', ['embedContent']),
    ]);
    expect(ranked).toEqual(['gemini-3.10-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-4-flash-preview']);
  });

  it('excluye el modelo caído', () => {
    const ranked = rankGeminiTextModels([entry('gemini-3.6-flash'), entry('gemini-2.5-flash')], new Set(['gemini-3.6-flash']));
    expect(ranked).toEqual(['gemini-2.5-flash']);
  });

  it('ignora modelos que no generan contenido', () => {
    expect(rankGeminiTextModels([entry('gemini-3.6-flash', ['embedContent'])])).toEqual([]);
  });
});
