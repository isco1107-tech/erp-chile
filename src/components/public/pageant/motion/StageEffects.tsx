'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { countPlan, titleWords } from '@/lib/events/pageant-motion';
import { startStardust } from './stardust';

/**
 * Piezas del movimiento «Espectáculo». Todas dibujan el contenido completo en
 * el servidor: sin JavaScript, con «reducir movimiento» o si algo falla, el
 * texto y las cifras se leen igual.
 */

/** Lienzo del polvo de estrellas. Con «reducir movimiento» no se enciende. */
export function Stardust({ stage }: { stage: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current || !stage.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return startStardust(ref.current, stage.current);
  }, [stage]);
  return <canvas ref={ref} className="pgs-stardust" aria-hidden="true" />;
}

/** Focos del escenario: conos de luz que barren la portada. */
export function StageLights() {
  return (
    <div className="pgs-lights" aria-hidden="true">
      {[1, 2, 3].map((light) => (
        <span key={light} className={`pgs-light is-${light}`} />
      ))}
    </div>
  );
}

/** Hilo de luz que se llena al bajar por la página, con una estrella en la punta. */
export function ScrollThread() {
  return (
    <div className="pgs-thread" aria-hidden="true">
      <span className="pgs-thread-line" />
      <span className="pgs-thread-tip" />
    </div>
  );
}

/** Un título cuyas palabras entran una tras otra. `from` sigue la cuenta de la parte anterior. */
export function Words({ text, from = 0 }: { text: string; from?: number }) {
  return titleWords(text).map((word, i) => (
    <span key={`${word}-${i}`}>
      {i > 0 && ' '}
      <span className="pgs-word" style={{ '--i': from + i } as React.CSSProperties}>
        {word}
      </span>
    </span>
  ));
}

/** El nombre del certamen letra por letra. El título lleva el texto completo en `aria-label`. */
export function Letters({ text, from = 0 }: { text: string; from?: number }) {
  return [...text].map((letter, i) =>
    letter === ' ' ? (
      ' '
    ) : (
      <span key={i} className="pgs-letter" style={{ '--i': from + i } as React.CSSProperties}>
        {letter}
      </span>
    )
  );
}

/** Una cifra que cuenta desde cero la primera vez que se ve y termina exactamente en su texto. */
export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    const plan = countPlan(value);
    if (!el || !plan || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 1500);
        el.textContent = plan.at(1 - (1 - t) ** 4);
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { rootMargin: '0px 0px -8% 0px' });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.textContent = value;
    };
  }, [value]);
  return <span ref={ref}>{value}</span>;
}

/** Tarjetas que reciben la luz del puntero, y las que además se inclinan o se dejan atraer. */
const LIT = '.pgs-card, .pgs-hof-card, .pgs-steps > li, .pgs-includes > li, .pgs-package, .pgs-callout, .pgs-lead, .pgs-partner, .pgs-btn.is-gold';

/** Escribe en la tarjeta bajo el mouse dónde está el puntero (`--mx`, `--my` en % y `--tx`, `--ty` de -1 a 1); el CSS hace el resto. */
export function usePointerLight(rootRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !enabled || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    let lit: HTMLElement | null = null;
    let frame = 0;
    const settle = () => {
      lit?.style.setProperty('--tx', '0');
      lit?.style.setProperty('--ty', '0');
      lit = null;
    };
    const onMove = (event: PointerEvent) => {
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>(LIT) : null;
      if (card !== lit) settle();
      if (!card) return;
      lit = card;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = card.getBoundingClientRect();
        const [x, y] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
        card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
        card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
        card.style.setProperty('--tx', (x * 2 - 1).toFixed(3));
        card.style.setProperty('--ty', (y * 2 - 1).toFixed(3));
      });
    };
    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerleave', settle);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', settle);
    };
  }, [rootRef, enabled]);
}
