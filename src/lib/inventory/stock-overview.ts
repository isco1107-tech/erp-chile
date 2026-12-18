/**
 * Existencias de la pantalla de Inventario agrupadas por producto: cuántas
 * unidades hay de cada uno, en qué bodega y si está bajo su mínimo. Lógica
 * pura sobre lo que ya trae el servidor (las filas de `Stock` y el catálogo
 * activo); cuando el rol no puede ver costos llegan en 0 y la pantalla oculta
 * esas columnas.
 *
 * El mínimo (`Product.minStock`) es del producto, no de cada bodega: «bajo
 * mínimo» se mide contra el total de todas las bodegas, igual que la alerta
 * operativa de la campanita. «Sin stock» se mide donde se mira: en una bodega
 * es lo que hay en ESA bodega.
 */
import { normalizeText } from '@/lib/warehouse-mobile/match';

export type StockState = 'out' | 'low' | 'ok';

/** Una fila de `Stock` (producto en una bodega) como la entrega `listStockByWarehouse`. */
export interface StockRowInput {
  productId: string;
  productName: string;
  productSku: string;
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  pmp: number;
  valued: number;
  minStock: number;
  isTrackable: boolean;
  unit: string;
  brand: string | null;
  barcode: string | null;
  imageUrl: string | null;
  categoryId: string | null;
  categoryName: string | null;
}

/** Un producto activo del catálogo (para mostrar también los que nunca tuvieron stock). */
export interface CatalogEntryInput {
  id: string;
  name: string;
  sku: string;
  minStock: number;
  isTrackable: boolean;
  unit: string;
  brand: string | null;
  barcode: string | null;
  imageUrl: string | null;
  categoryId: string | null;
  category: { name: string } | null;
  costPricePMP: number;
}

export interface WarehouseStock {
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  valued: number;
}

export interface ProductStock {
  productId: string;
  name: string;
  sku: string;
  brand: string | null;
  unit: string;
  barcode: string | null;
  imageUrl: string | null;
  categoryId: string | null;
  categoryName: string | null;
  minStock: number;
  isTrackable: boolean;
  pmp: number;
  /** Unidades de todas las bodegas juntas. */
  total: number;
  valued: number;
  /** Una entrada por bodega donde el producto tiene fila de stock, por nombre. */
  byWarehouse: WarehouseStock[];
  /** Estado con el total de todas las bodegas. */
  state: StockState;
  /** Nombre, SKU, marca y código de barras normalizados, para buscar. */
  searchText: string;
}

/** Unidades a granel (kilo, litro, metro): admiten decimales y no se suman con las piezas. */
const BULK_UNITS = new Set(['KG', 'LTS', 'MT']);

export function isBulkUnit(unit: string): boolean {
  return BULK_UNITS.has(unit.toUpperCase());
}

const UNIT_SHORT: Record<string, string> = { UN: 'un', KG: 'kg', MT: 'm', LTS: 'L', CJA: 'cj', PAR: 'par' };

/** Unidad corta para mostrar junto a una cantidad: «UN» → «un», «LTS» → «L». */
export function unitShort(unit: string): string {
  return UNIT_SHORT[unit.toUpperCase()] ?? unit.toLowerCase();
}

/** Redondeo a 3 decimales: los productos a granel (kg, litros) suman fracciones. */
export function roundUnits(quantity: number): number {
  return Math.round(quantity * 1000) / 1000;
}

/** Cantidad con separador de miles y coma decimal: 12500 → «12.500», 2,5 → «2,5». */
export function formatUnits(quantity: number): string {
  return roundUnits(quantity).toLocaleString('es-CL', { maximumFractionDigits: 3 });
}

/**
 * Sin stock si no queda nada; bajo mínimo si lleva stock, tiene mínimo y el
 * total no lo supera (mismo criterio que la alerta operativa: `total <= mínimo`).
 */
export function productState(total: number, minStock: number, isTrackable: boolean): StockState {
  if (total <= 0) return 'out';
  if (isTrackable && minStock > 0 && total <= minStock) return 'low';
  return 'ok';
}

const byName = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

