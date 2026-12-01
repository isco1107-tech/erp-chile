import { describe, expect, it } from '@jest/globals';
import {
  defaultDocumentKind,
  dialCodeFor,
  documentKindsFor,
  isValidCnpj,
  isValidCpf,
  isValidCuit,
  isValidSpanishPersonId,
  validateIdentity,
} from '@/lib/identity/documents';
import { resolveIdentity } from '@/lib/identity/resolve';

describe('algoritmos con dígito verificador', () => {
  it('CPF', () => {
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('52998224726')).toBe(false);
    expect(isValidCpf('11111111111')).toBe(false);
  });
  it('CNPJ', () => {
    expect(isValidCnpj('11222333000181')).toBe(true);
    expect(isValidCnpj('11222333000182')).toBe(false);
  });
  it('CUIT/CUIL', () => {
    expect(isValidCuit('20123456786')).toBe(true);
    expect(isValidCuit('20123456787')).toBe(false);
  });
  it('DNI y NIE de España', () => {
    expect(isValidSpanishPersonId('12345678Z')).toBe(true);
    expect(isValidSpanishPersonId('12345678A')).toBe(false);
    expect(isValidSpanishPersonId('X1234567L')).toBe(true);
    expect(isValidSpanishPersonId('X1234567A')).toBe(false);
  });
});

describe('catálogo por país', () => {
  it('Chile ofrece RUT primero y pasaporte; la empresa solo RUT e identificador libre', () => {
    expect(documentKindsFor('CL', 'PERSON').map((k) => k.type)).toEqual(['RUT', 'PASSPORT', 'OTHER']);
    expect(documentKindsFor('CL', 'COMPANY').map((k) => k.type)).toEqual(['RUT', 'OTHER']);
  });
  it('un país fuera del catálogo solo trae los documentos comunes', () => {
    expect(documentKindsFor('JP', 'PERSON').map((k) => k.type)).toEqual(['PASSPORT', 'OTHER']);
  });
  it('sin país se asume Chile', () => {
    expect(defaultDocumentKind(null, 'PERSON').type).toBe('RUT');
  });
  it('el código telefónico solo existe donde se confirmó', () => {
    expect(dialCodeFor('CL')).toBe('+56');
    expect(dialCodeFor('JP')).toBeNull();
  });
});

describe('validateIdentity', () => {
  it('RUT chileno válido sale con su formato canónico', () => {
    const r = validateIdentity('CL', 'PERSON', 'RUT', '12345678-5');
    expect(r).toEqual({ ok: true, type: 'RUT', clean: '123456785', formatted: '12.345.678-5' });
  });
  it('RUT con dígito verificador malo se rechaza', () => {
    const r = validateIdentity('CL', 'PERSON', 'RUT', '12.345.678-9');
    expect(r.ok).toBe(false);
  });
  it('un tipo que no es del país se rechaza', () => {
    expect(validateIdentity('CL', 'PERSON', 'CPF', '52998224725').ok).toBe(false);
  });
  it('CPF brasileño con formato', () => {
    const r = validateIdentity('BR', 'PERSON', 'CPF', '529.982.247-25');
    expect(r).toMatchObject({ ok: true, formatted: '529.982.247-25' });
  });
  it('DNI argentino valida solo el largo', () => {
    expect(validateIdentity('AR', 'PERSON', 'DNI', '12.345.678').ok).toBe(true);
    expect(validateIdentity('AR', 'PERSON', 'DNI', '123').ok).toBe(false);
  });
  it('el RUC peruano es de empresa, no de persona', () => {
    expect(validateIdentity('PE', 'COMPANY', 'RUC', '20123456789').ok).toBe(true);
    expect(validateIdentity('PE', 'PERSON', 'RUC', '20123456789').ok).toBe(false);
  });
  it('vacío pide el número', () => {
    expect(validateIdentity('CL', 'PERSON', 'RUT', '  ')).toEqual({ ok: false, error: 'Ingresa el número de RUT' });
  });
});

describe('resolveIdentity', () => {
  it('sin número deja la ficha vacía pero conserva el país', () => {
    expect(resolveIdentity('PERSON', { residenceCountry: 'AR' })).toEqual({
      ok: true,
      value: { residenceCountry: 'AR', documentType: null, documentNumber: null },
    });
  });
  it('sin país ni tipo asume Chile y RUT', () => {
    expect(resolveIdentity('PERSON', { documentNumber: '12.345.678-5' })).toEqual({
      ok: true,
      value: { residenceCountry: 'CL', documentType: 'RUT', documentNumber: '123456785' },
    });
  });
  it('rechaza un país inventado y un documento inválido', () => {
    expect(resolveIdentity('PERSON', { residenceCountry: 'XX' }).ok).toBe(false);
    expect(resolveIdentity('PERSON', { residenceCountry: 'BR', documentType: 'CPF', documentNumber: '111.111.111-11' }).ok).toBe(false);
  });
});
