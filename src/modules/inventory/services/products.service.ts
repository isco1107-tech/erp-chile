import { getCompanyTaxRateBps } from '@/modules/sales/tax-rate';
import { prisma } from '@/lib/prisma';
import type { Category, Prisma, Product, ProductPackaging } from '@prisma/client';
import { calculateGrossPrice } from '@/lib/chile/tax';
import { scaleCodeKey } from '@/lib/pos/scale-label';
import { LOCKING_TX_OPTIONS } from '@/lib/prisma-tx';
import type { CategoryCreateInput, ProductCreateInput, ProductPackagingInput, ProductUpdateInput } from '../schema';
import { recordPriceChangeTx } from './price-history.service';

export type ProductWithStock = Product & { category: Category | null; totalStock: number };

export async function listProducts(
  companyId: string,
  options?: { query?: string; categoryId?: string; includeArchived?: boolean }
): Promise<ProductWithStock[]> {
  const where: Prisma.ProductWhereInput = { companyId };
  if (!options?.includeArchived) where.isActive = true;
  const trimmed = options?.query?.trim();
  if (trimmed) {
    const like: Prisma.StringFilter = { contains: trimmed, mode: 'insensitive' };
    where.OR = [{ sku: like }, { name: like }, { brand: like }, { barcode: trimmed }, { packagings: { some: { barcode: trimmed } } }];
  }
  if (options?.categoryId) where.categoryId = options.categoryId;

  const products = await prisma.product.findMany({
    where,
    include: { category: true, stocks: { select: { quantity: true } } },
    orderBy: { name: 'asc' },
    take: 300,
  });

  return products.map(({ stocks, ...product }) => ({
    ...product,
    totalStock: stocks.reduce((sum, s) => sum + s.quantity, 0),
  }));
}

/**
 * Fila de la tabla de `ProductsClient`: no necesita el `Product` completo, solo
 * lo que la tabla pinta más lo mínimo que `ProductForm` necesita para editar
 * directo desde la fila (sin pasar por `getProductAction`). Se deja fuera
 * `companyId`, `createdAt`, `updatedAt` y las colecciones de movimientos.
 */
export interface ProductListItem {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  category: { id: string; name: string } | null;
  unit: string;
  isTrackable: boolean;
  isExempt: boolean;
  netPrice: number;
  grossPrice: number;
  minStock: number;
  costPricePMP: number;
  totalStock: number;
  barcode: string | null;
  /** PLU de balanza (sin ceros a la izquierda); `null` = no se vende por balanza. */
  scaleCode: string | null;
  brand: string | null;
  imageUrl: string | null;
  tracksLots: boolean;
  tracksSerials: boolean;
  warrantyMonths: number | null;
  isActive: boolean;
  /** Seller dueño del producto (consignación); `null` = producto propio. */
  consignorId: string | null;
  /** Solo viene en el listado; al abrir un producto suelto basta `consignorId`. */
  consignor?: { id: string; name: string } | null;
  /** Comisión propia en puntos base; `null` = la del seller. */
  consignmentCommissionBps: number | null;
}

export interface ListProductsResult {
  items: ProductListItem[];
  total: number;
}

const PRODUCTS_DEFAULT_PAGE_SIZE = 25;

/**
 * Versión paginada server-side de `listProducts`, exclusiva para la tabla de
 * gestión (`ProductsClient`). `listProducts` (sin paginar, tope 300) se deja
 * intacta a propósito: la siguen usando varios selectores de producto
 * (`SalesDocumentForm`, `PurchaseDocumentForm`, `PurchaseOrderForm`,
 * `StockMovementForm`, `CommandMenu`, `InventoryClient`) que esperan el
 * arreglo completo, no `{ items, total }` — cambiarle el contrato habría roto
 * esas seis pantallas fuera del alcance de este cambio.
 */
