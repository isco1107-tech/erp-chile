/**
 * Ciclo de vida de una empresa (tenant), en un solo lugar.
 *
 *   alta (orden empresa.crear, idempotente por `provisioningKey`)
 *     → TRIAL (con `trialEndsAt`) | ACTIVE
 *     → SUSPENDED (cuenta.suspender, o la prueba venció: cron de ciclo de vida)
 *     → PENDING_DELETION (empresa.eliminar.solicitar sobre una suspendida; `deletionScheduledAt`)
 *     → borrada (empresa.eliminar.confirmar: la fila deja de existir, queda la huella en PlatformAuditLog)
 *
 * PENDING_DELETION vuelve a SUSPENDED si la solicitud se cancela, se agota o vence, y
 * `cuenta.reactivar` la devuelve a ACTIVE (cancelando la solicitud). Solo ACTIVE y TRIAL
 * operan (`isOperationalTenant`); todo lo demás deja a sus usuarios afuera.
 *
 * Funciones puras (sin base) para que las pruebas cubran las transiciones; las que tocan
 * la base reciben el cliente o la transacción como parámetro.
 */
import type { Prisma, TenantStatus } from '@prisma/client';

/** Estados en los que la empresa NO opera y, por eso, se puede pedir eliminarla. */
export const DELETABLE_STATUSES: readonly TenantStatus[] = ['SUSPENDED', 'CANCELLED', 'PENDING_DELETION'];

export function canRequestDeletion(status: TenantStatus): boolean {
  return DELETABLE_STATUSES.includes(status);
}

/** ¿La prueba de esta empresa ya venció? Solo aplica a TRIAL con fecha; sin fecha la prueba no vence sola. */
export function trialExpired(company: { status: TenantStatus; trialEndsAt: Date | null }, now: Date): boolean {
  return company.status === 'TRIAL' && company.trialEndsAt !== null && company.trialEndsAt.getTime() <= now.getTime();
}

/** Estado al que pasa una empresa cuando se pide eliminarla. Una CANCELLED se queda como está (solo se agenda). */
export function statusOnDeletionRequest(status: TenantStatus): TenantStatus {
  return status === 'SUSPENDED' ? 'PENDING_DELETION' : status;
}

type CompanyWriter = { company: { updateMany(args: Prisma.CompanyUpdateManyArgs): Promise<Prisma.BatchPayload> } };

/**
 * Agenda la eliminación: SUSPENDED → PENDING_DELETION (CANCELLED se queda) y guarda la fecha
 * desde la que se puede confirmar. Solo toca una empresa que no opera.
 */
export async function markPendingDeletion(db: CompanyWriter, companyId: string, scheduledAt: Date): Promise<void> {
  await db.company.updateMany({ where: { id: companyId, status: 'SUSPENDED' }, data: { status: 'PENDING_DELETION', deletionScheduledAt: scheduledAt } });
  await db.company.updateMany({ where: { id: companyId, status: 'CANCELLED' }, data: { deletionScheduledAt: scheduledAt } });
}

/**
 * Deshace el agendamiento cuando la solicitud se cancela, se agota o vence: la empresa vuelve a
 * SUSPENDED (sigue sin operar: reactivarla es una orden aparte). Devuelve si cambió algo.
 */
export async function releasePendingDeletion(db: CompanyWriter, companyId: string): Promise<boolean> {
  const moved = await db.company.updateMany({ where: { id: companyId, status: 'PENDING_DELETION' }, data: { status: 'SUSPENDED', deletionScheduledAt: null } });
  const cleared = await db.company.updateMany({ where: { id: companyId, deletionScheduledAt: { not: null } }, data: { deletionScheduledAt: null } });
  return moved.count > 0 || cleared.count > 0;
}

/** Fecha de fin de prueba a partir de días (1–365). Fin del día UTC para que "7 días" no venza a media mañana. */
export function trialEndFromDays(days: number, now: Date): Date {
  const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  end.setUTCHours(23, 59, 59, 999);
  return end;
}
