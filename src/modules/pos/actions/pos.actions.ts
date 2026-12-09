'use server';

import { revalidatePath } from 'next/cache';
import { scheduleSiiAutoSubmit } from '@/modules/dte/services/sii-submission.service';
import { Prisma, type CashMovement, type CashRegister, type CashShift } from '@prisma/client';
import { requireAuthWithPermission, assertModuleEnabled, authErrorMessage, can, type AuthContext } from '@/lib/auth/guards';
import { moduleEnabled } from '@/lib/auth/modules';
import { loyaltyEnrollSchema } from '@/lib/loyalty/club';
import { enrollMember, findPosClubInfo, LoyaltyError, type PosClubInfo } from '@/modules/loyalty/services/club.service';
import { createAuditLog } from '@/lib/auth/audit';
import { latidoCajaSupersuite, supersuiteHabilitada } from '@/lib/supersuite';
import { toFriendlyErrorMessage } from '@/lib/prisma-errors';
import {
  cashMovementSchema,
  cashRegisterCreateSchema,
  closeShiftSchema,
  drawerOpenSchema,
  offlineDiscardSchema,
  openShiftSchema,
  posSaleSchema,
  posDebtCollectionSchema,
} from '../schema';
import * as cashService from '../services/cash.service';
import * as posService from '../services/pos.service';
import type {
  CashRegisterWithWarehouse,
  ClosedShiftResult,
  OpenShiftDetail,
  ShiftHistoryItem,
  ShiftSummary,
  CashRegisterStatus,
} from '../services/cash.service';
import type { PosCustomerDebt, PosDebtCollectionResult, PosProduct, PosSaleListItem, PosSaleResult } from '../services/pos.service';

function redactPosCosts<T extends { items: Array<{ unitCostPMP: number }> }>(sale: T): T {
  return { ...sale, items: sale.items.map((item) => ({
    ...item,
    unitCostPMP: 0,
    consignorCommissionBps: null,
    consignorBaseNet: null,
  })) };
}

export type ActionResult<T> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

function toErrorMessage(error: unknown): string {
  const authMessage = authErrorMessage(error);
  if (authMessage) return authMessage;
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return 'Ya existe un registro con ese identificador';
  }
  return toFriendlyErrorMessage(error);
}

async function requireShiftAccess(session: AuthContext, shiftId: string): Promise<OpenShiftDetail> {
  const shift = await cashService.getShift(session.companyId, shiftId);
  if (!shift || (shift.userId !== session.id && !can(session, 'pos:close'))) {
    throw new Error('No tienes acceso a este turno de caja');
  }
  return shift;
}

function refreshPos(): void {
  revalidatePath('/dashboard/pos');
  revalidatePath('/pos');
}

