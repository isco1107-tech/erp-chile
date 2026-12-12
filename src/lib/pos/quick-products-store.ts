import { createPersistedStore, type PersistedStore } from './persisted-store';
import { QUICK_PRODUCTS_KEY, parseQuickProducts, serializeQuickProducts } from './quick-products';

const NONE: string[] = [];
let store: PersistedStore<string[]> | null = null;

/** Productos rápidos de este equipo (ver `quick-products.ts`). */
export function quickProductsStore(): PersistedStore<string[]> {
  store ??= createPersistedStore<string[]>({
    key: QUICK_PRODUCTS_KEY,
    parse: parseQuickProducts,
    serialize: serializeQuickProducts,
    fallback: NONE,
  });
  return store;
}
