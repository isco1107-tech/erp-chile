'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { countEase, formatCountable, parseCountable } from '@/lib/web-sites/count-up';
import { prefersReducedMotion } from './use-offscreen';

const DURATION_MS = 1600;

/**
 * Cifra que cuenta desde cero la primera vez que entra en pantalla («Cifras»
 * con el contador encendido). El HTML del servidor trae el texto final (sin
 * JavaScript, o para buscadores, se ve la cifra real) y el lector de pantalla
 * lee siempre el texto final, nunca los cuadros intermedios. Si la cifra ya
 * se ve al abrir la página, o la persona pidió menos movimiento, no cuenta.
 */
export default function CountUp({ value }: { value: string }) {
  const countable = useMemo(() => parseCountable(value), [value]);
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || !countable || typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) return;
    let frame = 0;
    let first = true;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      const startsVisible = first;
      first = false;
      if (!entry) return;
      if (!entry.isIntersecting) {
        // Fuera de pantalla al cargar: espera en cero hasta que aparezca.
        if (startsVisible) setShown(formatCountable(countable, 0));
        return;
      }
      observer.disconnect();
      if (startsVisible) return;
      const start = performance.now();
      const tick = (now: number) => {
        const progress = (now - start) / DURATION_MS;
        setShown(progress >= 1 ? value : formatCountable(countable, countable.target * countEase(progress)));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      setShown(value);
    };
  }, [countable, value]);

  return (
    <span ref={ref} className="ws-count">
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
