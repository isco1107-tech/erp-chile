import {
  DEFAULT_AGENT_MODEL,
  DEFAULT_ASSISTANT_FALLBACK_MODEL,
  DEFAULT_NVIDIA_REASONING_MODEL,
  resolveAgentModel,
  resolveAssistantBackupTarget,
  resolveAssistantModels,
  resolveNvidiaTarget,
} from '@/modules/agents/services/model-tiers';

describe('resolveAgentModel', () => {
  it('sin configuración, todos los niveles usan el modelo de siempre', () => {
    expect(resolveAgentModel('lite', {})).toBe(DEFAULT_AGENT_MODEL);
    expect(resolveAgentModel('standard', {})).toBe(DEFAULT_AGENT_MODEL);
    expect(resolveAgentModel('reasoning', {})).toBe(DEFAULT_AGENT_MODEL);
  });

  it('cada nivel lee solo su propia variable', () => {
    const env = { GEMINI_MODEL_REASONING: 'modelo-razonamiento', GEMINI_MODEL_LITE: 'modelo-liviano' };
    expect(resolveAgentModel('reasoning', env)).toBe('modelo-razonamiento');
    expect(resolveAgentModel('lite', env)).toBe('modelo-liviano');
    expect(resolveAgentModel('standard', env)).toBe(DEFAULT_AGENT_MODEL);
  });

  it('una variable vacía o con espacios no deja la llamada sin modelo', () => {
    expect(resolveAgentModel('standard', { GEMINI_MODEL_STANDARD: '   ' })).toBe(DEFAULT_AGENT_MODEL);
  });
});

describe('resolveNvidiaTarget', () => {
  it('sin NVIDIA_API_KEY nada cambia: todo sigue en Gemini', () => {
    expect(resolveNvidiaTarget('reasoning', {})).toBeNull();
    expect(resolveNvidiaTarget('reasoning', { NVIDIA_API_KEY: '   ' })).toBeNull();
  });

  it('con la key, solo el nivel reasoning va a NVIDIA', () => {
    const env = { NVIDIA_API_KEY: 'nvapi-test' };
    expect(resolveNvidiaTarget('reasoning', env)).toEqual({ apiKey: 'nvapi-test', model: DEFAULT_NVIDIA_REASONING_MODEL });
    expect(resolveNvidiaTarget('standard', env)).toBeNull();
    expect(resolveNvidiaTarget('lite', env)).toBeNull();
  });

  it('respeta el modelo configurado', () => {
    const env = { NVIDIA_API_KEY: 'nvapi-test', NVIDIA_MODEL_REASONING: ' moonshotai/kimi-k2.6 ' };
    expect(resolveNvidiaTarget('reasoning', env)?.model).toBe('moonshotai/kimi-k2.6');
  });
});

describe('resolveExtraLlmTarget', () => {
  const { resolveExtraLlmTarget } = jest.requireActual('@/modules/agents/services/model-tiers') as typeof import('@/modules/agents/services/model-tiers');
  const base = { EXTRA_LLM_API_KEY: 'k', EXTRA_LLM_BASE_URL: 'https://api.example.com/v1/', EXTRA_LLM_MODEL: 'm' };
  it('arma el endpoint de chat y un tope de salida suficiente para un sitio completo', () => {
    expect(resolveExtraLlmTarget(base)).toEqual({ apiKey: 'k', model: 'm', url: 'https://api.example.com/v1/chat/completions', maxTokens: 16_000 });
  });
  it('queda inactivo si falta una variable o la URL no es https', () => {
    expect(resolveExtraLlmTarget({ ...base, EXTRA_LLM_MODEL: '' })).toBeNull();
    expect(resolveExtraLlmTarget({ ...base, EXTRA_LLM_BASE_URL: 'http://api.example.com/v1' })).toBeNull();
  });
});

describe('Respaldo del Asistente', () => {
  it('prueba el modelo del nivel y después el de respaldo', () => {
    expect(resolveAssistantModels('reasoning', { GEMINI_MODEL_REASONING: 'principal' })).toEqual(['principal', DEFAULT_ASSISTANT_FALLBACK_MODEL]);
    expect(resolveAssistantModels('reasoning', { GEMINI_MODEL_FALLBACK: 'otro' })).toEqual([DEFAULT_AGENT_MODEL, 'otro']);
  });

  it('no repite el modelo si el principal ya es el de respaldo', () => {
    expect(resolveAssistantModels('reasoning', { GEMINI_MODEL_REASONING: DEFAULT_ASSISTANT_FALLBACK_MODEL })).toEqual([DEFAULT_ASSISTANT_FALLBACK_MODEL]);
  });

  it('el proveedor externo exige las tres variables y https', () => {
    const env = { ASSISTANT_BACKUP_API_KEY: 'k', ASSISTANT_BACKUP_BASE_URL: 'https://ia.example/v1/', ASSISTANT_BACKUP_MODEL: 'm' };
    expect(resolveAssistantBackupTarget(env)).toEqual({ apiKey: 'k', model: 'm', url: 'https://ia.example/v1/chat/completions' });
    expect(resolveAssistantBackupTarget({ ...env, ASSISTANT_BACKUP_BASE_URL: 'http://ia.example/v1' })).toBeNull();
    expect(resolveAssistantBackupTarget({ ...env, ASSISTANT_BACKUP_MODEL: '' })).toBeNull();
  });

  it('no reutiliza el proveedor del diseñador de sitios', () => {
    expect(resolveAssistantBackupTarget({ EXTRA_LLM_API_KEY: 'k', EXTRA_LLM_BASE_URL: 'https://ia.example/v1', EXTRA_LLM_MODEL: 'm' })).toBeNull();
  });
});
