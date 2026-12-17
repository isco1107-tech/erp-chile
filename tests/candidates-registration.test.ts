import { PRIVACY_POLICY_VERSION } from '@/lib/privacy/constants';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  candidateSelfRegistrationSchema,
  candidateStatusChangeSchema,
  candidateCreateSchema,
  candidateUpdateSchema,
  registrationSettingsSchema,
  type CandidateSelfRegistrationInput,
} from '@/modules/candidates/schema';
import {
  submitCandidateRegistration,
  updateCandidate,
  updateCandidateStatus,
  listCandidates,
  RegistrationNotFoundError,
  RegistrationNotOpenError,
  RegistrationFullError,
  BelowMinimumAgeError,
  DuplicateApplicationError,
  RegistrationRequirementError,
} from '@/modules/candidates/services/candidates.service';

/**
 * Módulo de postulaciones públicas de candidatas (certamen de belleza):
 * cobertura de la lógica de negocio con más riesgo — el contrato de
 * validación del formulario público y las reglas de la auto-inscripción
 * (ventana de convocatoria, folio atómico, RUT duplicado, edad mínima, y el
 * guard de "motivo obligatorio al descartar").
 */

// ---------------------------------------------------------------------------
// candidateSelfRegistrationSchema — contrato del formulario público
// ---------------------------------------------------------------------------

function buildValidRegistration(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    fullName: 'Camila Andrea Fuentes Soto',
    rut: '12.345.678-5',
    age: 21,
    comuna: 'Las Condes',
    phone: '+56 9 8142 5816',
    email: 'camila.fuentes@correo.cl',
    instagram: '@camila.fuentes',
    motivacion: 'Quiero representar a mi comuna y vivir el camino a la corona.',
    aceptaTratamientoDatos: true,
    ...overrides,
  };
}

