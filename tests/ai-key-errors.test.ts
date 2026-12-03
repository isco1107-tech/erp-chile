import { AI_KEY_REJECTED_MESSAGE, isAiKeyRejected } from '@/modules/agents/services/ai-key-errors';

describe('isAiKeyRejected', () => {
  it('detecta 401 y 403 del proveedor', () => {
    expect(isAiKeyRejected({ status: 401 })).toBe(true);
    expect(isAiKeyRejected({ status: 403 })).toBe(true);
    expect(isAiKeyRejected({ code: 401 })).toBe(true);
  });

  it('no confunde cuota, caída u otros errores con una llave inválida', () => {
    expect(isAiKeyRejected({ status: 429 })).toBe(false);
    expect(isAiKeyRejected({ status: 503 })).toBe(false);
    expect(isAiKeyRejected(new Error('x'))).toBe(false);
    expect(isAiKeyRejected(null)).toBe(false);
    expect(isAiKeyRejected(undefined)).toBe(false);
  });

  it('el mensaje al usuario es accionable y en español', () => {
    expect(AI_KEY_REJECTED_MESSAGE).toMatch(/administrador/);
  });
});
