/**
 * La grilla de productos del mostrador: categorías, estado del stock y cuántas
 * unidades de cada producto lleva la venta en curso. Todo puro: precio y stock
 * salen del catálogo cargado y el cobro los vuelve a calcular el servidor.
 */

export interface CatalogProduct {
  id: string;
  name: string;
  stock: number;
  isTrackable: boolean;
  minStock: number;
  categoryId: string | null;
  categoryName: string | null;
}

/** Filtro de la grilla: todos, los rápidos de este equipo, una categoría o los sin categoría. */
export type CatalogFilter = { kind: 'all' } | { kind: 'quick' } | { kind: 'category'; id: string } | { kind: 'uncategorized' };

/** `none`: no lleva stock (servicio); `out`: agotado; `low`: en o bajo el mínimo; `ok`: con stock. */
export type StockLevel = 'none' | 'out' | 'low' | 'ok';

export function stockLevel(product: Pick<CatalogProduct, 'stock' | 'isTrackable' | 'minStock'>): StockLevel {
  if (!product.isTrackable) return 'none';
  if (product.stock <= 0) return 'out';
  if (product.minStock > 0 && product.stock <= product.minStock) return 'low';
  return 'ok';
}

export interface CatalogCategory {
  id: string;
  name: string;
  count: number;
}

/** Categorías presentes en el catálogo cargado, por nombre; los productos sin categoría se cuentan aparte. */
export function catalogCategories(products: readonly CatalogProduct[]): { categories: CatalogCategory[]; uncategorized: number } {
  const byId = new Map<string, CatalogCategory>();
  let uncategorized = 0;
  for (const product of products) {
    if (!product.categoryId) {
      uncategorized += 1;
      continue;
    }
    const current = byId.get(product.categoryId);
    if (current) current.count += 1;
    else byId.set(product.categoryId, { id: product.categoryId, name: product.categoryName?.trim() || 'Sin nombre', count: 1 });
  }
  const categories = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  return { categories, uncategorized };
}

export function filterCatalog<P extends CatalogProduct>(products: readonly P[], filter: CatalogFilter, quickIds: readonly string[] = []): P[] {
  switch (filter.kind) {
    case 'all':
      return [...products];
    case 'quick': {
      const byId = new Map(products.map((product) => [product.id, product]));
      return quickIds.map((id) => byId.get(id)).filter((product): product is P => product !== undefined);
    }
    case 'category':
      return products.filter((product) => product.categoryId === filter.id);
    case 'uncategorized':
      return products.filter((product) => !product.categoryId);
  }
}

/** Unidades de cada producto en la venta en curso (para la marca «lleva 3» de la grilla). */
export function cartQuantities(cart: readonly { productId: string; quantity: number }[]): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const line of cart) quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
  return quantities;
}

/** Iniciales para el cuadro de un producto sin foto: «Leche Entera» → «LE», «pan» → «PA». */
export function productInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? [...words[0]].filter((char) => /[\p{L}\p{N}]/u.test(char)).slice(0, 2) : words.slice(0, 2).map((word) => [...word].find((char) => /[\p{L}\p{N}]/u.test(char)) ?? '');
  return letters.join('').toLocaleUpperCase('es-CL') || '?';
}

/** Tono estable (1–6) para el cuadro sin foto: el mismo producto siempre del mismo color. */
export function productTone(id: string): 1 | 2 | 3 | 4 | 5 | 6 {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return ((hash % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6;
}