describe('candidateSelfRegistrationSchema — formulario público de inscripción (8 datos)', () => {
  it('acepta un envío realista con los 8 datos', () => {
    const result = candidateSelfRegistrationSchema.safeParse(buildValidRegistration());
    expect(result.success).toBe(true);
  });

  it('rechaza un RUT con dígito verificador inválido', () => {
    const result = candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ rut: '12.345.678-4' }));
    expect(result.success).toBe(false);
  });

  it('acepta cualquier comuna de Chile (texto libre)', () => {
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ comuna: 'Santiago' })).success).toBe(true);
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ comuna: '' })).success).toBe(false);
  });

  it.each(['fullName', 'rut', 'age', 'comuna', 'phone', 'email', 'motivacion'] as const)('exige %s', (field) => {
    const { [field]: removed, ...rest } = buildValidRegistration();
    void removed;
    expect(candidateSelfRegistrationSchema.safeParse(rest).success).toBe(false);
  });

  it('el Instagram lo exige cada certamen en el servidor, no el esquema', () => {
    const { instagram: removed, ...rest } = buildValidRegistration();
    void removed;
    expect(candidateSelfRegistrationSchema.safeParse(rest).success).toBe(true);
  });

  it('rechaza una edad fuera de rango o con decimales', () => {
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ age: 0 })).success).toBe(false);
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ age: 120 })).success).toBe(false);
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ age: 20.5 })).success).toBe(false);
  });

  it('normaliza el Instagram (usuario, @usuario o link del perfil) y rechaza lo que no es un usuario', () => {
    for (const input of ['camila.fuentes', '@@camila.fuentes', 'https://www.instagram.com/camila.fuentes/']) {
      const result = candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ instagram: input }));
      expect(result.success && result.data.instagram).toBe('@camila.fuentes');
    }
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ instagram: 'camila fuentes' })).success).toBe(false);
  });

  it('exige el consentimiento expreso para tratar los datos', () => {
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ aceptaTratamientoDatos: false })).success).toBe(false);
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ aceptaTratamientoDatos: undefined })).success).toBe(false);
  });

  it('una menor de edad debe indicar nombre y RUT válido de su apoderado', () => {
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ age: 16 })).success).toBe(false);
    expect(
      candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ age: 16, guardianName: 'María Soto', guardianRut: '12.345.678-4' })).success
    ).toBe(false);
    expect(
      candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ age: 16, guardianName: 'María Soto', guardianRut: '12.345.678-5' })).success
    ).toBe(true);
  });

  it('rechaza un teléfono con letras', () => {
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ phone: 'llámame al fono' })).success).toBe(false);
  });

  it('rechaza motivación de más de 2000 caracteres', () => {
    expect(candidateSelfRegistrationSchema.safeParse(buildValidRegistration({ motivacion: 'x'.repeat(2001) })).success).toBe(false);
  });

  it('crear una ficha desde el panel exige fecha de nacimiento; editar una postulación pública, no', () => {
    const base = { projectId: 'proj-1', rut: '12.345.678-5', fullName: 'Ficha creada por staff', status: 'APPLICANT' };
    expect(candidateCreateSchema.safeParse({ ...base, birthDate: '2000-01-01' }).success).toBe(true);
    expect(candidateCreateSchema.safeParse({ ...base, birthDate: '' }).success).toBe(false);
    expect(candidateUpdateSchema.safeParse({ fullName: 'Camila Fuentes', birthDate: '' }).success).toBe(true);
  });

  it('"qué incluye" ignora líneas vacías y repetidas antes de contar el máximo', () => {
    const lines = Array.from({ length: 18 }, (_, i) => [`Clase ${i + 1}`, '']).flat();
    const result = registrationSettingsSchema.safeParse({ registrationStatus: 'OPEN', benefits: [...lines, 'Clase 1', '  '] });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.benefits).toHaveLength(18);
  });

  it('las comunas de participación se guardan sin vacíos ni repetidas, en el orden escrito', () => {
    const result = registrationSettingsSchema.safeParse({ registrationStatus: 'OPEN', participationComunas: [' Temuco', 'Pucón', '', 'Temuco', 'Loncoche ', '  '] });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.participationComunas).toEqual(['Temuco', 'Pucón', 'Loncoche']);
  });

  it('sin comunas de participación queda la lista vacía (no se pregunta)', () => {
    const result = registrationSettingsSchema.safeParse({ registrationStatus: 'OPEN' });
    expect(result.success && result.data.participationComunas).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// candidateStatusChangeSchema — motivo obligatorio al descartar (Zod)
// ---------------------------------------------------------------------------

describe('candidateStatusChangeSchema — motivo obligatorio al pasar a REJECTED', () => {
  it('rechaza REJECTED sin motivoDescarte', () => {
    const result = candidateStatusChangeSchema.safeParse({ status: 'REJECTED' });
    expect(result.success).toBe(false);
  });

  it('rechaza REJECTED con motivoDescarte compuesto solo de espacios', () => {
    const result = candidateStatusChangeSchema.safeParse({ status: 'REJECTED', motivoDescarte: '   ' });
    expect(result.success).toBe(false);
  });

  it('acepta REJECTED con un motivo real', () => {
    const result = candidateStatusChangeSchema.safeParse({ status: 'REJECTED', motivoDescarte: 'No cumple con la edad mínima' });
    expect(result.success).toBe(true);
  });

  it('acepta cualquier otro estado sin exigir motivo', () => {
    const result = candidateStatusChangeSchema.safeParse({ status: 'UNDER_REVIEW' });
    expect(result.success).toBe(true);
  });

  it('nunca acepta APPLICANT como estado asignable manualmente', () => {
    // 'APPLICANT' fue excluido a propósito de CANDIDATE_ASSIGNABLE_STATUSES
    // (solo se asigna al recibir la auto-inscripción pública).
    const result = candidateStatusChangeSchema.safeParse({ status: 'APPLICANT' as never });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// updateCandidate / updateCandidateStatus — guard de REJECTED (servicio)
// ---------------------------------------------------------------------------

describe('Guard de REJECTED en los servicios (defensa en profundidad detrás de Zod)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('updateCandidate rechaza SIEMPRE un status REJECTED, sin tocar la base de datos', async () => {
    const updateManySpy = jest.spyOn(prisma.candidate, 'updateMany');
    await expect(updateCandidate('company-1', 'cand-1', { status: 'REJECTED' })).rejects.toThrow(
      /usa el cambio de estado/
    );
    expect(updateManySpy).not.toHaveBeenCalled();
  });

  it('updateCandidateStatus rechaza REJECTED sin motivoDescarte, sin tocar la base de datos', async () => {
    const updateManySpy = jest.spyOn(prisma.candidate, 'updateMany');
    await expect(updateCandidateStatus('company-1', 'cand-1', { status: 'REJECTED', motivoDescarte: '' })).rejects.toThrow(
      /motivo del descarte/
    );
    expect(updateManySpy).not.toHaveBeenCalled();
  });

  it('updateCandidateStatus acepta REJECTED con motivo y persiste motivoDescarte', async () => {
    jest.spyOn(prisma.candidate, 'updateMany').mockResolvedValue({ count: 1 });
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue({
      id: 'cand-1',
      status: 'REJECTED',
      motivoDescarte: 'No cumple los requisitos de bases',
      project: { id: 'proj-1', name: 'Miss Test', code: 'MT' },
    } as never);

    const result = await updateCandidateStatus('company-1', 'cand-1', {
      status: 'REJECTED',
      motivoDescarte: 'No cumple los requisitos de bases',
    });

    expect(result.status).toBe('REJECTED');
    expect(prisma.candidate.updateMany).toHaveBeenCalledWith({
      where: { id: 'cand-1', companyId: 'company-1' },
      data: { status: 'REJECTED', motivoDescarte: 'No cumple los requisitos de bases' },
    });
  });

  it('updateCandidateStatus limpia motivoDescarte cuando el nuevo estado no es REJECTED', async () => {
    jest.spyOn(prisma.candidate, 'updateMany').mockResolvedValue({ count: 1 });
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue({
      id: 'cand-1',
      status: 'FINALIST',
      motivoDescarte: null,
      project: { id: 'proj-1', name: 'Miss Test', code: 'MT' },
    } as never);

    await updateCandidateStatus('company-1', 'cand-1', { status: 'FINALIST' });

    expect(prisma.candidate.updateMany).toHaveBeenCalledWith({
      where: { id: 'cand-1', companyId: 'company-1' },
      data: { status: 'FINALIST', motivoDescarte: null },
    });
  });
});

// ---------------------------------------------------------------------------
// listCandidates — rango de edad -> rango de fecha de nacimiento
// (`ageRangeToBirthDateRange`, no exportada — se prueba a través del `where`
// que efectivamente recibe `prisma.candidate.findMany`, con la fecha actual
// fija para que el cálculo sea 100% determinístico y fácil de verificar a mano).
// ---------------------------------------------------------------------------

describe('listCandidates — filtro de edad (off-by-one en el rango de fechas)', () => {
  const FIXED_NOW = new Date(2026, 5, 15); // 15 de junio de 2026, sin ambigüedad de fin de mes

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    jest.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  /** El filtro por fecha de nacimiento vive en la primera rama del OR de edad. */
function birthDateFilter(where: Prisma.CandidateWhereInput | undefined): { gte?: Date; lte?: Date } {
  const branches = ((where?.AND as Prisma.CandidateWhereInput[] | undefined)?.[0]?.OR ?? []) as Prisma.CandidateWhereInput[];
  return (branches[0]?.birthDate ?? {}) as { gte?: Date; lte?: Date };
}

function captureWhere() {
    let capturedWhere: Prisma.CandidateWhereInput | undefined;
    jest.spyOn(prisma.candidate, 'findMany').mockImplementation(((args: { where: Prisma.CandidateWhereInput }) => {
      capturedWhere = args.where;
      return Promise.resolve([]);
    }) as never);
    jest.spyOn(prisma.candidate, 'count').mockResolvedValue(0);
    jest.spyOn(prisma, '$transaction').mockImplementation(((arg: unknown) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      throw new Error('se esperaba $transaction en modo arreglo');
    }) as never);
    return () => capturedWhere;
  }

  it('edad mínima 18 -> nacida como muy tarde el mismo día de hace 18 años', async () => {
    const getWhere = captureWhere();
    await listCandidates('company-1', { minAge: 18 });
    const birthDate = birthDateFilter(getWhere());
    expect(birthDate.gte).toBeUndefined();
    expect(birthDate.lte?.getFullYear()).toBe(2008);
    expect(birthDate.lte?.getMonth()).toBe(5);
    expect(birthDate.lte?.getDate()).toBe(15);
  });

  it('edad máxima 30 -> nacida como muy pronto un día después de hace 31 años', async () => {
    const getWhere = captureWhere();
    await listCandidates('company-1', { maxAge: 30 });
    const birthDate = birthDateFilter(getWhere());
    expect(birthDate.lte).toBeUndefined();
    expect(birthDate.gte?.getFullYear()).toBe(1995);
    expect(birthDate.gte?.getMonth()).toBe(5);
    expect(birthDate.gte?.getDate()).toBe(16);
  });

  it('rango 18-30 combina ambos límites en el mismo filtro', async () => {
    const getWhere = captureWhere();
    await listCandidates('company-1', { minAge: 18, maxAge: 30 });
    const birthDate = birthDateFilter(getWhere());
    expect(birthDate.gte?.getFullYear()).toBe(1995);
    expect(birthDate.lte?.getFullYear()).toBe(2008);
  });

  it('sin filtros de edad no agrega filtro de edad al where', async () => {
    const getWhere = captureWhere();
    await listCandidates('company-1', {});
    expect(getWhere()?.birthDate).toBeUndefined();
    expect(getWhere()?.AND).toBeUndefined();
  });

  it('las postulaciones sin fecha de nacimiento se filtran por su edad declarada', async () => {
    const getWhere = captureWhere();
    await listCandidates('company-1', { minAge: 18, maxAge: 30 });
    const branches = ((getWhere()?.AND as Prisma.CandidateWhereInput[])[0].OR ?? []) as Prisma.CandidateWhereInput[];
    expect(branches[1]).toEqual({ birthDate: null, declaredAge: { gte: 18, lte: 30 } });
  });
});

// ---------------------------------------------------------------------------
// submitCandidateRegistration — auto-inscripción pública
// ---------------------------------------------------------------------------

function buildProjectRecord(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'proj-1',
    companyId: 'company-1',
    code: 'tmc',
    registrationStatus: 'OPEN',
    registrationOpensAt: null,
    registrationClosesAt: null,
    minCandidateAge: 18,
    maxCandidates: null,
    participationComunas: [],
    ...overrides,
  };
}

function buildRegistrationInput(overrides: Partial<CandidateSelfRegistrationInput> = {}): CandidateSelfRegistrationInput {
  return {
    fullName: 'Camila Andrea Fuentes Soto',
    rut: '12.345.678-5',
    age: 21,
    comuna: 'Las Condes',
    phone: '+56 9 8142 5816',
    email: 'camila.fuentes@correo.cl',
    instagram: '@camila.fuentes',
    motivacion: 'Quiero representar a mi comuna y vivir el camino a la corona.',
    aceptaTratamientoDatos: true,
    ...overrides,
  };
}

describe('submitCandidateRegistration — auto-inscripción pública por token', () => {
  // Mediodía en Chile: la edad se calcula con el "hoy" de Santiago, y la
  // medianoche UTC del 15 todavía es el 14 a las 20:00 en Chile.
  const FIXED_NOW = new Date(Date.UTC(2026, 5, 15, 16));

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    jest.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('lanza RegistrationNotFoundError si el token no corresponde a ningún proyecto', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(null);
    await expect(submitCandidateRegistration('token-invalido', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      RegistrationNotFoundError
    );
  });

  it('lanza RegistrationNotOpenError si la convocatoria está en borrador (no OPEN)', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ registrationStatus: 'DRAFT' }) as never);
    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      RegistrationNotOpenError
    );
  });

  it('lanza RegistrationNotOpenError si todavía no llega la fecha de apertura', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(
      buildProjectRecord({ registrationOpensAt: new Date(2026, 5, 20) }) as never
    );
    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      RegistrationNotOpenError
    );
  });

  it('lanza RegistrationNotOpenError si el plazo ya cerró', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(
      buildProjectRecord({ registrationClosesAt: new Date(2026, 5, 1) }) as never
    );
    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      RegistrationNotOpenError
    );
  });

  it('lanza RegistrationNotOpenError cuando ya se alcanzó el cupo máximo (cupo lleno)', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ maxCandidates: 2 }) as never);
    jest.spyOn(prisma.candidate, 'count').mockResolvedValue(2);
    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      RegistrationNotOpenError
    );
  });

  it('NO bloquea por cupo cuando hay vacantes disponibles', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ maxCandidates: 5 }) as never);
    jest.spyOn(prisma.candidate, 'count').mockResolvedValue(3);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'proj-1' }]),
        candidate: { create: jest.fn().mockResolvedValue({ id: 'cand-new' }), count: jest.fn().mockResolvedValue(3) },
        internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      return cb(tx);
    }) as never);

    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).resolves.toBeTruthy();
  });

  it('SÍ bloquea por cupo dentro de la transacción aunque el chequeo previo no lo haya detectado (condición de carrera)', async () => {
    // Simula el caso real que motiva el lock: el chequeo rápido de
    // `evaluateRegistrationWindow` (afuera de la transacción) vio 3/5 cupos,
    // pero para cuando esta postulación entra a la transacción, otra
    // postulación simultánea ya ocupó los cupos restantes.
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ maxCandidates: 5 }) as never);
    jest.spyOn(prisma.candidate, 'count').mockResolvedValue(3);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    const createMock = jest.fn();
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'proj-1' }]),
        candidate: { create: createMock, count: jest.fn().mockResolvedValue(5) },
        internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      return cb(tx);
    }) as never);

    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      RegistrationFullError
    );
    expect(createMock).not.toHaveBeenCalled();
  });

  it('lanza BelowMinimumAgeError si la postulante no cumple la edad mínima del proyecto', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ minCandidateAge: 18 }) as never);
    await expect(
      submitCandidateRegistration('token-x', buildRegistrationInput({ age: 16 }), {})
    ).rejects.toBeInstanceOf(BelowMinimumAgeError);
  });

  it('NO bloquea por edad a quien declara exactamente la edad mínima', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ minCandidateAge: 18 }) as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) => {
      const tx = {
        internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
        candidate: { create: jest.fn().mockResolvedValue({ id: 'cand-new' }) },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      return cb(tx);
    }) as never);

    await expect(
      submitCandidateRegistration('token-x', buildRegistrationInput({ age: 18 }), {})
    ).resolves.toBeTruthy();
  });

  it('lanza DuplicateApplicationError cuando ya existe una postulación con el mismo RUT (chequeo temprano)', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord() as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue({ id: 'cand-existing' } as never);
    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      DuplicateApplicationError
    );
  });

  it('lanza DuplicateApplicationError si el índice único de la base rechaza un envío simultáneo (P2002)', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord() as never);
    // El chequeo temprano no ve nada (otra postulación con el mismo RUT se
    // creó justo entre este SELECT y el INSERT dentro de la transacción).
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    jest.spyOn(prisma, '$transaction').mockImplementation((async () => {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.9.1',
      });
    }) as never);

    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(
      DuplicateApplicationError
    );
  });

  it('propaga cualquier otro error de la transacción sin disfrazarlo de duplicado', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord() as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
    jest.spyOn(prisma, '$transaction').mockImplementation((async () => {
      throw new Error('la base de datos no responde');
    }) as never);

    await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toThrow(
      'la base de datos no responde'
    );
  });

  it('genera el folio con el formato {CODE}-{año}-{correlativo de 4 dígitos} usando el código del proyecto en mayúsculas', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ code: 'tmc' }) as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);

    const upsertMock = jest.fn().mockResolvedValue({ currentFolio: 43 });
    const createMock = jest.fn().mockImplementation((args: { data: { folio: string } }) =>
      Promise.resolve({ id: 'cand-new', folio: args.data.folio })
    );
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) => {
      const tx = {
        internalDocumentSequence: { upsert: upsertMock },
        candidate: { create: createMock },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      return cb(tx);
    }) as never);

    const { folio } = await submitCandidateRegistration('token-x', buildRegistrationInput(), {});

    expect(folio).toBe('TMC-2026-0043');
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId_kind: { companyId: 'company-1', kind: 'CANDIDATE_APPLICATION' } },
        update: { currentFolio: { increment: 1 } },
        create: { companyId: 'company-1', kind: 'CANDIDATE_APPLICATION', currentFolio: 1 },
      })
    );
  });

  it('resuelve companyId/projectId SIEMPRE desde el token, nunca desde el formulario', async () => {
    jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord({ companyId: 'company-real', id: 'proj-real' }) as never);
    jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);

    let capturedCreateArgs: { data: Record<string, unknown> } | undefined;
    jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) => {
      const tx = {
        internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
        candidate: {
          create: jest.fn().mockImplementation((args: { data: Record<string, unknown> }) => {
            capturedCreateArgs = args;
            return Promise.resolve({ id: 'cand-new' });
          }),
        },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      return cb(tx);
    }) as never);

    // El input trae (maliciosamente o por error) un companyId/projectId ajeno
    // que la firma de la función ni siquiera acepta como parámetro — solo se
    // puede colar si el llamador ignorara el contrato de tipos.
    await submitCandidateRegistration('token-x', buildRegistrationInput(), {});

    expect(capturedCreateArgs?.data.companyId).toBe('company-real');
    expect(capturedCreateArgs?.data.projectId).toBe('proj-real');
    expect(capturedCreateArgs?.data.status).toBe('APPLICANT');
  });
  describe('constancia del consentimiento (Ley 21.719)', () => {
    async function submitAndCapture(input: ReturnType<typeof buildRegistrationInput>, project: Parameters<typeof buildProjectRecord>[0] = {}) {
      jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord(project) as never);
      jest.spyOn(prisma.candidate, 'findFirst').mockResolvedValue(null);
      let captured: { data: Record<string, unknown> } | undefined;
      jest.spyOn(prisma, '$transaction').mockImplementation((async (cb: (tx: unknown) => unknown) => {
        const tx = {
          internalDocumentSequence: { upsert: jest.fn().mockResolvedValue({ currentFolio: 1 }) },
          candidate: {
            create: jest.fn().mockImplementation((args: { data: Record<string, unknown> }) => {
              captured = args;
              return Promise.resolve({ id: 'cand-new' });
            }),
          },
          auditLog: { create: jest.fn().mockResolvedValue({}) },
        };
        return cb(tx);
      }) as never);
      await submitCandidateRegistration('token-x', input, {});
      return captured!.data;
    }

    it('guarda cuándo aceptó y qué versión de la política vio', async () => {
      const data = await submitAndCapture(buildRegistrationInput());
      expect(data.privacyConsentAt).toBeInstanceOf(Date);
      expect(data.privacyPolicyVersion).toBe(PRIVACY_POLICY_VERSION);
      expect(data.privacyGuardianProvided).toBe(false);
    });

    it('si es menor, deja constancia de que el formulario exigió a su apoderado', async () => {
      // Un certamen que acepta menores: sin edad mínima de 18.
      const data = await submitAndCapture(buildRegistrationInput({ age: 16, guardianName: 'María Soto', guardianRut: '12.345.678-5' }), { minCandidateAge: 14 });
      expect(data.privacyGuardianProvided).toBe(true);
    });

    describe('comuna de participación', () => {
      const sedes = { participationComunas: ['Temuco', 'Pucón', 'Loncoche'] };

      it('guarda la comuna elegida si es de la lista del certamen', async () => {
        const data = await submitAndCapture(buildRegistrationInput({ participationComuna: 'Pucón' }), sedes);
        expect(data.participationComuna).toBe('Pucón');
        // La comuna donde vive sigue siendo otro dato.
        expect(data.comuna).toBe('Las Condes');
      });

      it('rechaza el envío sin comuna o con una que no está en la lista', async () => {
        jest.spyOn(prisma.project, 'findUnique').mockResolvedValue(buildProjectRecord(sedes) as never);
        await expect(submitCandidateRegistration('token-x', buildRegistrationInput(), {})).rejects.toBeInstanceOf(RegistrationRequirementError);
        await expect(submitCandidateRegistration('token-x', buildRegistrationInput({ participationComuna: 'Villarrica' }), {})).rejects.toBeInstanceOf(
          RegistrationRequirementError
        );
      });

      it('si el certamen no la pregunta, no guarda lo que venga en el envío', async () => {
        const data = await submitAndCapture(buildRegistrationInput({ participationComuna: 'Temuco' }));
        expect(data.participationComuna).toBeUndefined();
      });
    });
  });
});
