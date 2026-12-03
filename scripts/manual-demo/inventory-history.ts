import { prisma } from '../../src/lib/prisma';
import { goodsReceiptCreateSchema, purchaseOrderCreateSchema } from '../../src/modules/purchases/schema';
import { createGoodsReceipt } from '../../src/modules/purchases/services/goods-receipt.service';
import { createPurchaseOrder, sendPurchaseOrder } from '../../src/modules/purchases/services/purchase-order.service';
import { salesDocumentCreateSchema } from '../../src/modules/sales/schema';
import { createSalesDocument } from '../../src/modules/sales/services/sales.service';
import { assignLiability, saveShrinkageSettings } from '../../src/modules/inventory/services/shrinkage.service';
import { categoryCreateSchema, productCreateSchema } from '../../src/modules/inventory/schema';
import { createCategory, createProduct } from '../../src/modules/inventory/services/products.service';
import { registerStockIn, registerStockOut } from '../../src/modules/inventory/services/stock.service';
import { seededRandom, type DemoContext } from './context';

const DAYS_OF_HISTORY = 56;

interface Template {
  weight: number;
  /** Líneas: SKU y rango de unidades. */
  lines: [sku: string, min: number, max: number][];
  /** Última vez (días atrás) en que esta plantilla todavía vende. */
  until?: number;
}

/** Cómo compra la gente: lo que va junto en la misma boleta (para «Canasta cruzada»). */
const TEMPLATES: Template[] = [
  { weight: 3, lines: [['VAS-12', 1, 2], ['TAP-12', 1, 2]] },
  { weight: 3, lines: [['CAF-500M', 1, 1], ['LEC-1000', 1, 2]] },
  { weight: 3, lines: [['CAF-1000', 1, 2]] },
  { weight: 2, lines: [['CAP-10', 1, 2]] },
  { weight: 1.2, lines: [['CAF-1000', 1, 1], ['LEC-1000', 1, 2]] },
  { weight: 1.5, lines: [['CAF-500M', 1, 1]] },
  // Productos que dejan de venderse: son los que muestra «Stock muerto».
  { weight: 1.2, lines: [['CAF-DES', 1, 2], ['CAF-500M', 1, 1]], until: 33 },
  { weight: 0.5, lines: [['PRE-FRA', 1, 1]], until: 41 },
];

const NEW_PRODUCTS = [
  { sku: 'CAF-DES', name: 'Café descafeinado 250 g', category: 'Café', netPrice: 5_900, minStock: 6, barcode: '7801234500103', enteredDaysAgo: 55, extra: 14, unitCost: 3_100 },
  { sku: 'PRE-FRA', name: 'Prensa francesa 600 ml', category: 'Accesorios', netPrice: 18_900, minStock: 4, barcode: '7801234500110', enteredDaysAgo: 70, extra: 9, unitCost: 9_500 },
  { sku: 'SET-NAV', name: 'Set de regalo navideño', category: 'Accesorios', netPrice: 24_900, minStock: 4, barcode: '7801234500127', enteredDaysAgo: 62, extra: 12, unitCost: 13_000 },
];

const PAYMENT_METHODS = ['EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA'];

/**
 * Ocho semanas de boletas con kardex coherente (entradas y salidas con su
 * fecha), más tres productos que dejaron de venderse. Alimenta «Retail en
 * vivo», «Stock muerto», «Mapa de calor», «Canasta cruzada», «Reposición
 * predictiva», «Data Analytics» y «Data Science».
 */