export async function listCashRegisterStatusesAction(): Promise<ActionResult<CashRegisterStatus[]>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    await cashService.ensureDefaultCashRegister(session.companyId);
    return { success: true, data: await cashService.listCashRegisterStatuses(session.companyId, session.id) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listCashRegistersAction(): Promise<ActionResult<CashRegisterWithWarehouse[]>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    // Provisiona la caja por defecto para que un local nuevo pueda vender sin
    // pasar antes por configuración.
    await cashService.ensureDefaultCashRegister(session.companyId);
    return { success: true, data: await cashService.listCashRegisters(session.companyId) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function createCashRegisterAction(input: unknown): Promise<ActionResult<CashRegister>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    // Crear cajas es configuración del local, no operación de mostrador.
    if (!can(session, 'settings:company')) {
      return { success: false, error: 'Solo un Administrador puede crear cajas' };
    }
    const parsed = cashRegisterCreateSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    const register = await cashService.createCashRegister(session.companyId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'CashRegister',
      entityId: register.id,
      metadata: { name: register.name },
    });
    refreshPos();
    return { success: true, data: register, message: `Caja "${register.name}" creada` };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function getCurrentShiftAction(): Promise<ActionResult<OpenShiftDetail | null>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    return { success: true, data: await cashService.getOpenShiftForUser(session.companyId, session.id) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Latido de la caja hacia la Supersuite mientras el POS está abierto en pantalla.
 * Solo reporta un turno ABIERTO del propio usuario; no hace nada si la
 * Supersuite no está configurada.
 */
export async function posHeartbeatAction(): Promise<ActionResult<null>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    if (!supersuiteHabilitada()) return { success: true, data: null };
    const shift = await cashService.getOpenShiftForUser(session.companyId, session.id);
    if (shift) latidoCajaSupersuite(session.companyId, { id: shift.cashRegister.id, name: shift.cashRegister.name });
    return { success: true, data: null };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function openShiftAction(input: unknown): Promise<ActionResult<CashShift>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    const parsed = openShiftSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    const shift = await cashService.openShift(session.companyId, session.id, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'CashShift',
      entityId: shift.id,
      metadata: { initialAmount: shift.initialAmount, cashRegisterId: shift.cashRegisterId },
    });
    refreshPos();
    return { success: true, data: shift, message: 'Caja abierta' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function getShiftSummaryAction(shiftId: string): Promise<ActionResult<ShiftSummary>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    await requireShiftAccess(session, shiftId);
    return { success: true, data: await cashService.getShiftSummary(session.companyId, shiftId) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function closeShiftAction(shiftId: string, input: unknown): Promise<ActionResult<ClosedShiftResult>> {
  try {
    // El cajero cierra su turno. `pos:close` permite además supervisar otros.
    const session = await requireAuthWithPermission('pos:operate');
    const parsed = closeShiftSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    const shift = await requireShiftAccess(session, shiftId);

    const result = await cashService.closeShift(session.companyId, shiftId, parsed.data, session.id);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CashShift',
      entityId: shiftId,
      metadata: {
        cerradoPor: session.email,
        cajero: shift.user?.email ?? 'Usuario eliminado',
        esperado: result.shift.expectedAmount,
        contado: result.shift.actualAmount,
        descuadre: result.shift.difference,
      },
    });
    refreshPos();
    return {
      success: true,
      data: result,
      message: result.shift.difference === 0 ? 'Caja cerrada sin descuadre' : 'Caja cerrada con descuadre',
    };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function registerCashMovementAction(
  shiftId: string,
  input: unknown
): Promise<ActionResult<CashMovement>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    const parsed = cashMovementSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    const movement = await cashService.registerCashMovement(session.companyId, shiftId, session.id, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'CashMovement',
      entityId: movement.id,
      metadata: { type: movement.type, amount: movement.amount, reason: movement.reason },
    });
    refreshPos();
    return { success: true, data: movement, message: 'Movimiento registrado' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listCashMovementsAction(shiftId: string): Promise<ActionResult<CashMovement[]>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    await requireShiftAccess(session, shiftId);
    return { success: true, data: await cashService.listCashMovements(session.companyId, shiftId) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listPosProductsAction(warehouseId: string): Promise<ActionResult<PosProduct[]>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    return { success: true, data: await posService.listPosProducts(session.companyId, warehouseId) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function createPosSaleAction(shiftId: string, input: unknown): Promise<ActionResult<PosSaleResult>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    const parsed = posSaleSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

    const sale = await posService.createPosSale(session.companyId, session.id, shiftId, parsed.data, { timeZone: session.timeZone });
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'ISSUE_DTE',
      entity: 'SalesDocument',
      entityId: sale.id,
      metadata: {
        folio: sale.folio,
        total: sale.totalAmount,
        medioPago: sale.paymentMethod,
        origen: 'POS',
        // Cobrada sin conexión: cuándo pasó de verdad por la caja (ADR 0022).
        ...(parsed.data.offline ? { cobradaSinConexion: parsed.data.offline.capturedAt } : {}),
      },
    });
    refreshPos();
    revalidatePath('/dashboard/inventory');
    // Una factura emitida en caja se envía al SII igual que desde Ventas (las boletas no).
    scheduleSiiAutoSubmit(session.companyId, sale);
    return { success: true, data: can(session, 'products:costs') ? sale : redactPosCosts(sale), message: `Boleta #${sale.folio} emitida` };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listShiftSalesAction(shiftId: string): Promise<ActionResult<PosSaleListItem[]>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    await requireShiftAccess(session, shiftId);
    return { success: true, data: await posService.listShiftSales(session.companyId, shiftId) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function listShiftsAction(cursor?: string): Promise<ActionResult<ShiftHistoryItem[]>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    if (cursor !== undefined) {
      if (typeof cursor !== 'string' || !cursor || cursor.length > 100) return { success: false, error: 'Página de turnos inválida' };
      await requireShiftAccess(session, cursor);
    }
    return { success: true, data: await cashService.listShifts(session.companyId, { userId: can(session, 'pos:close') ? undefined : session.id, ...(cursor ? { cursor } : {}) }) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Nombre del cliente de un RUT (si existe en la empresa). Es solo una ayuda para
 * que el cajero confirme el RUT: la venta no depende de que exista.
 */
export async function lookupPosCustomerAction(
  rut: unknown,
): Promise<ActionResult<{ name: string | null; fiadoAvailable: number | null; club: PosClubInfo | null }>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    if (typeof rut !== 'string' || rut.length > 20) return { success: false, error: 'RUT inválido' };
    const [name, fiadoAvailable, club] = await Promise.all([
      posService.findCustomerNameByRut(session.companyId, rut),
      posService.findCustomerFiadoAvailable(session.companyId, rut),
      // Club de clientes: solo con su interruptor y el de Fidelización encendidos.
      moduleEnabled(session.features, 'hasLoyaltyClub') ? findPosClubInfo(session.companyId, rut) : Promise.resolve(null),
    ]);
    return { success: true, data: { name, fiadoAvailable, club } };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Inscribe al cliente en el club desde la caja. El cajero lee el texto del
 * consentimiento y marca si el cliente acepta recibir ofertas; queda quién lo
 * inscribió y por qué canal.
 */
export async function enrollPosCustomerAction(input: unknown): Promise<ActionResult<{ memberId: string; points: number }>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    assertModuleEnabled(session, 'hasLoyaltyClub');
    const parsed = loyaltyEnrollSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const member = await enrollMember(session.companyId, session.id, parsed.data, 'CAJA');
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'LoyaltyMember',
      entityId: member.id,
      metadata: { canal: 'CAJA', aceptaOfertas: parsed.data.marketingConsent },
    });
    return { success: true, data: { memberId: member.id, points: member.pointsBalance }, message: 'Cliente inscrito en el club' };
  } catch (error) {
    if (error instanceof LoyaltyError) return { success: false, error: error.message };
    return { success: false, error: toErrorMessage(error) };
  }
}

/** Lo que debe un cliente (documentos con saldo), para cobrarlo en caja. */
export async function getPosCustomerDebtAction(rut: unknown): Promise<ActionResult<PosCustomerDebt | null>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    if (typeof rut !== 'string' || rut.length > 20) return { success: false, error: 'RUT inválido' };
    return { success: true, data: await posService.getPosCustomerDebt(session.companyId, rut) };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Cobra en la caja lo que debe un cliente, con uno o varios medios. Solo en
 * el turno propio y abierto (lo exige el servicio bajo el lock del turno).
 */
export async function collectPosDebtAction(shiftId: unknown, input: unknown): Promise<ActionResult<PosDebtCollectionResult>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    if (typeof shiftId !== 'string' || !shiftId || shiftId.length > 100) return { success: false, error: 'Turno inválido' };
    const parsed = posDebtCollectionSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    const result = await posService.collectPosDebt(session.companyId, session.id, shiftId, parsed.data);
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'CREATE',
      entity: 'Payment',
      entityId: shiftId,
      metadata: { origen: 'POS', cobroDeDeuda: true, total: result.total, medios: result.tenders, documentos: result.applied.length },
    });
    refreshPos();
    revalidatePath('/dashboard/treasury/cxc');
    revalidatePath('/dashboard/treasury/cashflow');
    return { success: true, data: result, message: 'Cobro registrado' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

/**
 * Deja constancia de que el cajero abrió el cajón SIN una venta. Se llama antes
 * del pulso: si no queda registrado, el cajón no se abre. Solo sobre su propio
 * turno abierto.
 */
/**
 * Deja en la bitácora que se descartó una venta cobrada sin conexión que este
 * equipo no pudo registrar (ADR 0022). Se pide desde el turno propio abierto:
 * borrar del equipo un cobro sin rastro sería sacar dinero de la caja sin boleta.
 */
export async function registerOfflineDiscardAction(shiftId: unknown, input: unknown): Promise<ActionResult<null>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    const parsed = offlineDiscardSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    if (typeof shiftId !== 'string' || !shiftId) return { success: false, error: 'Turno inválido' };

    const shift = await cashService.getOpenShiftForUser(session.companyId, session.id);
    if (!shift || shift.id !== shiftId) {
      return { success: false, error: 'Solo puedes descartar ventas sin conexión desde tu turno de caja abierto' };
    }
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CashShift',
      entityId: shift.id,
      metadata: {
        evento: 'VENTA_SIN_CONEXION_DESCARTADA',
        clave: parsed.data.saleKey,
        turnoOriginal: parsed.data.originalShiftId,
        cobradaSinConexion: parsed.data.capturedAt,
        total: parsed.data.total,
        medioPago: parsed.data.methodLabel,
        problema: parsed.data.problem ?? null,
        caja: shift.cashRegister.name,
      },
    });
    return { success: true, data: null, message: 'Venta sin conexión descartada y registrada en la bitácora' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}

export async function registerDrawerOpenAction(shiftId: unknown, input: unknown): Promise<ActionResult<null>> {
  try {
    const session = await requireAuthWithPermission('pos:operate');
    const parsed = drawerOpenSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
    if (typeof shiftId !== 'string' || !shiftId) return { success: false, error: 'Turno inválido' };

    const shift = await cashService.getOpenShiftForUser(session.companyId, session.id);
    if (!shift || shift.id !== shiftId) {
      return { success: false, error: 'Solo puedes abrir el cajón desde tu turno de caja abierto' };
    }
    await createAuditLog({
      companyId: session.companyId,
      userId: session.id,
      userEmail: session.email,
      action: 'UPDATE',
      entity: 'CashShift',
      entityId: shift.id,
      metadata: { evento: 'APERTURA_CAJON_SIN_VENTA', motivo: parsed.data.reason, caja: shift.cashRegister.name },
    });
    return { success: true, data: null, message: 'Apertura de cajón registrada' };
  } catch (error) {
    return { success: false, error: toErrorMessage(error) };
  }
}
