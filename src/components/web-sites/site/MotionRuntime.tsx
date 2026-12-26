'use client';

import { useEffect, useRef } from 'react';
import type { SiteHoverEffect } from '@/lib/web-sites/theme';
import { prefersReducedMotion } from './use-offscreen';

/** Tarjetas que reaccionan al mouse (las mismas que eleva «Elevar»). Debe coincidir con `site-css.ts`. */
export const HOVER_CARD_SELECTOR = '.ws-card-hover,.grid .ws-card';
/** Grados máximos de la inclinación 3D. */
const MAX_TILT = 7;
/** Cuánto se acerca un botón magnético al mouse, en px. */
const MAX_PULL = 7;

/**
 * Efectos que siguen al mouse: sobre las tarjetas («Inclinación 3D» y «Foco de
 * luz») y los botones «Magnéticos» (`--ws-bx`, `--ws-by`). Un solo escuchador para todo el sitio (delegación), que solo escribe
 * variables CSS en la tarjeta apuntada (`--ws-mx`, `--ws-my`, `--ws-rx`,
 * `--ws-ry`) una vez por cuadro; el CSS hace el resto con `transform` y un
 * degradado. Solo con mouse de verdad (no en pantallas táctiles) y nunca con
 * «reducir movimiento» para la inclinación. Se monta como hermano del sitio y
 * escucha a su raíz (`data-ws-root`) más cercana.
 */
export default function MotionRuntime({ effect, magnetic = false }: { effect: SiteHoverEffect; magnetic?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = magnetic ? anchor.current?.closest<HTMLElement>('[data-ws-root]') : null;
    if (!root || typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || prefersReducedMotion()) return;
    let current: HTMLElement | null = null;
    const release = () => {
      current?.style.removeProperty('--ws-bx');
      current?.style.removeProperty('--ws-by');
      current = null;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>('.ws-btn') : null;
      if (button !== current) release();
      if (!button) return;
      current = button;
      const box = button.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const pull = (offset: number, size: number) => `${(Math.max(-0.5, Math.min(0.5, offset / size - 0.5)) * 2 * MAX_PULL).toFixed(1)}px`;
      button.style.setProperty('--ws-bx', pull(event.clientX - box.left, box.width));
      button.style.setProperty('--ws-by', pull(event.clientY - box.top, box.height));
    };
    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerleave', release);
    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', release);
      release();
    };
  }, [magnetic]);

  useEffect(() => {
    if (effect !== 'tilt' && effect !== 'spotlight') return;
    const root = anchor.current?.closest<HTMLElement>('[data-ws-root]');
    if (!root || typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (effect === 'tilt' && prefersReducedMotion()) return;

    let frame = 0;
    let pending: { card: HTMLElement; x: number; y: number } | null = null;
    let current: HTMLElement | null = null;

    const reset = (card: HTMLElement) => {
      for (const name of ['--ws-mx', '--ws-my', '--ws-rx', '--ws-ry']) card.style.removeProperty(name);
      card.removeAttribute('data-pointer');
    };
    const paint = () => {
      frame = 0;
      if (!pending) return;
      const { card, x, y } = pending;
      pending = null;
      const box = card.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const px = Math.min(1, Math.max(0, (x - box.left) / box.width));
      const py = Math.min(1, Math.max(0, (y - box.top) / box.height));
      card.style.setProperty('--ws-mx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--ws-my', `${(py * 100).toFixed(1)}%`);
      if (effect === 'tilt') {
        card.style.setProperty('--ws-rx', `${((0.5 - py) * MAX_TILT * 2).toFixed(2)}deg`);
        card.style.setProperty('--ws-ry', `${((px - 0.5) * MAX_TILT * 2).toFixed(2)}deg`);
      }
      card.setAttribute('data-pointer', '');
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const found = event.target instanceof Element ? event.target.closest<HTMLElement>(HOVER_CARD_SELECTOR) : null;
      // Igual que el CSS: una tarjeta con un formulario adentro no se inclina ni brilla (se escribe en ella).
      const target = found && !found.querySelector('form') ? found : null;
      if (current && current !== target) reset(current);
      current = target;
      if (!target) return;
      pending = { card: target, x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      if (current) reset(current);
      current = null;
      pending = null;
    };

    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerleave', onLeave);
    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
      if (current) reset(current);
    };
  }, [effect]);

  return <span ref={anchor} hidden />;
}
