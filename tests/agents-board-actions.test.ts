import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import * as board from '@/modules/agents/board/board.service';
import { BoardError } from '@/modules/agents/board/core';
import {
  advanceBoardSessionAction,
  getBoardOverviewAction,
  getBoardSessionAction,
  startBoardSessionAction,
  stopBoardSessionAction,
} from '@/modules/agents/actions/board.actions';

const permissions = new Set<string>();
const features = { hasAiBoard: true };
const session = {
  id: 'user-1',
  email: 'duena@example.cl',
  companyId: 'company-1',
  features: { hasCrm: true, hasPos: true, hasInventory: true, hasTreasury: true, hasDteBilling: false } as Record<string, boolean>,
};

jest.mock('server-only', () => ({}));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/auth/guards', () => ({
  requireAuthWithPermission: jest.fn(async (permission: string) => {
    if (!permissions.has(permission)) throw new Error('Sin permiso');
    return session;
  }),
  assertModuleEnabled: jest.fn(() => {
    if (!features.hasAiBoard) throw new Error('Módulo no contratado');
  }),
  authErrorMessage: (error: unknown) => (error instanceof Error && ['Sin permiso', 'Módulo no contratado'].includes(error.message) ? error.message : null),
  can: (_session: unknown, permission: string) => permissions.has(permission),
}));
jest.mock('@/modules/agents/board/llm', () => ({ boardUsesPaidKey: () => false }));
jest.mock('@/modules/agents/board/board.service', () => ({
  advanceBoardSession: jest.fn(),
  getBoardQuota: jest.fn(),
  getBoardSession: jest.fn(),
  listBoardSessions: jest.fn(),
  startBoardSession: jest.fn(),
  stopBoardSession: jest.fn(),
}));

const TOPIC = 'Cómo bajamos las mermas de la verdulería de Juan Pérez';

beforeEach(() => {
  jest.clearAllMocks();
  permissions.clear();
  features.hasAiBoard = true;
  jest.mocked(board.listBoardSessions).mockResolvedValue([]);
  jest.mocked(board.getBoardQuota).mockResolvedValue({ used: 1, limit: 20 });
  jest.mocked(board.startBoardSession).mockResolvedValue({ id: 'board-1' });
  jest.mocked(board.stopBoardSession).mockResolvedValue(true);
  jest.mocked(board.advanceBoardSession).mockResolvedValue({ advanced: true, status: 'RUNNING', nextTurn: 1, totalTurns: 6 });
});

describe('Directorio IA: acceso', () => {
  it('ver el directorio exige agents:view; convocar se ofrece solo con agents:approve', async () => {
    expect(await getBoardOverviewAction()).toEqual({ success: false, error: 'Sin permiso' });

    permissions.add('agents:view');
    const view = await getBoardOverviewAction();
    expect(view).toMatchObject({ success: true, data: { canConvene: false, paidModel: false, quota: { used: 1, limit: 20 } } });
    if (view.success) expect(view.data.members.map((member) => member.key)).toEqual(['GERENTE_GENERAL', 'FINANZAS', 'OPERACIONES', 'LOGISTICA', 'COMERCIAL']);

    permissions.add('agents:approve');
    expect(await getBoardOverviewAction()).toMatchObject({ success: true, data: { canConvene: true } });
  });

  it('con el interruptor apagado nada responde, aunque haya permisos', async () => {
    permissions.add('agents:view').add('agents:approve');
    features.hasAiBoard = false;
    for (const result of [
      await getBoardOverviewAction(),
      await getBoardSessionAction('board-1'),
      await startBoardSessionAction({ topic: TOPIC }),
      await advanceBoardSessionAction('board-1'),
      await stopBoardSessionAction('board-1'),
    ]) {
      expect(result).toEqual({ success: false, error: 'Módulo no contratado' });
    }
    expect(board.startBoardSession).not.toHaveBeenCalled();
    expect(board.advanceBoardSession).not.toHaveBeenCalled();
  });

  it('convocar, avanzar y detener gastan cupo o cambian la sesión: solo agents:view no alcanza', async () => {
    permissions.add('agents:view');
    expect(await startBoardSessionAction({ topic: TOPIC })).toEqual({ success: false, error: 'Sin permiso' });
    expect(await advanceBoardSessionAction('board-1')).toEqual({ success: false, error: 'Sin permiso' });
    expect(await stopBoardSessionAction('board-1')).toEqual({ success: false, error: 'Sin permiso' });
    expect(board.startBoardSession).not.toHaveBeenCalled();
    expect(board.advanceBoardSession).not.toHaveBeenCalled();
    expect(board.stopBoardSession).not.toHaveBeenCalled();
  });
});

