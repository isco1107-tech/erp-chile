import type { Role } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hashMcpToken, resolveMcpSession, createPersonalToken, revokePersonalToken, TooManyTokensError } from '@/modules/mcp/services/tokens.service';

/**
 * Conector MCP: `resolveMcpSession` es la única puerta de entrada — la usan
 * tanto `withMcpAuth` (en `app/api/mcp/route.ts`) como cada tool en cada
 * llamada, así que un fallo acá compromete todo el conector. Se prueba que
 * cierra el acceso de inmediato ante cualquiera de las señales que también
 * cierran `getAuthContext()`: token revocado, usuario desactivado, empresa
 * suspendida, y — la señal propia de este conector — la empresa habiendo
 * apagado `mcpConnectorEnabled`.
 */

const baseRecord = {
  id: 'tok-1',
  companyId: 'c1',
  userId: 'u1',
  revokedAt: null as Date | null,
  name: 'Claude personal',
  user: { id: 'u1', name: 'Ana', email: 'ana@empresa.cl', companyId: 'c1', mustChangePassword: false, isActive: true, role: 'ADMIN' as Role, customRole: null },
  company: {
    id: 'c1',
    businessName: 'Empresa Ejemplo',
    status: 'ACTIVE' as const,
    features: {},
    settings: { mcpConnectorEnabled: true, mcpWriteEnabled: true },
  },
};

function mockFindUnique(overrides: Partial<typeof baseRecord> = {}) {
  jest.spyOn(prisma.mcpPersonalToken, 'findUnique').mockResolvedValue({ ...baseRecord, ...overrides } as never);
  jest.spyOn(prisma.mcpPersonalToken, 'update').mockResolvedValue({} as never);
}

afterEach(() => jest.restoreAllMocks());

describe('hashMcpToken', () => {
  it('es determinístico y distinto para tokens distintos', () => {
    expect(hashMcpToken('abc')).toBe(hashMcpToken('abc'));
    expect(hashMcpToken('abc')).not.toBe(hashMcpToken('abd'));
  });
});

describe('resolveMcpSession', () => {
  it('token válido: devuelve la sesión con permisos resueltos', async () => {
    mockFindUnique();
    const session = await resolveMcpSession('raw-token');
    expect(session).not.toBeNull();
    expect(session?.companyId).toBe('c1');
    expect(session?.userId).toBe('u1');
    expect(session?.userName).toBe('Ana');
  });

  it('token que no existe: null', async () => {
    jest.spyOn(prisma.mcpPersonalToken, 'findUnique').mockResolvedValue(null);
    expect(await resolveMcpSession('nope')).toBeNull();
  });

  it('token revocado: null, aunque el resto siga válido', async () => {
    mockFindUnique({ revokedAt: new Date() });
    expect(await resolveMcpSession('raw-token')).toBeNull();
  });

  it('usuario desactivado: null', async () => {
    mockFindUnique({ user: { ...baseRecord.user, isActive: false } });
    expect(await resolveMcpSession('raw-token')).toBeNull();
  });

  it('empresa apagó el conector: null, sin tocar la fila del token', async () => {
    mockFindUnique({ company: { ...baseRecord.company, settings: { mcpConnectorEnabled: false, mcpWriteEnabled: true } } });
    expect(await resolveMcpSession('raw-token')).toBeNull();
  });

  it('empresa suspendida: null', async () => {
    mockFindUnique({ company: { ...baseRecord.company, status: 'SUSPENDED' as never } });
    expect(await resolveMcpSession('raw-token')).toBeNull();
  });

  it('un OWNER sin CustomRole obtiene los permisos de su rol base', async () => {
    mockFindUnique({ user: { ...baseRecord.user, role: 'OWNER' as const } });
    const session = await resolveMcpSession('raw-token');
    expect(session?.permissions.length).toBeGreaterThan(0);
  });
});