export async function stageSales(ctx: DemoContext): Promise<void> {
  const { companyId, centralId } = ctx;
  if (await prisma.product.findFirst({ where: { companyId, sku: 'PRE-FRA' }, select: { id: true } })) {
    console.log('ya cargado');
    return;
  }
  const rand = seededRandom(20261203);

  // Productos nuevos (los que quedarán sin rotar).
  const categories = new Map((await prisma.category.findMany({ where: { companyId }, select: { id: true, name: true } })).map((c) => [c.name, c.id]));
  for (const p of NEW_PRODUCTS) {
    if (!categories.has(p.category)) {
      const created = await createCategory(companyId, categoryCreateSchema.parse({ name: p.category }));
      categories.set(p.category, created.id);
    }
    await createProduct(companyId, productCreateSchema.parse({ sku: p.sku, name: p.name, categoryId: categories.get(p.category), netPrice: p.netPrice, minStock: p.minStock, barcode: p.barcode, isTrackable: true }));
  }

  const products = await prisma.product.findMany({ where: { companyId, isTrackable: true }, select: { id: true, sku: true, name: true, netPrice: true, costPricePMP: true } });
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const consumer = await prisma.contact.findFirstOrThrow({ where: { companyId, razonSocial: 'Consumidor Final' }, select: { id: true } });

  // 1) Plan de ventas: por día, boletas con sus líneas.
  type Line = { sku: string; quantity: number };
  const plan: { daysAgo: number; hour: number; lines: Line[]; payment: string }[] = [];
  const totalWeight = TEMPLATES.reduce((sum, t) => sum + t.weight, 0);
  for (let daysAgo = DAYS_OF_HISTORY; daysAgo >= 1; daysAgo -= 1) {
    const weekday = ctx.at(daysAgo).getUTCDay(); // 0 = domingo
    const base = weekday === 0 ? 7 : weekday === 6 ? 15 : 11;
    const boletas = base + Math.floor(rand() * 4) - 1;
    for (let i = 0; i < boletas; i += 1) {
      let pick = rand() * totalWeight;
      let template = TEMPLATES[0]!;
      for (const t of TEMPLATES) {
        pick -= t.weight;
        if (pick <= 0) {
          template = t;
          break;
        }
      }
      if (template.until !== undefined && daysAgo <= template.until) continue;
      plan.push({
        daysAgo,
        hour: 9 + Math.floor(rand() * 10),
        payment: PAYMENT_METHODS[Math.floor(rand() * PAYMENT_METHODS.length)]!,
        lines: template.lines.map(([sku, min, max]) => ({ sku, quantity: min + Math.floor(rand() * (max - min + 1)) })),
      });
    }
  }
  const totals = new Map<string, number>();
  for (const sale of plan) for (const line of sale.lines) totals.set(line.sku, (totals.get(line.sku) ?? 0) + line.quantity);

  // 2) Entradas con su fecha. Cuestan lo mismo que el PMP vigente, así no lo mueven.
  const backdate = (id: string, when: Date) => prisma.inventoryMovement.update({ where: { id }, data: { createdAt: when } });
  for (const [sku, sold] of totals) {
    const product = bySku.get(sku)!;
    const fresh = NEW_PRODUCTS.find((p) => p.sku === sku);
    const quantity = fresh ? sold + fresh.extra : sold;
    const movement = await registerStockIn(companyId, {
      productId: product.id,
      warehouseId: centralId,
      type: 'PURCHASE_IN',
      quantity,
      unitCost: fresh ? fresh.unitCost : product.costPricePMP || 1,
      reference: 'Compra inicial (historial de demostración)',
    });
    await backdate(movement.id, ctx.at(fresh ? fresh.enteredDaysAgo : DAYS_OF_HISTORY + 14, 9));
  }
  const setNav = bySku.get('SET-NAV')!;
  const setNavMovement = await registerStockIn(companyId, { productId: setNav.id, warehouseId: centralId, type: 'PURCHASE_IN', quantity: 12, unitCost: 13_000, reference: 'Compra de temporada' });
  await backdate(setNavMovement.id, ctx.at(62, 9));

  // 3) Salidas por venta (una por producto y día, como las agrega el kardex) y sus boletas.
  const folioStart = ((await prisma.salesDocument.aggregate({ where: { companyId, dteType: 'BOLETA_39' }, _max: { folio: true } }))._max.folio ?? 0) + 1000;
  let folio = folioStart;
  const days = [...new Set(plan.map((p) => p.daysAgo))].sort((a, b) => b - a);
  for (const daysAgo of days) {
    const daySales = plan.filter((p) => p.daysAgo === daysAgo);
    const perProduct = new Map<string, number>();
    for (const sale of daySales) for (const line of sale.lines) perProduct.set(line.sku, (perProduct.get(line.sku) ?? 0) + line.quantity);
    for (const [sku, quantity] of perProduct) {
      const out = await registerStockOut(companyId, { productId: bySku.get(sku)!.id, warehouseId: centralId, type: 'SALE_OUT', quantity, reference: 'Ventas del día (historial de demostración)' });
      await backdate(out.id, ctx.at(daysAgo, 12));
    }
    for (const sale of daySales) {
      const items = sale.lines.map((line) => {
        const product = bySku.get(line.sku)!;
        const subtotal = product.netPrice * line.quantity;
        const iva = Math.round(subtotal * 0.19);
        return { companyId, productId: product.id, sku: product.sku, description: product.name, quantity: line.quantity, unitPrice: product.netPrice, subtotal, iva, total: subtotal + iva };
      });
      const net = items.reduce((sum, i) => sum + i.subtotal, 0);
      const ivaAmount = items.reduce((sum, i) => sum + i.iva, 0);
      await prisma.salesDocument.create({
        data: {
          companyId,
          contactId: consumer.id,
          warehouseId: centralId,
          dteType: 'BOLETA_39',
          folio: folio++,
          status: 'ISSUED',
          issueDate: ctx.at(sale.daysAgo, sale.hour),
          paymentMethod: sale.payment,
          netAmount: net,
          ivaAmount,
          totalAmount: net + ivaAmount,
          paidAmount: net + ivaAmount,
          paymentStatus: 'PAID',
          sellerId: ctx.userId,
          items: { create: items },
        },
      });
    }
  }
  console.log(`${plan.length} boletas en ${days.length} días; ${[...totals].map(([sku, n]) => `${sku}:${n}`).join(' ')}`);
}

