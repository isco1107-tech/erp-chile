import 'server-only';

import type { DteType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { formatCurrency } from '@/lib/chile/tax';
import type { CompanyFeatureFlags } from '@/lib/auth/modules';
import { WASTE_REASON_LABELS, type WasteReason } from '@/lib/warehouse-mobile/modes';
import { agentDataScope } from '../constants';
import { buildInventoryBriefing } from '../roles/coo';
import { formatFinancialSnapshotForPrompt, getFinancialSnapshot } from '../services/business-metrics.service';
import { BOARD_CHAIR, type BoardMember } from './core';

/**
 * Antecedentes de cada gerente del Directorio IA, con datos REALES de la
 * empresa y solo de sus módulos activos. Se arman una vez al convocar y se
 * guardan en la sesión: todos discuten sobre las mismas cifras y el acta
 * queda trazable. Nunca llevan datos personales: los deudores van sin nombre
 * y no se nombran clientes.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30;
const SALES_TYPES: DteType[] = ['FACTURA_33', 'FACTURA_EXENTA_34', 'BOLETA_39', 'BOLETA_EXENTA_41', 'NOTA_DEBITO_56'];
const TOP_PRODUCTS = 5;

async function financeBriefing(companyId: string, features: CompanyFeatureFlags): Promise<string> {
  const scope = agentDataScope(features);
  const snapshot = await getFinancialSnapshot(companyId);
  // Sin nombres de deudores: al directorio le basta la concentración.
  const lines = [formatFinancialSnapshotForPrompt({ ...snapshot, topDebtors: [] }, scope)];
  if (scope.treasury && snapshot.topDebtors.length > 0) {
    lines.push(`Los ${snapshot.topDebtors.length} principales deudores concentran el ${snapshot.receivablesConcentrationPercent.toFixed(1)}% de las cuentas por cobrar.`);
  }
  return lines.join('\n');
}

async function operationsBriefing(companyId: string, features: CompanyFeatureFlags, now: Date): Promise<string> {
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const [inventory, waste] = await Promise.all([
    buildInventoryBriefing(companyId, features),
    prisma.inventoryMovement.groupBy({
      by: ['reasonCode'],
      where: { companyId, type: 'ADJUSTMENT_OUT', createdAt: { gte: since } },
      _sum: { totalCost: true },
      _count: { _all: true },
    }),
  ]);
  const lines = [inventory?.summary ?? 'Sin productos bajo el mínimo, con sobre-stock ni sin rotación en los últimos 30 días.'];
  const count = waste.reduce((sum, row) => sum + row._count._all, 0);
  if (count > 0) {
    const cost = waste.reduce((sum, row) => sum + (row._sum.totalCost ?? 0), 0);
    const byReason = [...waste]
      .sort((a, b) => (b._sum.totalCost ?? 0) - (a._sum.totalCost ?? 0))
      .slice(0, 4)
      .map((row) => {
        const label = row.reasonCode && row.reasonCode in WASTE_REASON_LABELS ? WASTE_REASON_LABELS[row.reasonCode as WasteReason] : 'Sin motivo';
        return `${label}: ${row._count._all}${features.hasPmpCosting ? ` (${formatCurrency(row._sum.totalCost ?? 0)})` : ''}`;
      });
    lines.push(`Salidas por merma o ajuste en los últimos ${WINDOW_DAYS} días: ${count} movimiento(s)${features.hasPmpCosting ? ` por ${formatCurrency(cost)} a costo PMP` : ''}. Por motivo: ${byReason.join('; ')}.`);
  } else {
    lines.push(`Sin salidas por merma o ajuste registradas en los últimos ${WINDOW_DAYS} días.`);
  }
  return lines.join('\n');
}

async function logisticsBriefing(companyId: string, features: CompanyFeatureFlags, now: Date): Promise<string> {
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const [warehouses, transfers, criticalByWarehouse] = await Promise.all([
    prisma.warehouse.findMany({ where: { companyId }, select: { id: true, name: true } }),
    prisma.inventoryMovement.count({ where: { companyId, type: 'TRANSFER', createdAt: { gte: since } } }),
    prisma.$queryRaw<{ warehouseId: string; critical: bigint }[]>`
      SELECT s."warehouseId", COUNT(*)::bigint AS critical
      FROM "Stock" s JOIN "Product" p ON p.id = s."productId" AND p."companyId" = s."companyId"
      WHERE s."companyId" = ${companyId} AND p."isTrackable" = true AND p."minStock" > 0 AND s.quantity <= p."minStock"
      GROUP BY s."warehouseId"`,
  ]);
  const names = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse.name]));
  const lines = [`Bodegas o locales: ${warehouses.length}.`];
  const critical = criticalByWarehouse.filter((row) => Number(row.critical) > 0).sort((a, b) => Number(b.critical) - Number(a.critical));
  if (critical.length > 0) {
    lines.push(`Productos bajo el mínimo por bodega: ${critical.slice(0, 5).map((row) => `${names.get(row.warehouseId) ?? 'Bodega'} ${Number(row.critical)}`).join('; ')}.`);
  }
  lines.push(`Movimientos de traspaso entre bodegas en los últimos ${WINDOW_DAYS} días: ${transfers}.`);

  if (!features.hasPurchases) {
    lines.push('La empresa no usa el módulo de Compras: no hay órdenes de compra ni recepciones que analizar.');
    return lines.join('\n');
  }
  const [open, receipts] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where: { companyId, status: { in: ['SENT', 'PARTIALLY_RECEIVED'] } },
      select: { expectedDate: true, status: true, items: { select: { quantity: true, receivedQuantity: true, unitCost: true } } },
    }),
    prisma.goodsReceipt.findMany({
      where: { companyId, status: 'CONFIRMED', receivedAt: { gte: new Date(now.getTime() - 90 * DAY_MS) } },
      select: { receivedAt: true, order: { select: { expectedDate: true } } },
    }),
  ]);
  const pendingValue = open.reduce(
    (sum, order) => sum + order.items.reduce((acc, item) => acc + Math.max(0, item.quantity - item.receivedQuantity) * item.unitCost, 0),
    0,
  );
  const overdue = open.filter((order) => order.expectedDate && order.expectedDate < now).length;
  lines.push(
    `Órdenes de compra abiertas: ${open.length} (${open.filter((order) => order.status === 'PARTIALLY_RECEIVED').length} recibidas en parte), por recibir ${formatCurrency(Math.round(pendingValue))} neto; ${overdue} pasaron su fecha esperada.`,
  );
  const withDate = receipts.filter((receipt) => receipt.order.expectedDate);
  if (withDate.length > 0) {
    const late = withDate.filter((receipt) => receipt.receivedAt.getTime() > receipt.order.expectedDate!.getTime() + DAY_MS);
    const avgDelay = late.length > 0 ? late.reduce((sum, receipt) => sum + (receipt.receivedAt.getTime() - receipt.order.expectedDate!.getTime()) / DAY_MS, 0) / late.length : 0;
    lines.push(
      `Recepciones de los últimos 90 días con fecha esperada: ${withDate.length}; llegaron atrasadas ${late.length}${late.length > 0 ? ` (en promedio ${avgDelay.toFixed(1)} días tarde)` : ''}.`,
    );
  } else {
    lines.push('Sin recepciones con fecha esperada en los últimos 90 días: no se puede medir el cumplimiento de los proveedores.');
  }
  return lines.join('\n');
}

async function salesBriefing(companyId: string, features: CompanyFeatureFlags, now: Date): Promise<string> {
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const before = new Date(now.getTime() - 2 * WINDOW_DAYS * DAY_MS);
  const window = (from: Date, to: Date) => ({ companyId, status: 'ISSUED' as const, dteType: { in: SALES_TYPES }, issueDate: { gte: from, lt: to } });
  const [current, previous, pos, top] = await Promise.all([
    prisma.salesDocument.aggregate({ where: window(since, now), _sum: { netAmount: true, exemptAmount: true, totalAmount: true }, _count: { _all: true } }),
    prisma.salesDocument.aggregate({ where: window(before, since), _sum: { netAmount: true, exemptAmount: true }, _count: { _all: true } }),
    features.hasPos
      ? prisma.salesDocument.aggregate({ where: { ...window(since, now), cashShiftId: { not: null } }, _sum: { totalAmount: true }, _count: { _all: true } })
      : Promise.resolve(null),
    prisma.salesDocumentItem.groupBy({
      by: ['productId'],
      where: { companyId, productId: { not: null }, document: window(since, now) },
      _sum: { subtotal: true, quantity: true },
      orderBy: { _sum: { subtotal: 'desc' } },
      take: TOP_PRODUCTS,
    }),
  ]);
  const revenue = (current._sum.netAmount ?? 0) + (current._sum.exemptAmount ?? 0);
  const prevRevenue = (previous._sum.netAmount ?? 0) + (previous._sum.exemptAmount ?? 0);
  const lines = [
    `Ventas de los últimos ${WINDOW_DAYS} días, sin descontar notas de crédito: ${current._count._all} documento(s), ${formatCurrency(revenue)} neto (los ${WINDOW_DAYS} días anteriores: ${previous._count._all} documento(s), ${formatCurrency(prevRevenue)}).`,
  ];
  if (prevRevenue > 0) lines.push(`Variación contra el período anterior: ${(((revenue - prevRevenue) / prevRevenue) * 100).toFixed(1)}%.`);
  if (current._count._all > 0) lines.push(`Ticket promedio (con IVA): ${formatCurrency(Math.round((current._sum.totalAmount ?? 0) / current._count._all))}.`);
  if (pos && pos._count._all > 0) {
    lines.push(`En caja (POS): ${pos._count._all} boleta(s) por ${formatCurrency(pos._sum.totalAmount ?? 0)} con IVA.`);
  }
  if (top.length > 0) {
    const products = await prisma.product.findMany({ where: { companyId, id: { in: top.map((row) => row.productId!) } }, select: { id: true, name: true, sku: true } });
    const byId = new Map(products.map((product) => [product.id, product]));
    lines.push(
      `Productos que más venden (neto, ${WINDOW_DAYS} días): ${top
        .map((row) => {
          const product = byId.get(row.productId!);
          return `${product ? `${product.sku} — ${product.name}` : 'Producto'} ${formatCurrency(row._sum.subtotal ?? 0)}`;
        })
        .join('; ')}.`,
    );
  }
  return lines.join('\n');
}

/**
 * Antecedentes de cada integrante. El gerente general recibe los de todos en
 * su turno de apertura (ver `buildTurnPrompt`), así que no lleva propios.
 */
export async function buildBoardBriefings(
  companyId: string,
  features: CompanyFeatureFlags,
  members: readonly BoardMember[],
  now = new Date(),
): Promise<Partial<Record<BoardMember, string>>> {
  const entries = await Promise.all(
    members.map(async (member): Promise<[BoardMember, string]> => {
      switch (member) {
        case 'FINANZAS':
          return [member, await financeBriefing(companyId, features)];
        case 'OPERACIONES':
          return [member, await operationsBriefing(companyId, features, now)];
        case 'LOGISTICA':
          return [member, await logisticsBriefing(companyId, features, now)];
        case 'COMERCIAL':
          return [member, await salesBriefing(companyId, features, now)];
        case BOARD_CHAIR:
        default:
          return [member, ''];
      }
    }),
  );
  return Object.fromEntries(entries.filter(([, text]) => text.length > 0));
}