describe('Directorio IA: convocar', () => {
  beforeEach(() => {
    permissions.add('agents:view').add('agents:approve');
  });

  it('valida el tema y deja bitácora sin copiar el tema (lo escribe una persona)', async () => {
    expect(await startBoardSessionAction({ topic: 'corto' })).toMatchObject({ success: false });
    expect(board.startBoardSession).not.toHaveBeenCalled();

    expect(await startBoardSessionAction({ topic: TOPIC, rounds: 3 })).toEqual({ success: true, data: { id: 'board-1' }, message: 'Directorio convocado' });
    expect(board.startBoardSession).toHaveBeenCalledWith('company-1', 'user-1', { topic: TOPIC, rounds: 3 });
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'CREATE', entity: 'BoardSession', entityId: 'board-1', metadata: { rondas: 3 } }));
    expect(JSON.stringify(jest.mocked(createAuditLog).mock.calls)).not.toContain('Juan Pérez');
  });

  it('el cupo o una sesión en curso llegan como mensaje para la persona', async () => {
    jest.mocked(board.startBoardSession).mockRejectedValueOnce(new BoardError('Se usó el cupo del mes: 20 sesiones del directorio. Se renueva el día 1'));
    expect(await startBoardSessionAction({ topic: TOPIC })).toEqual({ success: false, error: 'Se usó el cupo del mes: 20 sesiones del directorio. Se renueva el día 1' });
    expect(captureException).not.toHaveBeenCalled();
  });
});

describe('Directorio IA: turnos y cierre', () => {
  beforeEach(() => {
    permissions.add('agents:view').add('agents:approve');
  });

  it('un fallo del modelo no muestra el detalle técnico y va a observabilidad', async () => {
    jest.mocked(board.advanceBoardSession).mockRejectedValueOnce(new Error('GoogleGenAI 503: quota exceeded for key AIza...'));
    const result = await advanceBoardSessionAction('board-1');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/Continuar/);
      expect(result.error).not.toMatch(/503|AIza/);
    }
    expect(captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ module: 'agents', companyId: 'company-1' }));
  });

  it('una sesión de otra empresa (o inexistente) se informa como no encontrada', async () => {
    jest.mocked(board.advanceBoardSession).mockRejectedValueOnce(new BoardError('No se encontró la sesión del directorio'));
    expect(await advanceBoardSessionAction('board-x')).toEqual({ success: false, error: 'No se encontró la sesión del directorio' });
    jest.mocked(board.getBoardSession).mockResolvedValueOnce(null);
    expect(await getBoardSessionAction('board-x')).toEqual({ success: false, error: 'No se encontró la sesión del directorio' });
    expect(board.getBoardSession).toHaveBeenCalledWith('company-1', 'board-x');
  });

  it('un id que no es texto se rechaza sin consultar', async () => {
    expect(await advanceBoardSessionAction({ id: 'x' })).toEqual({ success: false, error: 'Sesión inválida' });
    expect(await getBoardSessionAction('')).toEqual({ success: false, error: 'Sesión inválida' });
    expect(board.advanceBoardSession).not.toHaveBeenCalled();
    expect(board.getBoardSession).not.toHaveBeenCalled();
  });

  it('detener deja bitácora; una sesión ya terminada se informa', async () => {
    expect(await stopBoardSessionAction('board-1')).toEqual({ success: true, data: null, message: 'Sesión detenida' });
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'UPDATE', entity: 'BoardSession', entityId: 'board-1' }));
    jest.mocked(board.stopBoardSession).mockResolvedValueOnce(false);
    expect(await stopBoardSessionAction('board-1')).toEqual({ success: false, error: 'La sesión ya había terminado' });
  });
});