/** Pérdidas con su motivo y quién responde: alimenta «Mermas y responsables». */
export async function stageShrinkage(ctx: DemoContext): Promise<void> {
  const { companyId, centralId } = ctx;
  if (await prisma.shrinkageSettings.findUnique({ where: { companyId } })) {
    console.log('ya cargado');
    return;
  }
  await saveShrinkageSettings(companyId, {
    defaults: { EXPIRED: 'SUPPLIER', DAMAGED: 'SUPPLIER', SHRINKAGE: 'STORE', TASTING: 'STORE', INTERNAL_USE: 'STORE', LOST: 'STORE' },
    expiryAlerts: true,
    expiryAlertDays: 7,
  });
  const products = new Map((await prisma.product.findMany({ where: { companyId }, select: { id: true, sku: true } })).map((p) => [p.sku, p.id]));
  const contacts = new Map((await prisma.contact.findMany({ where: { companyId }, select: { id: true, razonSocial: true } })).map((c) => [c.razonSocial, c.id]));
  const lacteos = contacts.get('Lácteos Valle Verde Limitada')!;
  const tostaduria = contacts.get('Tostaduría Andina SpA')!;

  const losses: { sku: string; quantity: number; reason: string; daysAgo: number; notes: string; party?: 'STORE' | 'SUPPLIER'; supplierId?: string }[] = [
    { sku: 'LEC-1000', quantity: 4, reason: 'EXPIRED', daysAgo: 3, notes: 'Lote vencido en refrigerador', party: 'SUPPLIER', supplierId: lacteos },
    { sku: 'CAP-10', quantity: 2, reason: 'DAMAGED', daysAgo: 5, notes: 'Cajas aplastadas en el despacho', party: 'SUPPLIER', supplierId: tostaduria },
    { sku: 'VAS-12', quantity: 3, reason: 'SHRINKAGE', daysAgo: 8, notes: 'Paquetes abiertos en el mesón', party: 'STORE' },
    { sku: 'CAF-500M', quantity: 2, reason: 'TASTING', daysAgo: 10, notes: 'Degustación en la sala de ventas', party: 'STORE' },
    { sku: 'TAZ-CER', quantity: 1, reason: 'DAMAGED', daysAgo: 12, notes: 'Se cayó al reponer' },
    { sku: 'FIL-100', quantity: 2, reason: 'LOST', daysAgo: 16, notes: 'No aparecen en la última revisión' },
    { sku: 'MOL-MAN', quantity: 1, reason: 'LOST', daysAgo: 20, notes: 'Faltante detectado al cerrar', party: 'STORE' },
    { sku: 'CAF-1000', quantity: 1, reason: 'INTERNAL_USE', daysAgo: 2, notes: 'Café para la oficina' },
  ];
  const actor = { id: ctx.userId, name: ctx.userName };
  for (const loss of losses) {
    const movement = await registerStockOut(companyId, {
      productId: products.get(loss.sku)!,
      warehouseId: centralId,
      type: 'ADJUSTMENT_OUT',
      quantity: loss.quantity,
      reasonCode: loss.reason,
      userId: ctx.userId,
      notes: loss.notes,
    });
    await prisma.inventoryMovement.update({ where: { id: movement.id }, data: { createdAt: ctx.at(loss.daysAgo, 17) } });
    if (loss.party) await assignLiability(companyId, actor, { movementId: movement.id, party: loss.party, supplierId: loss.supplierId });
  }
  console.log(`${losses.length} pérdidas`);
}

