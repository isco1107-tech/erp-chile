import { prisma } from '@/lib/prisma';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import { calculateGrossPrice } from '@/lib/chile/tax';
import { captureException } from '@/lib/observability';
import { MAX_PENDING_SCHEDULES_PER_PRODUCT, pickScheduleToApply } from '@/lib/inventory/price-schedule';
import { getCompanyTaxRateBps } from '@/modules/sales/tax-rate';
import { recordPriceChangeTx } from './price-history.service';

export interface PriceScheduleRow {
  id: string;
  netPrice: number;
  effectiveAt: Date;
  status: 'PENDING' | 'APPLIED' | 'CANCELLED';
  createdByName: string | null;
  appliedAt: Date | null;
  cancelledAt: Date | null;
}

/** Pendientes (el más próximo primero) y los últimos aplicados o cancelados. */
export async function listPriceSchedules(companyId: string, productId: string): Promise<PriceScheduleRow[]> {
  const select = {
    id: true,
    netPrice: true,
    effectiveAt: true,
    status: true,
    appliedAt: true,
    cancelledAt: true,
    createdBy: { select: { name: true } },
  } as const;
  const [pending, done] = await Promise.all([
    prisma.productPriceSchedule.findMany({
      where: { companyId, productId, status: 'PENDING' },
      orderBy: { effectiveAt: 'asc' },
      select,
    }),
    prisma.productPriceSchedule.findMany({
      where: { companyId, productId, status: { not: 'PENDING' } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select,
    }),
  ]);
  return [...pending, ...done].map(({ createdBy, ...row }) => ({ ...row, createdByName: createdBy?.name ?? null }));
}

export async function createPriceSchedule(
  companyId: string,
  input: { productId: string; netPrice: number; effectiveAt: Date },
  userId: string
): Promise<{ id: string }> {
  const product = await prisma.product.findFirst({ where: { companyId, id: input.productId }, select: { id: true } });
  if (!product) throw new PriceScheduleError('Producto no encontrado');
  const pending = await prisma.productPriceSchedule.count({ where: { companyId, productId: product.id, status: 'PENDING' } });
  if (pending >= MAX_PENDING_SCHEDULES_PER_PRODUCT) {
    throw new PriceScheduleError(`Este producto ya tiene ${MAX_PENDING_SCHEDULES_PER_PRODUCT} cambios programados`);
  }
  return prisma.productPriceSchedule.create({
    data: { companyId, productId: product.id, netPrice: input.netPrice, effectiveAt: input.effectiveAt, createdById: userId },
    select: { id: true },
  });
}

/** Cancela un cambio que sigue pendiente. Devuelve false si ya no lo estaba. */
export async function cancelPriceSchedule(companyId: string, id: string): Promise<boolean> {
  const result = await prisma.productPriceSchedule.updateMany({
    where: { companyId, id, status: 'PENDING' },
    data: { status: 'CANCELLED', cancelledAt: new Date() },
  });
  return result.count === 1;
}

export class PriceScheduleError extends Error {}

/**
 * Aplica los cambios ya vencidos (cron diario). Cada producto va en su propia
 * transacción con su fila bloqueada, como una edición de la ficha: el bruto se
 * calcula con la tasa y la condición de exento vigentes hoy, y el cambio queda
 * en el historial con quien lo programó. Los pendientes se releen DENTRO de la
 * transacción, así que dos corridas a la vez no aplican dos veces lo mismo. Un
 * producto que falla no frena a los demás.
 */
export async function applyDuePriceSchedules(now: Date = new Date(), limit = 500): Promise<{ applied: number; superseded: number; failed: number }> {
  const due = await prisma.productPriceSchedule.findMany({
    where: { status: 'PENDING', effectiveAt: { lte: now } },
    select: { companyId: true, productId: true },
    distinct: ['companyId', 'productId'],
    orderBy: [{ companyId: 'asc' }, { productId: 'asc' }],
    take: limit,
  });
  const totals = { applied: 0, superseded: 0, failed: 0 };
  for (const { companyId, productId } of due) {
    try {
      const outcome = await applyForProduct(companyId, productId, now);
      totals.applied += outcome.applied;
      totals.superseded += outcome.superseded;
    } catch (error) {
      totals.failed += 1;
      captureException(error, { module: 'inventario', companyId, extra: { action: 'applyDuePriceSchedules', productId } });
    }
  }
  return totals;
}

async function applyForProduct(companyId: string, productId: string, now: Date): Promise<{ applied: number; superseded: number }> {
  const taxRateBps = await getCompanyTaxRateBps(companyId);
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE id = ${productId} AND "companyId" = ${companyId} FOR UPDATE`;
    if (locked.length !== 1) return { applied: 0, superseded: 0 };
    const pending = await tx.productPriceSchedule.findMany({
      where: { companyId, productId, status: 'PENDING', effectiveAt: { lte: now } },
      select: { id: true, netPrice: true, effectiveAt: true, createdAt: true, createdById: true },
    });
    const { apply, superseded } = pickScheduleToApply(pending);
    if (!apply) return { applied: 0, superseded: 0 };

    const current = await tx.product.findFirst({
      where: { companyId, id: productId },
      select: { netPrice: true, grossPrice: true, isExempt: true },
    });
    if (!current) return { applied: 0, superseded: 0 };
    const after = { netPrice: apply.netPrice, grossPrice: calculateGrossPrice(apply.netPrice, current.isExempt, taxRateBps) };
    await tx.product.updateMany({ where: { companyId, id: productId }, data: after });
    await recordPriceChangeTx(tx, {
      companyId,
      productId,
      before: { netPrice: current.netPrice, grossPrice: current.grossPrice },
      after,
      userId: apply.createdById,
    });
    const appliedAt = new Date();
    await tx.productPriceSchedule.updateMany({
      where: { companyId, id: apply.id, status: 'PENDING' },
      data: { status: 'APPLIED', appliedAt },
    });
    if (superseded.length > 0) {
      await tx.productPriceSchedule.updateMany({
        where: { companyId, id: { in: superseded.map((item) => item.id) }, status: 'PENDING' },
        data: { status: 'CANCELLED', cancelledAt: appliedAt },
      });
    }
    return { applied: 1, superseded: superseded.length };
  }, LOCKING_TX_OPTIONS);
}
