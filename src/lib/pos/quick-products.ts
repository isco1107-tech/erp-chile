/**
 * Productos rápidos: botones grandes para lo que se vende sin código de barras
 * o se vende todo el día (pan, bolsa, café). Son de CADA equipo, como el cajón
 * y la impresora: se guardan en el navegador y solo son ids del catálogo. El
 * precio, el stock y el IVA siguen saliendo del catálogo al cobrar; un id que
 * ya no está en el catálogo simplemente no se muestra.
 */
export const QUICK_PRODUCTS_KEY = 'aether-pos-quick:v1';
export const MAX_QUICK_PRODUCTS = 12;

const ID = /^[\w-]{1,64}$/;

export function parseQuickProducts(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const ids = value.filter((item): item is string => typeof item === 'string' && ID.test(item));
    return [...new Set(ids)].slice(0, MAX_QUICK_PRODUCTS);
  } catch {
    return [];
  }
}

export function serializeQuickProducts(ids: readonly string[]): string {
  return JSON.stringify(ids.slice(0, MAX_QUICK_PRODUCTS));
}

export type ToggleQuickResult = { ids: string[]; added: boolean; error?: undefined } | { ids: string[]; added: false; error: string };

/** Agrega o quita un producto de los rápidos (al final, en el orden en que se fijan). */
export function toggleQuickProduct(ids: readonly string[], productId: string): ToggleQuickResult {
  if (ids.includes(productId)) return { ids: ids.filter((id) => id !== productId), added: false };
  if (!ID.test(productId)) return { ids: [...ids], added: false, error: 'Producto inválido' };
  if (ids.length >= MAX_QUICK_PRODUCTS) {
    return { ids: [...ids], added: false, error: `Puedes fijar hasta ${MAX_QUICK_PRODUCTS} productos rápidos. Quita uno para agregar otro.` };
  }
  return { ids: [...ids, productId], added: true };
}

/** Los productos rápidos que existen en el catálogo cargado, en el orden fijado. */
export function pickQuickProducts<P extends { id: string }>(ids: readonly string[], products: readonly P[]): P[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  return ids.map((id) => byId.get(id)).filter((product): product is P => product !== undefined);
}
