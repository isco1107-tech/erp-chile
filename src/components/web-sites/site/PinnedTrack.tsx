'use client';

import { useEffect, useRef, type CSSProperties, type FocusEvent, type ReactNode } from 'react';

/**
 * «Recorrido horizontal»: en pantallas anchas y con movimiento, la fila queda
 * fija y avanza de lado a medida que se baja (CSS puro, `view-timeline`). En
 * el celular, sin soporte del navegador o con «reducir movimiento», es una
 * fila que se desliza con el dedo, la rueda o el teclado.
 *
 * Si el contenido es más alto que la pantalla (textos largos en un notebook
 * bajo), fijarlo dejaría fuera la parte de abajo: se marca `data-tall` y la
 * fila queda como en el celular.
 *
 * Con la fila fija, un enlace que aún no pasa por pantalla no se vería al
 * llegar con Tab: al recibir el foco se baja la página hasta su punto.
 */
export default function PinnedTrack({ label, heading, children, count }: { label: string; heading: ReactNode; children: ReactNode; count: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const box = outer.current;
    const pin = box?.querySelector<HTMLElement>('.ws-hs-pin');
    if (!box || !pin) return;
    const measure = () => {
      box.removeAttribute('data-tall');
      const style = getComputedStyle(pin);
      // `min-height` es el alto de la pantalla; si la fila lo supera, no cabe.
      if (style.position === 'sticky' && pin.offsetHeight > Number.parseFloat(style.minHeight) + 1) box.setAttribute('data-tall', '');
    };
    measure();
    window.addEventListener('resize', measure);
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener('resize', measure);
  }, [count]);

  const onFocus = (event: FocusEvent) => {
    const box = outer.current;
    const row = track.current;
    const item = event.target instanceof Element ? event.target.closest<HTMLElement>('.ws-hs-item') : null;
    if (!box || !row || !item || getComputedStyle(row).animationName === 'none') return;
    const view = row.parentElement?.clientWidth ?? 0;
    const seen = item.getBoundingClientRect();
    if (seen.left >= 0 && seen.right <= window.innerWidth) return;
    const travel = row.scrollWidth - view;
    if (travel <= 0) return;
    const progress = Math.min(1, Math.max(0, (item.offsetLeft + item.offsetWidth / 2 - view / 2) / travel));
    const top = box.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + progress * (box.offsetHeight - window.innerHeight) });
  };

  return (
    <div ref={outer} className="ws-hs" style={{ '--n': Math.min(12, count) } as CSSProperties}>
      <div className="ws-hs-pin">
        {heading && <div className="ws-hs-head">{heading}</div>}
        <div className="ws-hs-view" role="region" aria-label={label} tabIndex={0}>
          <ul ref={track} className="ws-hs-track" onFocus={onFocus}>
            {children}
          </ul>
        </div>
      </div>
      <div aria-hidden="true" className="ws-pin-space" />
    </div>
  );
}
