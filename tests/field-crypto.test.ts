jest.mock('@/lib/observability', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { isProtected, protectField, protectOptional, revealField, revealOptional, revealProtectedFields } from '@/lib/security/field-crypto';

beforeAll(() => {
  process.env.TOTP_ENCRYPTION_KEY = process.env.TOTP_ENCRYPTION_KEY ?? 'clave-de-prueba-para-cifrado-de-campos-0123456789';
});

describe('cifrado de campos sensibles', () => {
  it('cifra, descifra y no deja el dato en claro', () => {
    const stored = protectField('Alergia a la penicilina');
    expect(isProtected(stored)).toBe(true);
    expect(stored).not.toContain('penicilina');
    expect(revealField(stored)).toBe('Alergia a la penicilina');
  });

  it('cifra distinto cada vez (IV aleatorio) y es idempotente sobre lo ya cifrado', () => {
    expect(protectField('x')).not.toBe(protectField('x'));
    const once = protectField('Asma');
    expect(protectField(once)).toBe(once);
  });

  it('un dato antiguo en claro se lee tal cual (lectura tolerante)', () => {
    expect(revealField('Alergia antigua sin cifrar')).toBe('Alergia antigua sin cifrar');
  });

  it('un valor alterado no se descifra', () => {
    const stored = protectField('Asma');
    const tampered = `${stored.slice(0, -2)}AA`;
    expect(() => revealField(tampered)).toThrow();
  });

  it('null, undefined y vacío pasan sin cifrar', () => {
    expect(protectOptional(null)).toBeNull();
    expect(protectOptional(undefined)).toBeUndefined();
    expect(protectOptional('')).toBe('');
    expect(revealOptional(null)).toBeNull();
  });

  it('revela solo los campos protegidos del modelo y no modifica la fila original', () => {
    const row = { id: 'c1', fullName: 'Ana', condicionesMedicas: protectField('Alergia') };
    const revealed = revealProtectedFields('Candidate', row);
    expect(revealed.condicionesMedicas).toBe('Alergia');
    expect(row.condicionesMedicas).not.toBe('Alergia');
    expect(revealProtectedFields('Contact', row)).toBe(row);
  });
});
