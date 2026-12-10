import { createAuditLog } from '@/lib/auth/audit';
import * as cash from '@/modules/pos/services/cash.service';
import * as pos from '@/modules/pos/services/pos.service';
import * as club from '@/modules/loyalty/services/club.service';
import { createPosSaleAction, enrollPosCustomerAction, lookupPosCustomerAction, registerDrawerOpenAction, registerOfflineDiscardAction } from '@/modules/pos/actions/pos.actions';
import { drawerOpenSchema } from '@/modules/pos/schema';

const permissions = new Set<string>();
const session = { id: 'cashier-1', email: 'cajera@example.cl', companyId: 'company-1', features: {} as Record<string, boolean> };

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/auth/guards', () => ({
  requireAuthWithPermission: jest.fn(async (permission: string) => {
    if (!permissions.has(permission)) throw new Error('Sin permiso para operar');
    return session;
  }),
  authErrorMessage: () => null,
  can: (_session: unknown, permission: string) => permissions.has(permission),
  assertModuleEnabled: (current: { features: Record<string, boolean> }, key: string) => {
    if (!current.features[key] || !current.features.hasCustomerCare) throw new Error('Módulo no contratado');
  },
}));
jest.mock('@/modules/loyalty/services/club.service', () => {
  class LoyaltyError extends Error {}
  return { findPosClubInfo: jest.fn(), enrollMember: jest.fn(), LoyaltyError };
});
jest.mock('@/lib/supersuite', () => ({ latidoCajaSupersuite: jest.fn(), supersuiteHabilitada: () => false }));
jest.mock('@/modules/pos/services/cash.service', () => ({ getOpenShiftForUser: jest.fn() }));
jest.mock('@/modules/pos/services/pos.service', () => ({ findCustomerNameByRut: jest.fn(), findCustomerFiadoAvailable: jest.fn(), createPosSale: jest.fn() }));
jest.mock('@/modules/dte/services/sii-submission.service', () => ({ scheduleSiiAutoSubmit: jest.fn() }));

const openShift = { id: 'shift-1', userId: session.id, status: 'OPEN', cashRegister: { id: 'r1', name: 'Caja 1' } } as unknown as Awaited<ReturnType<typeof cash.getOpenShiftForUser>>;

beforeEach(() => {
  jest.clearAllMocks();
  permissions.clear();
  permissions.add('pos:operate');
  jest.mocked(cash.getOpenShiftForUser).mockResolvedValue(openShift);
  jest.mocked(pos.findCustomerNameByRut).mockResolvedValue('Ana Soto');
  jest.mocked(pos.findCustomerFiadoAvailable).mockResolvedValue(null);
  session.features = {};
});

describe('buscar cliente por RUT en el mostrador', () => {
  it('busca dentro de la empresa autenticada y devuelve solo el nombre y el fiado disponible', async () => {
    const result = await lookupPosCustomerAction('12.345.678-5');
    expect(result).toEqual({ success: true, data: { name: 'Ana Soto', fiadoAvailable: null, club: null } });
    expect(pos.findCustomerNameByRut).toHaveBeenCalledWith('company-1', '12.345.678-5');
    expect(pos.findCustomerFiadoAvailable).toHaveBeenCalledWith('company-1', '12.345.678-5');
    jest.mocked(pos.findCustomerFiadoAvailable).mockResolvedValue(30);
    expect(await lookupPosCustomerAction('12.345.678-5')).toEqual({ success: true, data: { name: 'Ana Soto', fiadoAvailable: 30, club: null } });
    // Sin el club contratado ni siquiera se consulta.
    expect(club.findPosClubInfo).not.toHaveBeenCalled();
  });

  it('con el club y Fidelización encendidos agrega los puntos del socio', async () => {
    session.features = { hasCustomerCare: true, hasLoyaltyClub: true };
    const info = { memberId: 'm1', points: 120, marketingConsent: true, canEnroll: false, spendPerPoint: 1000, consentText: null };
    jest.mocked(club.findPosClubInfo).mockResolvedValue(info);
    const result = await lookupPosCustomerAction('12.345.678-5');
    expect(result).toEqual({ success: true, data: { name: 'Ana Soto', fiadoAvailable: null, club: info } });
    expect(club.findPosClubInfo).toHaveBeenCalledWith('company-1', '12.345.678-5');
  });

  it('el club encendido sin Fidelización no se consulta', async () => {
    session.features = { hasLoyaltyClub: true };
    await lookupPosCustomerAction('12.345.678-5');
    expect(club.findPosClubInfo).not.toHaveBeenCalled();
  });

  it('sin permiso de caja no consulta nada', async () => {
    permissions.clear();
    const result = await lookupPosCustomerAction('12.345.678-5');
    expect(result.success).toBe(false);
    expect(pos.findCustomerNameByRut).not.toHaveBeenCalled();
  });

  it.each([42, null, undefined, { rut: 'x' }, 'x'.repeat(21)])('rechaza una entrada que no es un RUT razonable (%p)', async (value) => {
    const result = await lookupPosCustomerAction(value);
    expect(result).toEqual({ success: false, error: 'RUT inválido' });
    expect(pos.findCustomerNameByRut).not.toHaveBeenCalled();
  });
});

