'use client';

import { useEffect, useRef, type CSSProperties, type FocusEvent, type ReactNode } from 'react';

/** Quien hace el scroll: la página o, en la vista previa del editor, su caja. */
function scrollBoxOf(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return null;
}

/**
 * Escenas que se quedan fijas mientras se baja (actos, pasarela, recorrido).
 * El CSS solo las fija con `data-ready`: sin JavaScript, con «reducir
 * movimiento» o sin `data-motion` son una sección normal, una cosa bajo otra.
 *
 * Aquí se calculan dos cosas que el CSS no sabe:
 * - cuánto debe subir cada escena (`[data-pin]`) antes de fijarse (`--top`):
 *   si su contenido es más alto que la pantalla, se fija al llegar a su final
 *   y así nada queda sin poder leerse;
 * - si el foco del teclado cae en un panel que ya tapó el siguiente, se sube
 *   hasta que se vea (WCAG 2.4.11).
 */
export default function Pinned({ className, style, children }: { className: string; style?: CSSProperties; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const stages = Array.from(el.querySelectorAll<HTMLElement>('[data-pin]'));
    const box = scrollBoxOf(el);
    const measure = () => {
      const height = box ? box.clientHeight : window.innerHeight;
      for (const stage of stages) stage.style.setProperty('--top', `${Math.min(0, Math.round(height - stage.offsetHeight))}px`);
    };
    const observer = new ResizeObserver(measure);
    for (const stage of stages) observer.observe(stage);
    window.addEventListener('resize', measure);
    el.setAttribute('data-ready', '');
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      el.removeAttribute('data-ready');
    };
  }, []);

  const uncover = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.target.closest('[data-pin]')?.parentElement?.nextElementSibling;
    if (!next || !event.currentTarget.contains(next)) return;
    const top = next.getBoundingClientRect().top;
    if (event.target.getBoundingClientRect().bottom <= top) return;
    const box = scrollBoxOf(event.currentTarget);
    if (box) box.scrollBy({ top: top - box.getBoundingClientRect().bottom });
    else window.scrollBy({ top: top - window.innerHeight });
  };

  return (
    <div ref={root} className={className} style={style} onFocus={uncover}>
      {children}
    </div>
  );
}
