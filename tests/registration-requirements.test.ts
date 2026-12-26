import {
  applicationPhotoPrefix,
  checkRegistrationRequirements,
  describeRequirements,
  requirementsFromProject,
} from '@/lib/events/registration-requirements';
import { candidateSelfRegistrationSchema } from '@/modules/candidates/schema';
import { pageantFaq } from '@/lib/events/pageant-site';

const all = { minAge: 21, chileanNationality: true, originComuna: null, instagram: true, photo: true, fullProfile: false, minHeightCm: null, participationComunas: [] };
const none = { minAge: 18, chileanNationality: false, originComuna: null, instagram: false, photo: false, fullProfile: false, minHeightCm: null, participationComunas: [] };

describe('requisitos de inscripción', () => {
  it('arma los requisitos desde las columnas del certamen', () => {
    expect(
      requirementsFromProject({ minCandidateAge: 21, requireChileanNationality: true, requiredOriginComuna: null, requireCandidateInstagram: false, requireCandidatePhoto: true, candidateFullProfile: false, minCandidateHeightCm: null, participationComunas: ['Temuco', 'Pucón'] })
    ).toEqual({ minAge: 21, chileanNationality: true, originComuna: null, instagram: false, photo: true, fullProfile: false, minHeightCm: null, participationComunas: ['Temuco', 'Pucón'] });
  });

  it('la ficha ampliada es por certamen y parte apagada', () => {
    const base = { minCandidateAge: 18, requireChileanNationality: false, requiredOriginComuna: null, requireCandidateInstagram: true, requireCandidatePhoto: false, minCandidateHeightCm: null, participationComunas: [] };
    expect(requirementsFromProject({ ...base, candidateFullProfile: true }).fullProfile).toBe(true);
    expect(requirementsFromProject({ ...base, candidateFullProfile: false }).fullProfile).toBe(false);
  });

  it('lista solo lo que el certamen exige', () => {
    expect(describeRequirements(none)).toEqual(['Tener al menos 18 años']);
    expect(describeRequirements(all)).toEqual([
      'Tener al menos 21 años',
      'Ser chilena',
      'Tener una cuenta de Instagram',
      'Subir una foto tuya al inscribirte',
    ]);
  });

  it('marca cada requisito incumplido por campo', () => {
    expect(Object.keys(checkRegistrationRequirements(all, { age: 19 })).sort()).toEqual(['age', 'declaraNacionalidadChilena', 'instagram', 'photoUrl']);
    expect(
      checkRegistrationRequirements(all, { age: 21, instagram: '@ana', photoUrl: 'https://x/y.jpg', declaraNacionalidadChilena: true })
    ).toEqual({});
  });

  it('no exige lo que el certamen no pidió', () => {
    expect(checkRegistrationRequirements(none, { age: 18 })).toEqual({});
  });

  describe('estatura mínima', () => {
    const project = { minCandidateAge: 18, requireChileanNationality: false, requiredOriginComuna: null, requireCandidateInstagram: false, requireCandidatePhoto: false, minCandidateHeightCm: 165, participationComunas: [] };
    const tall = { ...none, fullProfile: true, minHeightCm: 165 };

    it('solo rige con la ficha ampliada (la única que pide la estatura)', () => {
      expect(requirementsFromProject({ ...project, candidateFullProfile: true }).minHeightCm).toBe(165);
      expect(requirementsFromProject({ ...project, candidateFullProfile: false }).minHeightCm).toBeNull();
      expect(requirementsFromProject({ ...project, candidateFullProfile: true, minCandidateHeightCm: null }).minHeightCm).toBeNull();
    });

    it('se publica en metros, como se dice en Chile', () => {
      expect(describeRequirements(tall)).toEqual(['Tener al menos 18 años', 'Medir al menos 1,65 m']);
      expect(describeRequirements({ ...tall, minHeightCm: 170 })).toContain('Medir al menos 1,70 m');
    });

    it('rechaza a quien mide menos y acepta desde el mínimo exacto', () => {
      expect(checkRegistrationRequirements(tall, { age: 20, heightCm: 164 })).toEqual({
        heightCm: 'Este certamen pide medir al menos 1,65 m (165 cm).',
      });
      expect(checkRegistrationRequirements(tall, { age: 20, heightCm: 165 })).toEqual({});
      expect(checkRegistrationRequirements(tall, { age: 20, heightCm: 180 })).toEqual({});
    });

    it('sin mínimo no se fija en la estatura', () => {
      expect(checkRegistrationRequirements({ ...tall, minHeightCm: null }, { age: 20, heightCm: 120 })).toEqual({});
    });

    it('aparece en la pregunta frecuente del sitio', () => {
      const faq = pageantFaq({
        name: 'Fiesta Test',
        registration: { closesAt: null, minAge: 18, requirements: tall },
        voting: null,
        tickets: null,
        galaDate: null,
        venueName: null,
        venueAddress: null,
        sponsorChannel: null,
        contactEmail: null,
        formatMoney: String,
      });
      expect(faq[0]?.a).toContain('Debes tener al menos 18 años y medir al menos 1,65 m.');
    });
  });

  describe('oriunda o residente de una comuna', () => {
    const local = { ...none, originComuna: 'Temuco', chileanNationality: true };

    it('sale de la columna del certamen; vacía o con espacios = no se exige', () => {
      const project = { minCandidateAge: 18, requireChileanNationality: false, requiredOriginComuna: ' Temuco ', requireCandidateInstagram: false, requireCandidatePhoto: false, candidateFullProfile: false, minCandidateHeightCm: null, participationComunas: [] };
      expect(requirementsFromProject(project).originComuna).toBe('Temuco');
      expect(requirementsFromProject({ ...project, requiredOriginComuna: '  ' }).originComuna).toBeNull();
      expect(requirementsFromProject({ ...project, requiredOriginComuna: null }).originComuna).toBeNull();
    });

    it('se publica como requisito y se declara con una casilla', () => {
      expect(describeRequirements(local)).toEqual(['Tener al menos 18 años', 'Ser oriunda o residente de Temuco', 'Ser chilena']);
      expect(checkRegistrationRequirements(local, { age: 20, declaraNacionalidadChilena: true })).toEqual({
        declaraOrigen: 'Este certamen es solo para candidatas oriundas o residentes de Temuco: marca la casilla para confirmarlo.',
      });
      expect(checkRegistrationRequirements(local, { age: 20, declaraNacionalidadChilena: true, declaraOrigen: true })).toEqual({});
      expect(checkRegistrationRequirements(none, { age: 20 })).toEqual({});
    });
  });

  describe('comuna de participación', () => {
    const sedes = { ...none, participationComunas: ['Temuco', 'Pucón', 'Loncoche'] };

    it('con lista, exige elegir una de sus comunas', () => {
      expect(checkRegistrationRequirements(sedes, { age: 20 })).toEqual({ participationComuna: 'Elige en qué comuna participarás' });
      expect(checkRegistrationRequirements(sedes, { age: 20, participationComuna: '  ' })).toHaveProperty('participationComuna');
      expect(checkRegistrationRequirements(sedes, { age: 20, participationComuna: 'Pucón' })).toEqual({});
      expect(checkRegistrationRequirements(sedes, { age: 20, participationComuna: 'Loncoche' })).toEqual({});
    });

    it('rechaza una comuna que no está en la lista del certamen', () => {
      expect(checkRegistrationRequirements(sedes, { age: 20, participationComuna: 'Villarrica' })).toHaveProperty('participationComuna');
      expect(checkRegistrationRequirements(sedes, { age: 20, participationComuna: 'pucon' })).toHaveProperty('participationComuna');
    });

    it('sin lista no se pregunta ni se publica como requisito', () => {
      expect(checkRegistrationRequirements(none, { age: 20 })).toEqual({});
      expect(checkRegistrationRequirements(none, { age: 20, participationComuna: 'Temuco' })).toEqual({});
      expect(describeRequirements(sedes)).toEqual(describeRequirements(none));
    });
  });

  it('la carpeta de fotos es por empresa', () => {
    expect(applicationPhotoPrefix('c1')).toBe('candidates/c1/applications/');
  });
});