describe('inscribir en el club desde la caja', () => {
  const input = { rut: '12.345.678-5', name: 'Ana', email: 'ana@example.cl', marketingConsent: true };

  it('exige el permiso de caja', async () => {
    permissions.clear();
    session.features = { hasCustomerCare: true, hasLoyaltyClub: true };
    expect((await enrollPosCustomerAction(input)).success).toBe(false);
    expect(club.enrollMember).not.toHaveBeenCalled();
  });

  it('exige el club contratado', async () => {
    const result = await enrollPosCustomerAction(input);
    expect(result).toEqual({ success: false, error: 'Módulo no contratado' });
    expect(club.enrollMember).not.toHaveBeenCalled();
  });

  it('pide un correo si el cliente acepta ofertas', async () => {
    session.features = { hasCustomerCare: true, hasLoyaltyClub: true };
    const result = await enrollPosCustomerAction({ ...input, email: '' });
    expect(result).toEqual({ success: false, error: 'Para recibir ofertas el cliente debe dar un correo' });
    expect(club.enrollMember).not.toHaveBeenCalled();
  });

  it('inscribe por el canal CAJA en la empresa de la sesión y lo audita', async () => {
    session.features = { hasCustomerCare: true, hasLoyaltyClub: true };
    jest.mocked(club.enrollMember).mockResolvedValue({ id: 'm1', pointsBalance: 0 } as Awaited<ReturnType<typeof club.enrollMember>>);
    const result = await enrollPosCustomerAction(input);
    expect(result).toEqual({ success: true, data: { memberId: 'm1', points: 0 }, message: 'Cliente inscrito en el club' });
    expect(club.enrollMember).toHaveBeenCalledWith('company-1', 'cashier-1', expect.objectContaining({ rut: '12.345.678-5', marketingConsent: true }), 'CAJA');
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'company-1', entity: 'LoyaltyMember', entityId: 'm1', action: 'CREATE' }));
  });
});

describe('abrir el cajón sin una venta', () => {
  it('exige un motivo', () => {
    expect(drawerOpenSchema.safeParse({ reason: '  ' }).success).toBe(false);
    expect(drawerOpenSchema.safeParse({ reason: 'ab' }).success).toBe(false);
    expect(drawerOpenSchema.safeParse({ reason: 'x'.repeat(121) }).success).toBe(false);
    expect(drawerOpenSchema.safeParse({ reason: '  Dar cambio ' })).toMatchObject({ success: true, data: { reason: 'Dar cambio' } });
  });

  it('deja constancia en la bitácora con la caja y el cajero', async () => {
    const result = await registerDrawerOpenAction('shift-1', { reason: 'Dar cambio' });
    expect(result.success).toBe(true);
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'company-1', userId: 'cashier-1', entity: 'CashShift', entityId: 'shift-1', action: 'UPDATE',
      metadata: { evento: 'APERTURA_CAJON_SIN_VENTA', motivo: 'Dar cambio', caja: 'Caja 1' },
    }));
  });

  it('sin motivo no registra ni autoriza', async () => {
    const result = await registerDrawerOpenAction('shift-1', { reason: '' });
    expect(result.success).toBe(false);
    expect(createAuditLog).not.toHaveBeenCalled();
  });

  it('solo desde el propio turno abierto: ni turno ajeno ni sin turno', async () => {
    const other = await registerDrawerOpenAction('shift-OTRO', { reason: 'Dar cambio' });
    expect(other).toEqual({ success: false, error: 'Solo puedes abrir el cajón desde tu turno de caja abierto' });
    jest.mocked(cash.getOpenShiftForUser).mockResolvedValue(null);
    const none = await registerDrawerOpenAction('shift-1', { reason: 'Dar cambio' });
    expect(none.success).toBe(false);
    expect(createAuditLog).not.toHaveBeenCalled();
  });

  it('busca el turno del usuario autenticado en su empresa, no el que diga el navegador', async () => {
    await registerDrawerOpenAction('shift-1', { reason: 'Dar cambio' });
    expect(cash.getOpenShiftForUser).toHaveBeenCalledWith('company-1', 'cashier-1');
  });

  it('sin permiso de caja no registra', async () => {
    permissions.clear();
    const result = await registerDrawerOpenAction('shift-1', { reason: 'Dar cambio' });
    expect(result.success).toBe(false);
    expect(createAuditLog).not.toHaveBeenCalled();
  });

  it.each([null, undefined, 42, ''])('rechaza un id de turno inválido (%p)', async (shiftId) => {
    const result = await registerDrawerOpenAction(shiftId, { reason: 'Dar cambio' });
    expect(result.success).toBe(false);
    expect(createAuditLog).not.toHaveBeenCalled();
  });
});