export async function listProductsPage(
  companyId: string,
  options?: { query?: string; categoryId?: string; page?: number; pageSize?: number; includeArchived?: boolean }
): Promise<ListProductsResult> {
  const where: Prisma.ProductWhereInput = { companyId };
  if (!options?.includeArchived) where.isActive = true;
  const trimmed = options?.query?.trim();
  if (trimmed) {
    const like: Prisma.StringFilter = { contains: trimmed, mode: 'insensitive' };
    where.OR = [{ sku: like }, { name: like }, { brand: like }, { barcode: trimmed }, { packagings: { some: { barcode: trimmed } } }];
  }
  if (options?.categoryId) where.categoryId = options.categoryId;

  const page = options?.page && options.page > 0 ? options.page : 1;
  const pageSize = options?.pageSize && options.pageSize > 0 ? options.pageSize : PRODUCTS_DEFAULT_PAGE_SIZE;

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      select: {
        id: true,
        sku: true,
        name: true,
        description: true,
        categoryId: true,
        category: { select: { id: true, name: true } },
        unit: true,
        isTrackable: true,
        isExempt: true,
        netPrice: true,
        grossPrice: true,
        minStock: true,
        costPricePMP: true,
        barcode: true,
        scaleCode: true,
        brand: true,
        imageUrl: true,
        tracksLots: true,
        tracksSerials: true,
        warrantyMonths: true,
        isActive: true,
        consignorId: true,
        consignmentCommissionBps: true,
        consignor: { select: { id: true, razonSocial: true, nombreFantasia: true } },
        stocks: { select: { quantity: true } },
      },
      orderBy: { name: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);

  return {
    items: products.map(({ stocks, consignor, ...product }) => ({
      ...product,
      consignor: consignor ? { id: consignor.id, name: consignor.nombreFantasia?.trim() || consignor.razonSocial } : null,
      totalStock: stocks.reduce((sum, s) => sum + s.quantity, 0),
    })),
    total,
  };
}

export async function getProduct(companyId: string, id: string): Promise<ProductWithStock | null> {
  const product = await prisma.product.findFirst({
    where: { companyId, id },
    include: { category: true, stocks: { select: { quantity: true } } },
  });
  if (!product) return null;
  const { stocks, ...rest } = product;
  return { ...rest, totalStock: stocks.reduce((sum, s) => sum + s.quantity, 0) };
}

/**
 * `Product.categoryId` no tiene una FK compuesta con `companyId`, así que Prisma
 * por sí solo acepta enlazar la categoría de otra empresa. Como el id llega
 * desde el cliente, la pertenencia al tenant se comprueba explícitamente: sin
 * esto, el nombre de una categoría ajena aparecía en listados y en el Excel.
 */
async function assertCategoryBelongsToCompany(companyId: string, categoryId: string): Promise<void> {
  const category = await prisma.category.findFirst({ where: { id: categoryId, companyId } });
  if (!category) throw new Error('Categoría no encontrada');
}

/** El dueño de un producto en consignación debe ser un seller de la misma empresa (el id llega del cliente). */
async function assertConsignorInCompany(db: Pick<Prisma.TransactionClient, 'contact'>, companyId: string, consignorId: string): Promise<void> {
  const seller = await db.contact.findFirst({ where: { id: consignorId, companyId, isConsignor: true }, select: { id: true } });
  if (!seller) throw new Error('El seller no existe o no está marcado como seller de consignación');
}

/**
 * El PLU de balanza es único por empresa (la etiqueta solo trae ese número) y
 * un producto con número de serie no se vende por balanza (una serie es una
 * unidad, no un peso).
 */
async function assertScaleCodeFree(companyId: string, scaleCode: string, exceptProductId?: string): Promise<void> {
  const other = await prisma.product.findFirst({
    where: { companyId, scaleCode, ...(exceptProductId ? { id: { not: exceptProductId } } : {}) },
    select: { name: true },
  });
  if (other) throw new Error(`El PLU de balanza ${scaleCode} ya lo usa el producto "${other.name}"`);
}

const SCALE_AND_SERIALS = 'Un producto con número de serie no se vende por balanza: quita el PLU de balanza o el control por serie';

export async function createProduct(companyId: string, input: ProductCreateInput): Promise<Product> {
  if (input.categoryId) await assertCategoryBelongsToCompany(companyId, input.categoryId);
  if (input.barcode) await assertBarcodeFree(companyId, input.barcode);
  const scaleCode = scaleCodeKey(input.scaleCode);
  if (scaleCode && input.tracksSerials) throw new Error(SCALE_AND_SERIALS);
  if (scaleCode) await assertScaleCodeFree(companyId, scaleCode);
  if (input.consignorId) await assertConsignorInCompany(prisma, companyId, input.consignorId);

  return prisma.product.create({
    data: {
      companyId,
      sku: input.sku,
      name: input.name,
      description: input.description || undefined,
      categoryId: input.categoryId || undefined,
      unit: input.unit || 'UN',
      isTrackable: input.isTrackable ?? true,
      isExempt: input.isExempt ?? false,
      netPrice: input.netPrice,
      grossPrice: calculateGrossPrice(input.netPrice, input.isExempt ?? false, await getCompanyTaxRateBps(companyId)),
      minStock: input.minStock ?? 0,
      barcode: input.barcode || undefined,
      scaleCode: scaleCode ?? undefined,
      brand: input.brand || undefined,
      imageUrl: input.imageUrl || undefined,
      tracksLots: input.tracksLots ?? false,
      tracksSerials: input.tracksSerials ?? false,
      warrantyMonths: input.warrantyMonths ?? undefined,
      // Un producto en consignación nace con costo 0: es del seller, no entra al valor de inventario.
      consignorId: input.consignorId || undefined,
      consignmentCommissionBps: input.consignorId ? input.consignmentCommissionBps ?? undefined : undefined,
    },
  });
}

