import { prisma } from '@/lib/prisma';
import { candidateFullProfileRegistrationSchema, candidateCreateSchema } from '@/modules/candidates/schema';
import { submitCandidateRegistration, RegistrationRequirementError } from '@/modules/candidates/services/candidates.service';

/**
 * «Ficha ampliada» del formulario público (`Project.candidateFullProfile`):
 * dirección, fecha de nacimiento, medidas, calzado, hobbies y actividad en vez de
 * edad, comuna y motivación. La edad sale de la fecha de nacimiento.
 */

// Mediodía en Chile: la edad se calcula con el «hoy» de Santiago.
const FIXED_NOW = new Date(Date.UTC(2026, 5, 15, 16));

function validFullProfile(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    fullName: 'Camila Andrea Fuentes Soto',
    rut: '12.345.678-5',
    direccion: 'Av. Alemania 1234, Temuco',
    birthDate: '2003-04-10',
    heightCm: 172,
    waistCm: 64,
    hipsCm: 92,
    shoeSize: '38',
    hobbies: 'Bailar, leer y pintar',
    ocupacion: 'Estudiante de enfermería',
    phone: '+56 9 8142 5816',
    email: 'camila.fuentes@correo.cl',
    instagram: '@camila.fuentes',
    aceptaTratamientoDatos: true,
    ...overrides,
  };
}

describe('candidateFullProfileRegistrationSchema — ficha ampliada', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    jest.setSystemTime(FIXED_NOW);
  });
  afterEach(() => jest.useRealTimers());

  it('acepta un envío completo y calcula la edad desde la fecha de nacimiento', () => {
    const result = candidateFullProfileRegistrationSchema.safeParse(validFullProfile());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.age).toBe(23);
    expect(result.data.birthDate.toISOString()).toBe('2003-04-10T00:00:00.000Z');
    expect(result.data.instagram).toBe('@camila.fuentes');
  });

  it('no pide comuna ni motivación', () => {
    const result = candidateFullProfileRegistrationSchema.safeParse(validFullProfile());
    expect(result.success).toBe(true);
  });

  it('pide un correo válido', () => {
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ email: 'no-es-correo' })).success).toBe(false);
    const result = candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ email: undefined }));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path[0]).toBe('email');
  });

  it.each(['fullName', 'rut', 'direccion', 'birthDate', 'heightCm', 'waistCm', 'hipsCm', 'shoeSize', 'hobbies', 'ocupacion', 'phone', 'email'])(
    'exige %s',
    (field) => {
      const result = candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ [field]: undefined }));
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.path[0]).toBe(field);
    }
  );

  it('rechaza una fecha que no existe o en el futuro', () => {
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ birthDate: '2003-02-30' })).success).toBe(false);
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ birthDate: '2031-01-01' })).success).toBe(false);
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ birthDate: '1900-01-01' })).success).toBe(false);
  });

  it('rechaza medidas fuera de rango o con decimales', () => {
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ heightCm: 20 })).success).toBe(false);
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ waistCm: 64.5 })).success).toBe(false);
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ hipsCm: 900 })).success).toBe(false);
  });

  it('acepta el calzado con media talla y lo guarda con coma', () => {
    const result = candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ shoeSize: '37.5' }));
    expect(result.success && result.data.shoeSize).toBe('37,5');
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ shoeSize: '37,5' })).success).toBe(true);
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ shoeSize: '38 y medio' })).success).toBe(false);
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ shoeSize: '99' })).success).toBe(false);
  });

  it('a una menor de edad le exige los datos de su apoderado', () => {
    const minor = validFullProfile({ birthDate: '2010-01-01' });
    const without = candidateFullProfileRegistrationSchema.safeParse(minor);
    expect(without.success).toBe(false);
    if (!without.success) expect(without.error.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(['guardianName', 'guardianRut']));

    const withGuardian = candidateFullProfileRegistrationSchema.safeParse({ ...minor, guardianName: 'Marta Soto Rivas', guardianRut: '12.345.678-5' });
    expect(withGuardian.success).toBe(true);
    expect(withGuardian.success && withGuardian.data.age).toBe(16);
  });

  it('exige aceptar el tratamiento de datos', () => {
    expect(candidateFullProfileRegistrationSchema.safeParse(validFullProfile({ aceptaTratamientoDatos: false })).success).toBe(false);
  });
});

