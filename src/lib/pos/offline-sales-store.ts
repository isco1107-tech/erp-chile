import { createPersistedStore, type PersistedStore } from './persisted-store';
import { parseOfflineSales, serializeOfflineSales, type OfflineSale } from './offline-sales';

const NONE: OfflineSale[] = [];
let store: PersistedStore<OfflineSale[]> | null = null;

/**
 * Ventas sin conexión de ESTE equipo (todas sus cajas y turnos en una sola
 * lista): así una venta de un turno anterior no se pierde de vista al abrir
 * otro. La clave lleva versión: si cambia la forma guardada, se lee la vieja
 * antes de cambiarla (nunca se descarta una venta cobrada).
 */
export function offlineSalesStore(): PersistedStore<OfflineSale[]> {
  if (!store) {
    store = createPersistedStore<OfflineSale[]>({
      key: 'aether-pos-offline:v1',
      parse: parseOfflineSales,
      serialize: serializeOfflineSales,
      fallback: NONE,
    });
  }
  return store;
}

/**
 * ¿Este navegador guarda de verdad? En una ventana privada o con el
 * almacenamiento bloqueado la venta quedaría solo en memoria y se perdería al
 * cerrar la pestaña: ahí no se vende sin conexión.
 */
export function offlineStorageWorks(): boolean {
  try {
    const probe = 'aether-pos-offline:probe';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}