export async function updateProduct(
  companyId: string,
  id: string,
  input: ProductUpdateInput,
  options: { actorUserId?: string } = {}
): Promise<Product> {
  // `updateMany` es lo que garantiza el filtro por `companyId`, y solo acepta
  // escalares: la categoría se asigna por su FK, no con `connect`.
  const data: Prisma.ProductUncheckedUpdateManyInput = {
    name: input.name,
    description: input.description === '' ? null : input.description,
    unit: input.unit,
    isTrackable: input.isTrackable,
    isExempt: input.isExempt,
    minStock: input.minStock,
    barcode: input.barcode === undefined ? undefined : input.barcode || null,
    brand: input.brand === undefined ? undefined : input.brand || null,
    imageUrl: input.imageUrl === undefined ? undefined : input.imageUrl || null,
    tracksLots: input.tracksLots,
    tracksSerials: input.tracksSerials,
    warrantyMonths: input.warrantyMonths,
  };
  if (input.sku) data.sku = input.sku;
  if (input.barcode) await assertBarcodeFree(companyId, input.barcode, id);
  const scaleCode = input.scaleCode === undefined ? undefined : scaleCodeKey(input.scaleCode);
  if (scaleCode !== undefined) data.scaleCode = scaleCode;
  if (scaleCode || input.tracksSerials) {
    const current = await prisma.product.findFirst({ where: { companyId, id }, select: { scaleCode: true, tracksSerials: true } });
    if (!current) throw new Error('Producto no encontrado');
    const finalScaleCode = scaleCode !== undefined ? scaleCode : current.scaleCode;
    if (finalScaleCode && (input.tracksSerials ?? current.tracksSerials)) throw new Error(SCALE_AND_SERIALS);
  }
  if (scaleCode) await assertScaleCodeFree(companyId, scaleCode, id);
  if (input.categoryId !== undefined) {
    if (input.categoryId === '') {
      data.categoryId = null;
    } else {
      await assertCategoryBelongsToCompany(companyId, input.categoryId);
      data.categoryId = input.categoryId;
    }
  }
  // El bruto se recalcula si cambia el neto O la condición de exento. Antes
  // solo miraba el neto, así que marcar un producto como exento sin tocar su
  // precio lo dejaba con el 19% viejo guardado en `grossPrice`. Cuando cambia el
  // precio, la edición va en una transacción con la fila bloqueada para anotar
  // el cambio en el historial (`ProductPriceChange`) contra el precio real de
  // antes, no contra uno leído antes que otra edición concurrente lo cambiara.
  const touchesPrice = input.netPrice !== undefined || input.isExempt !== undefined;
  const touchesOwnership = input.consignorId !== undefined || input.consignmentCommissionBps !== undefined;

  if (!touchesPrice && !touchesOwnership) {
    const result = await prisma.product.updateMany({ where: { companyId, id }, data });
    if (result.count === 0) throw new Error('Producto no encontrado');
  } else {
    const taxRateBps = touchesPrice ? await getCompanyTaxRateBps(companyId) : null;
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE id = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
      // Una sola fila: un id mal formado (que no sea texto) no debe resolverse a otro producto ni a todos.
      if (locked.length !== 1) throw new Error('Producto no encontrado');
      const productId = locked[0]!.id;
      let before: { netPrice: number; grossPrice: number } | null = null;
      if (taxRateBps !== null) {
        const current = await tx.product.findFirst({
          where: { companyId, id: productId },
          select: { netPrice: true, grossPrice: true, isExempt: true },
        });
        if (!current) throw new Error('Producto no encontrado');
        const netPrice = input.netPrice ?? current.netPrice;
        const isExempt = input.isExempt ?? current.isExempt;
        data.netPrice = netPrice;
        data.grossPrice = calculateGrossPrice(netPrice, isExempt, taxRateBps);
        before = { netPrice: current.netPrice, grossPrice: current.grossPrice };
      }
      if (touchesOwnership) await applyOwnershipTx(tx, companyId, productId, input, data);
      const result = await tx.product.updateMany({ where: { companyId, id: productId }, data });
      if (result.count === 0) throw new Error('Producto no encontrado');
      if (before) {
        await recordPriceChangeTx(tx, {
          companyId,
          productId,
          before,
          after: { netPrice: data.netPrice as number, grossPrice: data.grossPrice as number },
          userId: options.actorUserId ?? null,
        });
      }
    }, LOCKING_TX_OPTIONS);
  }

  const updated = await prisma.product.findFirst({ where: { companyId, id } });
  if (!updated) throw new Error('Producto no encontrado');
  return updated;
}