describe('esquema de auto-inscripción con requisitos opcionales', () => {
  const base = {
    fullName: 'Ana Pérez',
    rut: '12.345.678-5',
    age: 20,
    comuna: 'Temuco',
    phone: '+56 9 1234 5678',
    email: 'ana@example.cl',
    motivacion: 'Quiero participar y crecer',
    aceptaTratamientoDatos: true,
  };

  it('acepta sin Instagram (la exigencia la decide el certamen en el servidor)', () => {
    const parsed = candidateSelfRegistrationSchema.safeParse({ ...base, instagram: '' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.instagram).toBeUndefined();
  });

  it('normaliza el Instagram cuando viene y rechaza uno inválido', () => {
    const ok = candidateSelfRegistrationSchema.safeParse({ ...base, instagram: 'https://instagram.com/ana.perez' });
    expect(ok.success && ok.data.instagram).toBe('@ana.perez');
    expect(candidateSelfRegistrationSchema.safeParse({ ...base, instagram: 'no es un usuario!!' }).success).toBe(false);
  });
});

describe('pregunta frecuente de postulación', () => {
  it('nombra los requisitos marcados', () => {
    const faq = pageantFaq({
      name: 'Miss Test',
      registration: { closesAt: null, minAge: 21, requirements: all },
      voting: null,
      tickets: null,
      galaDate: null,
      venueName: null,
      venueAddress: null,
      sponsorChannel: null,
      contactEmail: null,
      formatMoney: String,
    });
    expect(faq[0]?.a).toContain('Debes tener al menos 21 años, ser chilena, tener Instagram y subir una foto tuya.');
  });
});

describe('formulario de sponsor: Instagram de la empresa', () => {
  const base = { companyName: 'Marca SpA', contactName: 'Luis Soto', email: 'luis@marca.cl', phone: '+56 9 8765 4321', message: 'Cosmética' };
  const { publicSponsorLeadSchema } = jest.requireActual('@/modules/crm/schema') as typeof import('@/modules/crm/schema');

  it('lo exige', () => {
    expect(publicSponsorLeadSchema.safeParse(base).success).toBe(false);
    expect(publicSponsorLeadSchema.safeParse({ ...base, instagram: '' }).success).toBe(false);
  });

  it('lo normaliza a @usuario y rechaza lo que no es un usuario', () => {
    const ok = publicSponsorLeadSchema.safeParse({ ...base, instagram: 'https://www.instagram.com/marca.cl/' });
    expect(ok.success && ok.data.instagram).toBe('@marca.cl');
    expect(publicSponsorLeadSchema.safeParse({ ...base, instagram: 'mi marca!!' }).success).toBe(false);
  });
});