/** Lotes con vencimiento y series con garantía, vendidos a clientes: alimenta «Trazabilidad» y «Retiro de lote». */
export async function stageLots(ctx: DemoContext): Promise<void> {
  const { companyId, centralId } = ctx;
  if (await prisma.shrinkageLiability.findFirst({ where: { companyId, movement: { notes: 'Lote L2611-A vencido' } }, select: { id: true } })) {
    console.log('ya cargado');
    return;
  }
  const insumos = await prisma.category.findFirstOrThrow({ where: { companyId, name: 'Insumos' }, select: { id: true } });
  const accesorios = await prisma.category.findFirstOrThrow({ where: { companyId, name: 'Accesorios' }, select: { id: true } });
  const contacts = new Map((await prisma.contact.findMany({ where: { companyId }, select: { id: true, razonSocial: true } })).map((c) => [c.razonSocial, c.id]));
  const lacteos = contacts.get('Lácteos Valle Verde Limitada')!;
  const tostaduria = contacts.get('Tostaduría Andina SpA')!;
  const cordillera = contacts.get('Hotel Cordillera SpA')!;
  const costaAzul = contacts.get('Restaurante Costa Azul Limitada')!;

  const milk = (await prisma.product.findFirst({ where: { companyId, sku: 'LEC-ALM' } })) ?? (await createProduct(companyId, productCreateSchema.parse({ sku: 'LEC-ALM', name: 'Leche de almendra 1 L', categoryId: insumos.id, netPrice: 2_290, minStock: 12, barcode: '7801234500134', tracksLots: true, isTrackable: true })));
  const grinder = (await prisma.product.findFirst({ where: { companyId, sku: 'MOL-ELE' } })) ?? (await createProduct(
    companyId,
    productCreateSchema.parse({ sku: 'MOL-ELE', name: 'Molinillo eléctrico', categoryId: accesorios.id, netPrice: 54_900, minStock: 2, barcode: '7801234500141', tracksSerials: true, warrantyMonths: 12, isTrackable: true })
  ));

  // Compra → orden enviada → recepción con lote y series: el flujo real de Compras.
  const receive = async (contactId: string, lines: { productId: string; description: string; quantity: number; unitCost: number; lotNumber?: string; expiryDate?: string; serialsText?: string }[], notes: string) => {
    const order = await createPurchaseOrder(
      companyId,
      purchaseOrderCreateSchema.parse({ contactId, expectedDate: ctx.isoDay(-10), notes, items: lines.map((l) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unitCost: l.unitCost })) })
    );
    await sendPurchaseOrder(companyId, order.id);
    const items = await prisma.purchaseOrderItem.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
    // Las líneas de la orden salen en el orden en que se crearon.
    const byCreation = lines.map((l, i) => ({ line: l, item: items.find((it) => it.description === l.description && it.quantity === l.quantity && it.unitCost === l.unitCost && !usedItems.has(it.id)) ?? items[i]! }));
    for (const { item } of byCreation) usedItems.add(item.id);
    await createGoodsReceipt(
      companyId,
      goodsReceiptCreateSchema.parse({ orderId: order.id, warehouseId: centralId, notes, items: byCreation.map(({ line, item }) => ({ orderItemId: item.id, quantity: line.quantity, lotNumber: line.lotNumber, expiryDate: line.expiryDate, serialsText: line.serialsText })) })
    );
  };
  const usedItems = new Set<string>();
  const serials = Array.from({ length: 6 }, (_, i) => `ME-24-${String(101 + i).padStart(4, '0')}`);
  await receive(
    lacteos,
    [
      { productId: milk.id, description: `${milk.name} (lote A)`, quantity: 24, unitCost: 1_100, lotNumber: 'L2611-A', expiryDate: ctx.isoDay(-2) },
      { productId: milk.id, description: `${milk.name} (lote B)`, quantity: 36, unitCost: 1_100, lotNumber: 'L2611-B', expiryDate: ctx.isoDay(12) },
      { productId: milk.id, description: `${milk.name} (lote C)`, quantity: 60, unitCost: 1_100, lotNumber: 'L2612-C', expiryDate: ctx.isoDay(96) },
    ],
    'Despacho semanal de lácteos'
  );
  await receive(tostaduria, [{ productId: grinder.id, description: grinder.name, quantity: serials.length, unitCost: 31_000, serialsText: serials.join('\n') }], 'Molinillos eléctricos');
  // Una orden enviada que todavía no llega: aparece «en camino» en la trazabilidad.
  const pending = await createPurchaseOrder(companyId, purchaseOrderCreateSchema.parse({ contactId: lacteos, expectedDate: ctx.isoDay(6), items: [{ productId: milk.id, description: milk.name, quantity: 48, unitCost: 1_100 }] }));
  await sendPurchaseOrder(companyId, pending.id);

  const sale = (contactId: string, lines: { productId: string; sku: string; description: string; quantity: number; unitPrice: number; serials?: string[] }[], dueOffset: number) =>
    createSalesDocument(
      companyId,
      salesDocumentCreateSchema.parse({ contactId, warehouseId: centralId, dteType: 'FACTURA_33', paymentMethod: 'CREDITO_30', dueDate: ctx.isoDay(dueOffset), sellerId: ctx.userId, items: lines }),
      'ISSUED'
    );
  await sale(cordillera, [{ productId: milk.id, sku: milk.sku, description: milk.name, quantity: 18, unitPrice: 2_290 }, { productId: grinder.id, sku: grinder.sku, description: grinder.name, quantity: 2, unitPrice: 54_900, serials: serials.slice(0, 2) }], 25);
  await sale(costaAzul, [{ productId: milk.id, sku: milk.sku, description: milk.name, quantity: 12, unitPrice: 2_290 }], 28);

  // El lote vencido que se bota: queda como pérdida con quien responde.
  const loss = await registerStockOut(companyId, { productId: milk.id, warehouseId: centralId, type: 'ADJUSTMENT_OUT', quantity: 6, reasonCode: 'EXPIRED', userId: ctx.userId, notes: 'Lote L2611-A vencido' });
  await assignLiability(companyId, { id: ctx.userId, name: ctx.userName }, { movementId: loss.id, party: 'SUPPLIER', supplierId: lacteos });
  console.log(`Productos con lotes (${milk.sku}) y series (${grinder.sku}) cargados`);
}