/**
 * Edición que toca al dueño (propio ↔ seller) o la comisión del producto. Cambiar el dueño solo se
 * permite con el stock en 0: si ya hay mercadería no hay forma de saber de quién es, y mezclar lo
 * tuyo con lo de un seller dejaría el inventario valorizado mal. Corre con la fila del producto ya
 * bloqueada (`updateProduct`) para que una venta o una llegada concurrente no se cuele entre la
 * lectura y el cambio. Un producto en consignación queda con costo 0 (no se valoriza).
 */
async function applyOwnershipTx(
  tx: Prisma.TransactionClient,
  companyId: string,
  id: string,
  input: ProductUpdateInput,
  data: Prisma.ProductUncheckedUpdateManyInput
): Promise<void> {
  const current = await tx.product.findFirst({
    where: { companyId, id },
    select: { id: true, consignorId: true, consignmentCommissionBps: true, stocks: { select: { quantity: true } } },
  });
  if (!current) throw new Error('Producto no encontrado');

  const consignorId = input.consignorId === undefined ? current.consignorId : input.consignorId || null;
  if (consignorId !== current.consignorId) {
    // En cada bodega, no la suma: +5 en una y −5 en otra suman 0 pero dejarían unidades propias valorizadas en $0.
    if (current.stocks.some((stock) => Math.abs(stock.quantity) > 1e-9)) {
      const totalStock = current.stocks.reduce((sum, stock) => sum + stock.quantity, 0);
      throw new Error(
        `Para cambiar el dueño de un producto su stock debe estar en 0 en todas las bodegas (hoy tiene ${totalStock}). Si ya hay mercadería, ajústala primero para no mezclar lo tuyo con lo del seller.`
      );
    }
    if (consignorId) await assertConsignorInCompany(tx, companyId, consignorId);
    data.costPricePMP = 0;
  }
  data.consignorId = consignorId;
  data.consignmentCommissionBps = consignorId
    ? input.consignmentCommissionBps === undefined
      ? current.consignmentCommissionBps
      : input.consignmentCommissionBps
    : null;
}

export async function setProductActive(companyId: string, id: string, isActive: boolean): Promise<void> {
  const result = await prisma.product.updateMany({ where: { companyId, id }, data: { isActive } });
  if (result.count === 0) throw new Error('Producto no encontrado');
}

export async function deleteProduct(companyId: string, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { companyId, id },
      select: {
        _count: {
          select: {
            movements: true,
            salesDocumentItems: true,
            salesOrderItems: true,
            purchaseItems: true,
            purchaseOrderItems: true,
            goodsReceiptItems: true,
            journalLines: true,
            purchaseRequestItems: true,
            importShipmentItems: true,
            billsOfMaterials: true,
            bomComponents: true,
            productionOrders: true,
            productionComponents: true,
            serviceTicketLines: true,
            inventoryCountLines: true,
          },
        },
        stocks: { select: { quantity: true } },
      },
    });
    if (!product) throw new Error('Producto no encontrado');

    const hasHistory = Object.values(product._count).some((count) => count > 0);
    if (hasHistory) {
      throw new Error(
        'No se puede eliminar: el producto ya tiene movimientos, ventas, compras u otros documentos asociados. Puedes archivarlo para que deje de aparecer en el POS y en los selectores.'
      );
    }
    if (product.stocks.some((stock) => stock.quantity !== 0)) {
      throw new Error('No se puede eliminar: el producto aún tiene stock. Ajusta el stock a cero primero.');
    }

    // Filas vacías de stock (en 0) no cuentan como historial: se retiran junto con el producto.
    await tx.stock.deleteMany({ where: { companyId, productId: id } });
    const result = await tx.product.deleteMany({ where: { companyId, id } });
    if (result.count === 0) throw new Error('Producto no encontrado');
  });
}

