import { closingProblem, noticeGaps, subjectsMustBeNotified, type IncidentFacts } from '@/lib/privacy/incidents';

const base: IncidentFacts = {
  affectsSensitiveData: false, affectsMinors: false, affectsEconomicData: false, agencyNotifiedAt: null, subjectsNotifiedAt: null,
  noNotificationReason: null, dataCategoriesAffected: null, effectsDescription: null, preventiveMeasures: null,
};

describe('incidentes de seguridad (art. 14 sexies)', () => {
  it('sensibles, menores o económicos obligan a avisar a los afectados', () => {
    expect(subjectsMustBeNotified(base)).toBe(false);
    expect(subjectsMustBeNotified({ ...base, affectsMinors: true })).toBe(true);
    expect(subjectsMustBeNotified({ ...base, affectsEconomicData: true })).toBe(true);
    expect(subjectsMustBeNotified({ ...base, affectsSensitiveData: true })).toBe(true);
  });

  it('un incidente no se cierra en silencio', () => {
    expect(closingProblem(base)).toMatch(/aviso a la Agencia/);
    expect(closingProblem({ ...base, noNotificationReason: 'Los datos estaban cifrados; sin riesgo para los titulares.' })).toBeNull();
    expect(closingProblem({ ...base, agencyNotifiedAt: new Date() })).toBeNull();
  });

  it('con datos sensibles también hay que avisar a los afectados o explicar por qué no', () => {
    const sensitive = { ...base, affectsSensitiveData: true, agencyNotifiedAt: new Date() };
    expect(closingProblem(sensitive)).toMatch(/afectados/);
    expect(closingProblem({ ...sensitive, subjectsNotifiedAt: new Date() })).toBeNull();
  });

  it('señala qué falta para un aviso completo', () => {
    expect(noticeGaps(base)).toHaveLength(3);
    expect(noticeGaps({ dataCategoriesAffected: 'correos', effectsDescription: 'phishing', preventiveMeasures: 'rotar claves' })).toEqual([]);
  });
});

import { INTERNATIONAL_SUBPROCESSORS, SUBPROCESSORS } from '@/lib/privacy/subprocessors';

describe('subencargados y transferencias internacionales (arts. 27 a 29)', () => {
  it('todo subencargado declara cómo se cubre su transferencia', () => {
    for (const s of SUBPROCESSORS) expect(s.transferSafeguard).toBeDefined();
  });

  it('una transferencia internacional nunca figura como «no aplica»', () => {
    for (const s of INTERNATIONAL_SUBPROCESSORS) expect(s.transferSafeguard).not.toBe('NOT_APPLICABLE');
  });

  it('un proveedor de IA declara si usa los datos para entrenar', () => {
    for (const id of ['google-gemini', 'nvidia']) expect(SUBPROCESSORS.find((s) => s.id === id)?.usesDataForTraining).toBeDefined();
  });
});