/**
 * Agrupa las filas de stock por producto y suma los productos activos que se
 * llevan en bodega pero aún no tienen ninguna fila (nunca recibieron stock):
 * aparecen con 0, «Sin stock». Los servicios (`isTrackable: false`) sin filas
 * no son inventario y no se muestran.
 */
export function buildStockOverview(rows: readonly StockRowInput[], catalog: readonly CatalogEntryInput[] = []): ProductStock[] {
  const byProduct = new Map<string, ProductStock>();
  for (const row of rows) {
    let product = byProduct.get(row.productId);
    if (!product) {
      product = {
        productId: row.productId,
        name: row.productName,
        sku: row.productSku,
        brand: row.brand,
        unit: row.unit,
        barcode: row.barcode,
        imageUrl: row.imageUrl,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        minStock: row.minStock,
        isTrackable: row.isTrackable,
        pmp: row.pmp,
        total: 0,
        valued: 0,
        byWarehouse: [],
        state: 'ok',
        searchText: '',
      };
      byProduct.set(row.productId, product);
    }
    product.total += row.quantity;
    product.valued += row.valued;
    product.byWarehouse.push({ warehouseId: row.warehouseId, warehouseName: row.warehouseName, quantity: row.quantity, valued: row.valued });
  }
  for (const entry of catalog) {
    if (byProduct.has(entry.id) || !entry.isTrackable) continue;
    byProduct.set(entry.id, {
      productId: entry.id,
      name: entry.name,
      sku: entry.sku,
      brand: entry.brand,
      unit: entry.unit,
      barcode: entry.barcode,
      imageUrl: entry.imageUrl,
      categoryId: entry.categoryId,
      categoryName: entry.category?.name ?? null,
      minStock: entry.minStock,
      isTrackable: entry.isTrackable,
      pmp: entry.costPricePMP,
      total: 0,
      valued: 0,
      byWarehouse: [],
      state: 'ok',
      searchText: '',
    });
  }
  const products = [...byProduct.values()];
  for (const product of products) {
    product.total = roundUnits(product.total);
    product.byWarehouse.sort((a, b) => byName(a.warehouseName, b.warehouseName));
    product.state = productState(product.total, product.minStock, product.isTrackable);
    product.searchText = normalizeText([product.name, product.sku, product.brand, product.barcode].filter(Boolean).join(' '));
  }
  return products.sort((a, b) => byName(a.name, b.name) || byName(a.sku, b.sku));
}

/** Unidades del producto donde se mira: todas las bodegas (`null`) o una. */
export function quantityIn(product: ProductStock, warehouseId: string | null): number {
  if (!warehouseId) return product.total;
  return product.byWarehouse.find((entry) => entry.warehouseId === warehouseId)?.quantity ?? 0;
}

export function valuedIn(product: ProductStock, warehouseId: string | null): number {
  if (!warehouseId) return product.valued;
  return product.byWarehouse.find((entry) => entry.warehouseId === warehouseId)?.valued ?? 0;
}

/**
 * Estado donde se mira: en una bodega, «Sin stock» es que en ESA no queda;
 * «bajo mínimo» sigue siendo del producto (su mínimo es de todas las bodegas).
 */
export function stateIn(product: ProductStock, warehouseId: string | null): StockState {
  if (!warehouseId) return product.state;
  if (quantityIn(product, warehouseId) <= 0) return 'out';
  return product.state === 'low' ? 'low' : 'ok';
}

export type StateFilter = 'all' | 'low' | 'out';

/** `null` = todas las categorías; `''` = solo los sin categoría. */
export interface StockFilter {
  query: string;
  warehouseId: string | null;
  categoryId: string | null;
  state: StateFilter;
}

/**
 * Filtra por texto (todas las palabras, sin tildes ni mayúsculas), bodega
 * (solo lo que esa bodega tiene registrado), categoría y estado.
 */
export function filterStock(products: readonly ProductStock[], filter: StockFilter): ProductStock[] {
  const terms = normalizeText(filter.query).split(' ').filter(Boolean);
  return products.filter((product) => {
    if (filter.warehouseId && !product.byWarehouse.some((entry) => entry.warehouseId === filter.warehouseId)) return false;
    if (filter.categoryId !== null && (product.categoryId ?? '') !== filter.categoryId) return false;
    if (terms.length > 0 && !terms.every((term) => product.searchText.includes(term))) return false;
    if (filter.state !== 'all' && stateIn(product, filter.warehouseId) !== filter.state) return false;
    return true;
  });
}

