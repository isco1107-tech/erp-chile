jest.mock('@/modules/mcp/services/tokens.service', () => ({ resolveMcpSession: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/security/durable-rate-limit', () => ({ checkLayeredRateLimit: jest.fn(async () => ({ allowed: true })) }));
jest.mock('@/modules/agent-actions/token', () => ({
  consumePendingActionJti: jest.fn(async () => 'conf-1'),
  recordPendingActionResult: jest.fn(async () => undefined),
}));

import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/auth/audit';
import { consumePendingActionJti } from '@/modules/agent-actions/token';
import type { AgentAction } from '@/modules/agent-actions/registry';
import { resolveMcpSession, type McpSession } from '@/modules/mcp/services/tokens.service';
import { runMcpAction } from '@/modules/mcp/write-tools';

/**
 * La única parte del conector que escribe: cada puerta (conexión, permiso, repetición) tiene que
 * cortar ANTES de ejecutar, y lo que se crea queda en la empresa de la sesión y en la bitácora.
 */

const session = { companyId: 'c1', userId: 'u1', userName: 'Ana', userEmail: 'ana@empresa.cl', canWrite: true, permissions: ['contacts:write'], appName: 'Claude', connectionId: 'g1' } as unknown as McpSession;

const execute = jest.fn(async () => ({ message: 'Creado', entityId: 'e1' }));
const action: AgentAction = {
  type: 'CREATE_CONTACT',
  description: '',
  parametersJsonSchema: {},
  requiredPermission: 'contacts:write',
  auditEntity: 'Contact',
  resolve: async (_actor, args) => ({ payload: args as Record<string, unknown>, summary: 'Crear contacto' }),
  execute,
};

beforeEach(() => {
  jest.mocked(resolveMcpSession).mockResolvedValue(session);
  jest.spyOn(prisma.agentActionConfirmation, 'findUnique').mockResolvedValue(null);
});
afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('runMcpAction', () => {
  it('crea en la empresa de la sesión y lo deja en Auditoría', async () => {
    const result = await runMcpAction(action, { rut: '1-9', companyId: 'ajena' }, 'tok');
    expect(result).not.toHaveProperty('isError');
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1' }), expect.anything());
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', entity: 'Contact', entityId: 'e1', metadata: expect.objectContaining({ viaMcp: true, app: 'Claude' }) }));
  });

  it.each([
    ['sesión inválida', null],
    ['conexión de solo lectura', { ...session, canWrite: false }],
    ['sin el permiso', { ...session, permissions: [] }],
  ])('no ejecuta con %s', async (_label, value) => {
    jest.mocked(resolveMcpSession).mockResolvedValue(value as McpSession | null);
    expect(await runMcpAction(action, {}, 'tok')).toHaveProperty('isError', true);
    expect(execute).not.toHaveBeenCalled();
  });

  it('una repetición idéntica no vuelve a crear', async () => {
    jest.mocked(consumePendingActionJti).mockResolvedValueOnce(null);
    expect(await runMcpAction(action, {}, 'tok')).toHaveProperty('isError', true);
    expect(execute).not.toHaveBeenCalled();
  });

  it('si la creación falla, libera la reserva para reintentar y no audita', async () => {
    execute.mockRejectedValueOnce(new Error('RUT inválido'));
    const update = jest.spyOn(prisma.agentActionConfirmation, 'updateMany').mockResolvedValue({ count: 1 });
    const result = await runMcpAction(action, {}, 'tok');
    expect(result.content[0].text).toBe('RUT inválido');
    expect(update.mock.calls[0][0].data).toMatchObject({ jti: 'mcp:failed:conf-1', status: 'FAILED' });
    expect(createAuditLog).not.toHaveBeenCalled();
  });
});