describe('candidateCreateSchema — medidas nuevas', () => {
  it('acepta cintura, caderas y hobbies en la ficha interna', () => {
    const result = candidateCreateSchema.safeParse({
      projectId: 'proj-1',
      rut: '12.345.678-5',
      fullName: 'Camila Fuentes',
      birthDate: '2003-04-10',
      waistCm: 64,
      hipsCm: 92,
      hobbies: 'Bailar',
    });
    expect(result.success).toBe(true);
  });
});

describe('submitCandidateRegistration — ficha ampliada', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    jest.setSystemTime(FIXED_NOW);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function project(overrides: Partial<Record<string, unknown>> = {}) {
    return {
      id: 'proj-1',
      companyId: 'company-1',
      code: 'FDP',
      registrationStatus: 'OPEN',
      registrationOpensAt: null,
      registrationClosesAt: null,
      minCandidateAge: 18,
      requireChileanNationality: false,
      requiredOriginComuna: null,
      requireCandidateInstagram: true,
      requireCandidatePhoto: false,
      candidateFullProfile: true,
      participationComunas: [],
      maxCandidates: null,
      ...overrides,
    };
  }

  it('con comunas de participación, también la pide y la guarda en la ficha ampliada', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(project({ participationComunas: ['Temuco', 'Pucón', 'Loncoche'] }) as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    const create = jest.fn().mockResolvedValue({ id: 'cand-1' });
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) =>
      cb({
        candidate: { create },
        internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      })) as never);

    await expect(submitCandidateRegistration('token-x', candidateFullProfileRegistrationSchema.parse(validFullProfile()), {})).rejects.toBeInstanceOf(
      RegistrationRequirementError
    );
    await submitCandidateRegistration('token-x', candidateFullProfileRegistrationSchema.parse(validFullProfile({ participationComuna: 'Loncoche' })), {});
    expect(create.mock.calls[0][0].data.participationComuna).toBe('Loncoche');
  });

  it('guarda la fecha de nacimiento, la dirección, las medidas, el calzado, los hobbies y la actividad', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(project() as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    const create = jest.fn().mockResolvedValue({ id: 'cand-1' });
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) =>
      cb({
        candidate: { create },
        internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      })) as never);

    const parsed = candidateFullProfileRegistrationSchema.parse(validFullProfile());
    await submitCandidateRegistration('token-x', parsed, {});

    const data = create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      companyId: 'company-1',
      projectId: 'proj-1',
      declaredAge: 23,
      direccion: 'Av. Alemania 1234, Temuco',
      heightCm: 172,
      waistCm: 64,
      hipsCm: 92,
      shoeSize: '38',
      hobbies: 'Bailar, leer y pintar',
      ocupacion: 'Estudiante de enfermería',
      instagram: '@camila.fuentes',
      email: 'camila.fuentes@correo.cl',
      status: 'APPLICANT',
    });
    expect(data.birthDate.toISOString()).toBe('2003-04-10T00:00:00.000Z');
  });

  it('rechaza un envío sin fecha de nacimiento si el certamen usa la ficha ampliada (formulario viejo)', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(project() as never);
    await expect(
      submitCandidateRegistration(
        'token-x',
        { fullName: 'Camila Fuentes', rut: '12.345.678-5', age: 23, phone: '+56 9 8142 5816', instagram: '@camila', aceptaTratamientoDatos: true },
        {}
      )
    ).rejects.toBeInstanceOf(RegistrationRequirementError);
  });
});