export interface StockSummary {
  /** Productos a la vista. */
  products: number;
  /** De ellos, con unidades donde se mira. */
  withStock: number;
  /** Piezas (unidad, caja, par); lo a granel no se suma con ellas. */
  units: number;
  /** Hay productos a granel (kilo, litro, metro) que no entran en `units`. */
  hasBulk: boolean;
  valued: number;
  low: number;
  out: number;
}

export function summarizeStock(products: readonly ProductStock[], warehouseId: string | null): StockSummary {
  const summary: StockSummary = { products: products.length, withStock: 0, units: 0, hasBulk: false, valued: 0, low: 0, out: 0 };
  for (const product of products) {
    const quantity = quantityIn(product, warehouseId);
    if (quantity > 0) summary.withStock += 1;
    if (isBulkUnit(product.unit)) summary.hasBulk = true;
    else summary.units += quantity;
    summary.valued += valuedIn(product, warehouseId);
    const state = stateIn(product, warehouseId);
    if (state === 'low') summary.low += 1;
    if (state === 'out') summary.out += 1;
  }
  summary.units = roundUnits(summary.units);
  return summary;
}

export interface WarehouseSummary {
  /** Productos con unidades en la bodega. */
  products: number;
  /** Piezas (sin lo a granel). */
  units: number;
  valued: number;
  /** Productos registrados en la bodega que ahí no tienen unidades. */
  out: number;
}

/** Totales de cada bodega (las tarjetas de arriba), por id. */
export function summarizeWarehouses(products: readonly ProductStock[]): Map<string, WarehouseSummary> {
  const summaries = new Map<string, WarehouseSummary>();
  for (const product of products) {
    for (const entry of product.byWarehouse) {
      const summary = summaries.get(entry.warehouseId) ?? { products: 0, units: 0, valued: 0, out: 0 };
      if (entry.quantity > 0) summary.products += 1;
      else summary.out += 1;
      if (!isBulkUnit(product.unit)) summary.units += entry.quantity;
      summary.valued += entry.valued;
      summaries.set(entry.warehouseId, summary);
    }
  }
  for (const summary of summaries.values()) summary.units = roundUnits(summary.units);
  return summaries;
}

export type StockSort = 'name' | 'urgent' | 'qty-desc' | 'qty-asc' | 'value-desc';

const STATE_RANK: Record<StockState, number> = { out: 0, low: 1, ok: 2 };

/**
 * `urgent`: primero lo sin stock, después lo bajo mínimo (el más corto frente
 * a su mínimo arriba) y al final el resto por nombre.
 */
export function sortStock(products: readonly ProductStock[], sort: StockSort, warehouseId: string | null): ProductStock[] {
  const list = [...products];
  const name = (a: ProductStock, b: ProductStock) => byName(a.name, b.name) || byName(a.sku, b.sku);
  switch (sort) {
    case 'name':
      return list.sort(name);
    case 'qty-desc':
      return list.sort((a, b) => quantityIn(b, warehouseId) - quantityIn(a, warehouseId) || name(a, b));
    case 'qty-asc':
      return list.sort((a, b) => quantityIn(a, warehouseId) - quantityIn(b, warehouseId) || name(a, b));
    case 'value-desc':
      return list.sort((a, b) => valuedIn(b, warehouseId) - valuedIn(a, warehouseId) || name(a, b));
    case 'urgent':
      return list.sort((a, b) => {
        const rank = STATE_RANK[stateIn(a, warehouseId)] - STATE_RANK[stateIn(b, warehouseId)];
        if (rank !== 0) return rank;
        if (stateIn(a, warehouseId) === 'low') {
          const coverage = a.total / a.minStock - b.total / b.minStock;
          if (coverage !== 0) return coverage;
        }
        return name(a, b);
      });
  }
}

/** Cuánto le falta al producto para llegar a su mínimo (0 si no tiene mínimo o ya lo supera). */
export function missingToMin(product: ProductStock): number {
  if (!product.isTrackable || product.minStock <= 0) return 0;
  return roundUnits(Math.max(product.minStock - product.total, 0));
}