export async function listCategories(companyId: string): Promise<Category[]> {
  return prisma.category.findMany({ where: { companyId }, orderBy: { name: 'asc' } });
}

export async function createCategory(companyId: string, input: CategoryCreateInput): Promise<Category> {
  return prisma.category.create({
    data: { companyId, name: input.name, description: input.description || undefined },
  });
}

// ─── Empaques y búsqueda por código ──────────────────────────────────────────

export async function listPackagings(companyId: string, productId: string): Promise<ProductPackaging[]> {
  return prisma.productPackaging.findMany({ where: { companyId, productId }, orderBy: { factor: 'asc' } });
}

export async function createPackaging(companyId: string, productId: string, input: ProductPackagingInput): Promise<ProductPackaging> {
  const product = await prisma.product.findFirst({ where: { id: productId, companyId }, select: { id: true } });
  if (!product) throw new Error('Producto no encontrado');
  if (input.barcode) await assertBarcodeFree(companyId, input.barcode);
  return prisma.productPackaging.create({
    data: { companyId, productId, name: input.name, factor: input.factor, barcode: input.barcode || undefined },
  });
}

export async function deletePackaging(companyId: string, id: string): Promise<void> {
  const result = await prisma.productPackaging.deleteMany({ where: { id, companyId } });
  if (result.count === 0) throw new Error('Empaque no encontrado');
}

/**
 * Un mismo código no puede ser a la vez de un producto y de un empaque: el
 * lector no sabría si agregar 1 unidad o una caja.
 */
export async function assertBarcodeFree(companyId: string, barcode: string, exceptProductId?: string): Promise<void> {
  const [product, packaging] = await Promise.all([
    prisma.product.findFirst({ where: { companyId, barcode, ...(exceptProductId ? { id: { not: exceptProductId } } : {}) }, select: { name: true } }),
    prisma.productPackaging.findFirst({ where: { companyId, barcode }, select: { name: true, product: { select: { name: true } } } }),
  ]);
  if (product) throw new Error(`El código de barras ya lo usa el producto "${product.name}"`);
  if (packaging) throw new Error(`El código de barras ya lo usa el empaque "${packaging.name}" de ${packaging.product.name}`);
}

export interface CodeMatch {
  product: Product;
  /** Unidades que representa el código (1 = unidad, 12 = caja de 12). */
  factor: number;
  packagingName: string | null;
}

/** Resuelve un código leído por escáner: código del producto, de un empaque o SKU exacto. */
export async function findProductByCode(companyId: string, code: string): Promise<CodeMatch | null> {
  const value = code.trim();
  if (!value) return null;
  const byBarcode = await prisma.product.findFirst({ where: { companyId, barcode: value } });
  if (byBarcode) return { product: byBarcode, factor: 1, packagingName: null };
  const packaging = await prisma.productPackaging.findFirst({ where: { companyId, barcode: value }, include: { product: true } });
  if (packaging) return { product: packaging.product, factor: packaging.factor, packagingName: packaging.name };
  const bySku = await prisma.product.findFirst({ where: { companyId, sku: { equals: value, mode: 'insensitive' } } });
  return bySku ? { product: bySku, factor: 1, packagingName: null } : null;
}

/** De una lista de productos, cuáles se controlan por serie (para pedir una serie por unidad al recibir). */
export async function listSerialTrackedProductIds(companyId: string, productIds: readonly string[]): Promise<string[]> {
  const ids = [...new Set(productIds)].slice(0, 500);
  if (ids.length === 0) return [];
  const rows = await prisma.product.findMany({ where: { companyId, id: { in: ids }, tracksSerials: true }, select: { id: true } });
  return rows.map((row) => row.id);
}

/** De una lista de productos, cuáles llevan lotes (para pedir lote y vencimiento al recibir). */
export async function listLotTrackedProductIds(companyId: string, productIds: readonly string[]): Promise<string[]> {
  const ids = [...new Set(productIds)].slice(0, 500);
  if (ids.length === 0) return [];
  const rows = await prisma.product.findMany({ where: { companyId, id: { in: ids }, tracksLots: true }, select: { id: true } });
  return rows.map((row) => row.id);
}
