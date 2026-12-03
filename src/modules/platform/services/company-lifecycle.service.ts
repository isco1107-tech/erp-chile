import 'server-only';

import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/auth/audit';
import { captureException } from '@/lib/observability';
import { releasePendingDeletion } from '@/lib/company-lifecycle';

/**
 * Mantenimiento diario del ciclo de vida de las empresas (cron `/api/platform/lifecycle/cron`).
 * Cada paso es idempotente y acotado: si el cron corre dos veces, o se corta a la mitad, la
 * siguiente pasada termina lo que faltó sin repetir nada. Un paso que falla no frena a los demás.
 */

const BATCH = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Sesiones cerradas o vencidas se guardan 90 días (sirven para explicar "¿por qué me sacó?"). */
export const SESSION_RETENTION_DAYS = 90;
/** Enlaces de recuperación usados o vencidos: 30 días. */
export const RESET_TOKEN_RETENTION_DAYS = 30;
/** Invitaciones vencidas sin aceptar: 90 días (después se invita de nuevo). */
export const INVITATION_RETENTION_DAYS = 90;
const QUIEN = 'sistema (ciclo de vida)';

export interface LifecycleRun {
  trialsSuspended: number;
  deletionRequestsExpired: number;
  pendingDeletionsReleased: number;
  sessionsPurged: number;
  resetTokensPurged: number;
  invitationsPurged: number;
  invitationTokensCleared: number;
  failures: string[];
}

/** Pruebas vencidas → SUSPENDED (conserva `trialEndsAt`: así `prueba.extender` sabe que fue por vencimiento). */
async function suspendExpiredTrials(now: Date): Promise<number> {
  const expired = await prisma.company.findMany({
    where: { status: 'TRIAL', trialEndsAt: { lte: now } },
    select: { id: true, trialEndsAt: true },
    take: BATCH,
  });
  let suspended = 0;
  for (const company of expired) {
    // Condicional: si entretanto la Supersuite la activó o extendió la prueba, no se toca.
    const moved = await prisma.company.updateMany({ where: { id: company.id, status: 'TRIAL', trialEndsAt: { lte: now } }, data: { status: 'SUSPENDED' } });
    if (moved.count === 0) continue;
    suspended += 1;
    await createAuditLog({
      companyId: company.id,
      userEmail: QUIEN,
      action: 'UPDATE',
      entity: 'Company',
      entityId: company.id,
      metadata: { origen: QUIEN, status: 'SUSPENDED', motivo: 'venció el período de prueba', pruebaHasta: company.trialEndsAt?.toISOString() ?? null },
    });
  }
  return suspended;
}

/** Solicitudes de eliminar cuya ventana para confirmar ya pasó: se cancelan (hay que pedirlas de nuevo). */
async function expireDeletionRequests(now: Date): Promise<number> {
  const expired = await prisma.companyErasureRequest.updateMany({
    where: { kind: 'DELETE', status: 'PENDING', expiresAt: { lte: now } },
    data: { status: 'CANCELLED', finishedAt: now, result: { motivo: 'venció la ventana para confirmar' } },
  });
  return expired.count;
}

/** Empresas marcadas "por eliminar" que ya no tienen una solicitud viva: vuelven a SUSPENDED. */
async function releaseOrphanPendingDeletions(): Promise<number> {
  const marked = await prisma.company.findMany({
    where: { OR: [{ status: 'PENDING_DELETION' }, { deletionScheduledAt: { not: null } }] },
    select: { id: true },
    take: BATCH,
  });
  if (marked.length === 0) return 0;
  // CompanyErasureRequest no tiene llave foránea a Company (sobrevive a la empresa): se cruza a mano.
  const live = await prisma.companyErasureRequest.findMany({
    where: { companyId: { in: marked.map((c) => c.id) }, kind: 'DELETE', status: { in: ['PENDING', 'RUNNING'] } },
    select: { companyId: true },
  });
  const withLiveRequest = new Set(live.map((r) => r.companyId));
  let released = 0;
  for (const company of marked) {
    if (withLiveRequest.has(company.id)) continue;
    if (await releasePendingDeletion(prisma, company.id)) released += 1;
  }
  return released;
}

async function purgeHousekeeping(now: Date): Promise<Pick<LifecycleRun, 'sessionsPurged' | 'resetTokensPurged' | 'invitationsPurged' | 'invitationTokensCleared'>> {
  const sessionsBefore = new Date(now.getTime() - SESSION_RETENTION_DAYS * DAY_MS);
  const sessions = await prisma.userSession.deleteMany({
    where: { OR: [{ revokedAt: { lt: sessionsBefore } }, { revokedAt: null, expiresAt: { lt: sessionsBefore } }] },
  });
  const resetBefore = new Date(now.getTime() - RESET_TOKEN_RETENTION_DAYS * DAY_MS);
  const resetTokens = await prisma.passwordResetToken.deleteMany({
    where: { OR: [{ usedAt: { lt: resetBefore } }, { expiresAt: { lt: resetBefore } }] },
  });
  const invitationsBefore = new Date(now.getTime() - INVITATION_RETENTION_DAYS * DAY_MS);
  const invitations = await prisma.invitation.deleteMany({ where: { acceptedAt: null, expiresAt: { lt: invitationsBefore } } });
  // Un enlace vencido no sirve: su token (en claro heredado o cifrado) no tiene por qué seguir guardado.
  const cleared = await prisma.invitation.updateMany({
    where: { expiresAt: { lt: now }, OR: [{ token: { not: null } }, { tokenEncrypted: { not: null } }] },
    data: { token: null, tokenEncrypted: null },
  });
  return { sessionsPurged: sessions.count, resetTokensPurged: resetTokens.count, invitationsPurged: invitations.count, invitationTokensCleared: cleared.count };
}

export async function runCompanyLifecycle(now: Date = new Date()): Promise<LifecycleRun> {
  const run: LifecycleRun = {
    trialsSuspended: 0,
    deletionRequestsExpired: 0,
    pendingDeletionsReleased: 0,
    sessionsPurged: 0,
    resetTokensPurged: 0,
    invitationsPurged: 0,
    invitationTokensCleared: 0,
    failures: [],
  };
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (error) {
      run.failures.push(name);
      captureException(error, { module: 'platform', extra: { step: `lifecycle.${name}` } });
    }
  };
  await step('trials', async () => {
    run.trialsSuspended = await suspendExpiredTrials(now);
  });
  await step('deletionRequests', async () => {
    run.deletionRequestsExpired = await expireDeletionRequests(now);
  });
  await step('pendingDeletions', async () => {
    run.pendingDeletionsReleased = await releaseOrphanPendingDeletions();
  });
  await step('housekeeping', async () => {
    Object.assign(run, await purgeHousekeeping(now));
  });
  return run;
}
