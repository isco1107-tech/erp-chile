'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Marca `data-offscreen` en el elemento mientras no se ve: el CSS pausa ahí
 * lo que se repite sin fin (manchas de color, burbujas, acercamiento lento),
 * igual que la cinta y los pétalos. Sin `IntersectionObserver` no hace nada
 * (el elemento parte sin la marca y se anima).
 */
export function useOffscreen(ref: RefObject<HTMLElement | null>, onChange?: (visible: boolean) => void): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      const visible = Boolean(entry?.isIntersecting);
      if (visible) el.removeAttribute('data-offscreen');
      else el.setAttribute('data-offscreen', '');
      onChange?.(visible);
    });
    observer.observe(el);
    return () => observer.disconnect();
    // `onChange` se lee al montar: quien lo pasa lo mantiene estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
}

/** ¿La persona pidió menos movimiento? (Solo en el navegador; en el servidor, `false`.) */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** ¿El navegador pide ahorrar datos? (Entonces no se descarga ni un video de fondo ni la escena 3D.) */
export function wantsSavedData(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}