describe('resolveMcpSession: quién puede escribir y con qué rol', () => {
  function mockGrant(overrides: Record<string, unknown> = {}) {
    jest.spyOn(prisma.mcpOAuthGrant, 'findUnique').mockResolvedValue({
      ...baseRecord, id: 'g1', canWrite: true, accessExpiresAt: new Date(Date.now() + 60_000), client: { name: 'Claude' }, ...overrides,
    } as never);
    jest.spyOn(prisma.mcpOAuthGrant, 'update').mockResolvedValue({} as never);
  }

  it('un token personal nunca puede crear, aunque la empresa lo permita', async () => {
    mockFindUnique();
    expect((await resolveMcpSession('raw-token'))?.canWrite).toBe(false);
  });

  it('una conexión OAuth autorizada para crear puede, con la empresa permitiéndolo', async () => {
    mockGrant();
    expect(await resolveMcpSession('aether_oat_x')).toMatchObject({ canWrite: true, appName: 'Claude', connectionId: 'g1' });
  });

  it('sin autorización de la persona o con la empresa apagándolo: solo lectura', async () => {
    mockGrant({ canWrite: false });
    expect((await resolveMcpSession('aether_oat_x'))?.canWrite).toBe(false);
    mockGrant({ company: { ...baseRecord.company, settings: { mcpConnectorEnabled: true, mcpWriteEnabled: false } } });
    expect((await resolveMcpSession('aether_oat_x'))?.canWrite).toBe(false);
  });

  it('acceso vencido o conexión desconectada: null', async () => {
    mockGrant({ accessExpiresAt: new Date(Date.now() - 1) });
    expect(await resolveMcpSession('aether_oat_x')).toBeNull();
    mockGrant({ revokedAt: new Date() });
    expect(await resolveMcpSession('aether_oat_x')).toBeNull();
  });

  it('contraseña por cambiar: null', async () => {
    mockFindUnique({ user: { ...baseRecord.user, mustChangePassword: true } });
    expect(await resolveMcpSession('raw-token')).toBeNull();
  });

  it('en una empresa que no es la propia vale el rol de la membresía, no el de origen', async () => {
    const features = { hasMultiCompany: true };
    mockFindUnique({ user: { ...baseRecord.user, companyId: 'hogar', role: 'OWNER' as Role }, company: { ...baseRecord.company, features } });
    jest.spyOn(prisma.companyMembership, 'findUnique').mockResolvedValue({ role: 'VIEWER' as Role, customRole: { permissions: [] } } as never);
    const asMember = await resolveMcpSession('raw-token');

    jest.restoreAllMocks();
    mockFindUnique({ user: { ...baseRecord.user, role: 'OWNER' as Role }, company: { ...baseRecord.company, features } });
    const asOwner = await resolveMcpSession('raw-token');

    expect(asMember!.permissions.length).toBeLessThan(asOwner!.permissions.length);
  });

  it('en una empresa ajena sin membresía: null', async () => {
    mockFindUnique({ user: { ...baseRecord.user, companyId: 'hogar' }, company: { ...baseRecord.company, features: { hasMultiCompany: true } } });
    jest.spyOn(prisma.companyMembership, 'findUnique').mockResolvedValue(null);
    expect(await resolveMcpSession('raw-token')).toBeNull();
  });
});

describe('createPersonalToken / revokePersonalToken', () => {
  it('crea un token, guarda solo el hash, y el token devuelto no coincide con lo guardado', async () => {
    jest.spyOn(prisma.mcpPersonalToken, 'count').mockResolvedValue(0);
    const createSpy = jest
      .spyOn(prisma.mcpPersonalToken, 'create')
      .mockImplementation((async ({ data }: { data: { tokenHash: string } }) => ({ id: 'new-id', ...data })) as never);

    const result = await createPersonalToken('c1', 'u1', 'Claude personal');
    expect(result.token).toMatch(/^aether_mcp_/);
    const savedData = createSpy.mock.calls[0][0].data as { tokenHash: string };
    expect(savedData.tokenHash).toBe(hashMcpToken(result.token));
    expect(savedData.tokenHash).not.toContain(result.token);
  });

  it('rechaza crear un sexto token activo', async () => {
    jest.spyOn(prisma.mcpPersonalToken, 'count').mockResolvedValue(5);
    await expect(createPersonalToken('c1', 'u1', 'Otro')).rejects.toThrow(TooManyTokensError);
  });

  it('revocar solo afecta el token de esa empresa/usuario (companyId/userId en el where)', async () => {
    const updateManySpy = jest.spyOn(prisma.mcpPersonalToken, 'updateMany').mockResolvedValue({ count: 1 });
    await revokePersonalToken('c1', 'u1', 'tok-1');
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'tok-1', companyId: 'c1', userId: 'u1', revokedAt: null } })
    );
  });

  it('revocar un token ajeno (0 filas afectadas) lanza en vez de fallar en silencio', async () => {
    jest.spyOn(prisma.mcpPersonalToken, 'updateMany').mockResolvedValue({ count: 0 });
    await expect(revokePersonalToken('c1', 'u1', 'tok-de-otro')).rejects.toThrow();
  });
});
