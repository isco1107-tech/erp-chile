/**
 * Mapa de datos personales (Ley 21.719) contra el modelo de datos real.
 *
 * Es la garantía de que el derecho de acceso, la supresión y la retención no
 * se desactualizan: si alguien agrega un modelo con correo, teléfono, RUT,
 * dirección o IP y no lo declara en `src/lib/privacy/data-map.ts`, esta prueba
 * falla. Igual que el respaldo (`company-backup.test.ts`), se deriva del DMMF.
 */

import { Prisma } from '@prisma/client';
import {
  COVERED_BY_PARENT,
  NOT_PERSONAL_DATA,
  PERSONAL_DATA_SOURCES,
  PERSONAL_FIELD_PATTERN,
  PLATFORM_OWNED_PERSONAL_DATA,
  UNLOCATABLE_PERSONAL_DATA,
  declaredModels,
} from '@/lib/privacy/data-map';
import { PROCESSING_ACTIVITIES } from '@/lib/privacy/processing-activities';

const models = new Map(Prisma.dmmf.datamodel.models.map((model) => [model.name, model]));
const scalarFields = (name: string) =>
  new Set(
    (models.get(name)?.fields ?? [])
      .filter((field) => field.kind === 'scalar' || field.kind === 'enum')
      .map((field) => field.name)
  );

describe('mapa de datos personales vs. modelo de datos', () => {
  it('todo modelo con campos de personas está declarado (fuente, cubierto, descartado con motivo o de la plataforma)', () => {
    const declared = declaredModels();
    const undeclared = [...models.values()]
      .filter((model) => model.fields.some((field) => (field.kind === 'scalar') && PERSONAL_FIELD_PATTERN.test(field.name)))
      .map((model) => model.name)
      .filter((name) => !declared.has(name));
    // Si falla: agrega el modelo a PERSONAL_DATA_SOURCES (si guarda datos de clientes o personas) o
    // a NOT_PERSONAL_DATA con el motivo. Nunca lo dejes fuera: la persona tiene derecho a que se encuentre.
    expect(undeclared).toEqual([]);
  });

  it('todo modelo declarado existe (sin entradas viejas)', () => {
    const missing = [...declaredModels()].filter((name) => !models.has(name));
    expect(missing).toEqual([]);
  });

  it('cada fuente apunta a campos que existen', () => {
    const problems: string[] = [];
    for (const source of PERSONAL_DATA_SOURCES) {
      const fields = scalarFields(source.model);
      const referenced = [
        ...source.emailFields,
        ...source.rutFields.map((spec) => spec.field),
        ...source.select,
        ...(source.sensitiveFields ?? []),
        ...(source.orderBy ? [source.orderBy] : []),
      ];
      for (const field of referenced) if (!fields.has(field)) problems.push(`${source.model}.${field}`);
    }
    expect(problems).toEqual([]);
  });

  it('cada fuente se puede ubicar por correo o por RUT y entrega su id', () => {
    for (const source of PERSONAL_DATA_SOURCES) {
      expect(source.emailFields.length + source.rutFields.length).toBeGreaterThan(0);
      expect(source.select).toContain('id');
    }
  });

  it('todo campo con que se ubica a la persona se entrega o se compara con un campo que se entrega', () => {
    for (const source of PERSONAL_DATA_SOURCES) {
      for (const field of source.emailFields) expect(source.select).toContain(field);
      for (const spec of source.rutFields) expect(source.select).toContain(spec.selectField ?? spec.field);
    }
  });

  it('las fuentes con datos de la empresa filtran por companyId; el resto debe declarar cómo se acota', () => {
    for (const source of PERSONAL_DATA_SOURCES) {
      const hasCompany = scalarFields(source.model).has('companyId');
      if (source.scope === 'supplier-membership') expect(hasCompany).toBe(false);
      else expect({ model: source.model, hasCompany }).toEqual({ model: source.model, hasCompany: true });
    }
  });

  it('los campos sensibles que se ocultan son campos que la fuente entrega', () => {
    for (const source of PERSONAL_DATA_SOURCES) {
      for (const field of source.sensitiveFields ?? []) expect(source.select).toContain(field);
    }
  });

  it('conservación legal exige un motivo (para decírselo a la persona)', () => {
    for (const source of PERSONAL_DATA_SOURCES.filter((s) => s.treatment === 'LEGAL_RETENTION' || s.treatment === 'SECURITY_LOG')) {
      expect({ key: source.key, reason: Boolean(source.retentionReason?.trim()) }).toEqual({ key: source.key, reason: true });
    }
  });

  it('cada fuente está ligada a una actividad real del registro de actividades', () => {
    const ids = new Set(PROCESSING_ACTIVITIES.map((activity) => activity.id));
    const missing = PERSONAL_DATA_SOURCES.filter((source) => !ids.has(source.activityId)).map((source) => `${source.key} → ${source.activityId}`);
    expect(missing).toEqual([]);
  });

  it('las claves de sección no se repiten (la copia del titular las usa como nombre)', () => {
    const keys = PERSONAL_DATA_SOURCES.map((source) => source.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('los modelos cubiertos por otra fuente apuntan a una fuente que existe', () => {
    const keys = new Set(PERSONAL_DATA_SOURCES.map((source) => source.key));
    for (const [model, { parent }] of Object.entries(COVERED_BY_PARENT)) expect({ model, ok: keys.has(parent) }).toEqual({ model, ok: true });
  });

  it('un modelo no se declara dos veces con tratamientos distintos', () => {
    const lists = [
      PERSONAL_DATA_SOURCES.map((s) => s.model),
      Object.keys(COVERED_BY_PARENT),
      Object.keys(NOT_PERSONAL_DATA),
      Object.keys(UNLOCATABLE_PERSONAL_DATA),
      Object.keys(PLATFORM_OWNED_PERSONAL_DATA),
    ].flat();
    // Una misma tabla puede alimentar dos fuentes solo si son la misma (no hay ninguna hoy).
    expect(new Set(lists).size).toBe(lists.length);
  });

  it('todo motivo de descarte tiene texto', () => {
    for (const reasons of [NOT_PERSONAL_DATA, UNLOCATABLE_PERSONAL_DATA, PLATFORM_OWNED_PERSONAL_DATA]) {
      for (const [model, reason] of Object.entries(reasons)) expect({ model, reason: reason.trim().length > 10 }).toEqual({ model, reason: true });
    }
  });
});