describe('ventas cobradas sin conexión', () => {
  const discard = { saleKey: 'k-1', originalShiftId: 'shift-0', capturedAt: '2026-12-09T12:00:00.000Z', total: 1190, methodLabel: 'Efectivo', problem: 'El precio cambió' };

  it('al registrarla, la bitácora guarda cuándo pasó de verdad por la caja', async () => {
    const sale = { id: 'doc-1', folio: 7, totalAmount: 1190, paymentMethod: 'EFECTIVO', items: [] } as unknown as Awaited<ReturnType<typeof pos.createPosSale>>;
    jest.mocked(pos.createPosSale).mockResolvedValue(sale);
    const input = { items: [{ productId: 'p1', quantity: 1 }], paymentMethod: 'EFECTIVO', cashReceived: 2000, idempotencyKey: 'k-1', offline: { capturedAt: '2026-12-09T12:00:00.000Z', expectedTotal: 1190 } };
    const result = await createPosSaleAction('shift-1', input);
    expect(result.success).toBe(true);
    expect(pos.createPosSale).toHaveBeenCalledWith('company-1', 'cashier-1', 'shift-1', expect.objectContaining({ offline: input.offline, idempotencyKey: 'k-1' }), expect.anything());
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      entity: 'SalesDocument', entityId: 'doc-1', metadata: expect.objectContaining({ cobradaSinConexion: '2026-12-09T12:00:00.000Z', origen: 'POS' }),
    }));
  });

  it('sin clave idempotente no se acepta una venta sin conexión', async () => {
    const result = await createPosSaleAction('shift-1', { items: [{ productId: 'p1', quantity: 1 }], paymentMethod: 'EFECTIVO', cashReceived: 2000, offline: { capturedAt: '2026-12-09T12:00:00.000Z', expectedTotal: 1190 } });
    expect(result.success).toBe(false);
    expect(pos.createPosSale).not.toHaveBeenCalled();
  });

  it('descartar una deja constancia de lo cobrado en la bitácora del turno propio', async () => {
    const result = await registerOfflineDiscardAction('shift-1', discard);
    expect(result.success).toBe(true);
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'company-1', userId: 'cashier-1', entity: 'CashShift', entityId: 'shift-1', action: 'UPDATE',
      metadata: expect.objectContaining({ evento: 'VENTA_SIN_CONEXION_DESCARTADA', clave: 'k-1', turnoOriginal: 'shift-0', total: 1190, problema: 'El precio cambió', caja: 'Caja 1' }),
    }));
  });

  it('solo se descarta desde el propio turno abierto y con permiso de caja', async () => {
    expect((await registerOfflineDiscardAction('shift-OTRO', discard)).success).toBe(false);
    jest.mocked(cash.getOpenShiftForUser).mockResolvedValue(null);
    expect((await registerOfflineDiscardAction('shift-1', discard)).success).toBe(false);
    permissions.clear();
    expect((await registerOfflineDiscardAction('shift-1', discard)).success).toBe(false);
    expect((await registerOfflineDiscardAction('shift-1', { ...discard, total: -1 })).success).toBe(false);
    expect(createAuditLog).not.toHaveBeenCalled();
  });
});
