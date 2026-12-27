'use client';

import { useEffect, useRef } from 'react';
import type { SiteCursorEffect } from '@/lib/web-sites/theme';
import { prefersReducedMotion } from './use-offscreen';

/** Cuánto se acerca al mouse en cada cuadro (el punto va pegado; la linterna, con calma). */
const EASE: Record<Exclude<SiteCursorEffect, 'none'>, number> = { ring: 0.2, dot: 0.45, glow: 0.12 };

/**
 * Aro, punto o linterna que acompaña al mouse en el sitio publicado. Es un
 * adorno: el puntero de la persona nunca se esconde, no recibe clics y solo
 * existe con un mouse de verdad y sin «reducir movimiento». El lazo de cuadros
 * se detiene cuando alcanza al mouse, así que quieto no gasta nada.
 */
export default function CursorFx({ effect }: { effect: Exclude<SiteCursorEffect, 'none'> }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || prefersReducedMotion()) return;
    let frame = 0;
    let started = false;
    const now = { x: 0, y: 0, scale: 1 };
    const goal = { x: 0, y: 0, scale: 1 };

    const paint = () => {
      const ease = EASE[effect];
      now.x += (goal.x - now.x) * ease;
      now.y += (goal.y - now.y) * ease;
      now.scale += (goal.scale - now.scale) * 0.2;
      el.style.transform = `translate3d(${now.x.toFixed(1)}px,${now.y.toFixed(1)}px,0) scale(${now.scale.toFixed(3)})`;
      const settled = Math.abs(goal.x - now.x) < 0.3 && Math.abs(goal.y - now.y) < 0.3 && Math.abs(goal.scale - now.scale) < 0.01;
      frame = settled ? 0 : requestAnimationFrame(paint);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      goal.x = event.clientX;
      goal.y = event.clientY;
      const interactive = event.target instanceof Element && event.target.closest('a,button,summary,label,[role=button]');
      goal.scale = effect === 'glow' || !interactive ? 1 : 1.7;
      if (!started) {
        started = true;
        now.x = goal.x;
        now.y = goal.y;
      }
      el.setAttribute('data-on', '');
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => el.removeAttribute('data-on');

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [effect]);

  return <span ref={ref} aria-hidden="true" className={`ws-cursor ws-cursor-${effect}`} />;
}
