import { buildCompanyPolicy } from '@/lib/privacy/company-policy';
import { PROCESSING_ACTIVITIES } from '@/lib/privacy/processing-activities';
import { SUBPROCESSORS } from '@/lib/privacy/subprocessors';

const company = { businessName: 'Chakra SpA', rut: '76.123.456-7', address: 'Av. Siempre Viva 123', email: 'contacto@chakra.cl' };
const base = { company, activities: PROCESSING_ACTIVITIES.filter((a) => a.module === 'always'), subprocessors: SUBPROCESSORS, rightsUrl: 'https://app.test/derechos/abc' };
const sectionText = (policy: ReturnType<typeof buildCompanyPolicy>, id: string) => {
  const s = policy.sections.find((x) => x.id === id)!;
  return [...s.paragraphs, ...(s.items ?? [])].join('\n');
};

describe('política de privacidad por empresa (art. 14 ter)', () => {
  it('trae los apartados obligatorios y los plazos reales del sistema', () => {
    const policy = buildCompanyPolicy({ ...base, profile: null });
    expect(policy.sections.map((s) => s.id)).toEqual(['responsable', 'delegado', 'datos', 'origen', 'destinatarios', 'transferencias', 'conservacion', 'derechos', 'automatizacion', 'ia']);
    const rights = sectionText(policy, 'derechos');
    expect(rights).toContain('30 días corridos');
    expect(rights).toContain('30 días hábiles');
    expect(rights).toContain('https://app.test/derechos/abc');
  });

  it('nunca inventa: lo no definido se declara y se lista como pendiente', () => {
    const policy = buildCompanyPolicy({ ...base, company: { ...company, rut: null, address: null, email: null }, profile: null });
    expect(sectionText(policy, 'responsable')).toContain('No definido por la empresa.');
    expect(sectionText(policy, 'conservacion')).toContain('No definido por la empresa.');
    expect(policy.gaps).toEqual(expect.arrayContaining(['correo para ejercer derechos', 'RUT de la empresa (Perfil de Empresa)', 'domicilio de la empresa']));
  });

  it('declara el perfilamiento y la IA solo si la empresa dice que los usa', () => {
    const none = buildCompanyPolicy({ ...base, profile: null });
    expect(sectionText(none, 'automatizacion')).toContain('No tomamos decisiones');
    expect(sectionText(none, 'ia')).toContain('No usamos inteligencia artificial');
    const profile = { rightsEmail: 'derechos@chakra.cl', rightsAddress: null, representativeName: null, dpoName: 'Ana Pérez', dpoEmail: 'dpo@chakra.cl', usesAi: true, aiProviders: 'Google Gemini', usesProfiling: true, profilingLogic: 'Puntaje de recompra según historial de compras.', retentionNotes: 'Según contrato.', version: 2 };
    const full = buildCompanyPolicy({ ...base, profile });
    expect(sectionText(full, 'automatizacion')).toContain('Puntaje de recompra');
    expect(sectionText(full, 'ia')).toContain('Google Gemini');
    expect(sectionText(full, 'delegado')).toContain('dpo@chakra.cl');
    expect(full.gaps).toEqual([]);
  });

  it('lista las transferencias internacionales de los proveedores que reciben datos', () => {
    const policy = buildCompanyPolicy({ ...base, profile: null });
    expect(sectionText(policy, 'transferencias')).toMatch(/Estados Unidos/);
  });
});
