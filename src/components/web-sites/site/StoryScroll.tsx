'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * «Relato»: la foto queda fija a un lado y cambia según la idea que se está
 * leyendo. Cada idea lleva además su propia foto, que es la que se ve en el
 * celular (`.ws-story-inline`); la pila fija es un duplicado decorativo.
 * La idea activa es la que cruza la mitad de la pantalla.
 */
export default function StoryScroll({ shots, children }: { shots: ReactNode[]; children: ReactNode[] }) {
  const list = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const items = list.current ? [...list.current.children] : [];
    if (items.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entered = entries.filter((entry) => entry.isIntersecting).pop();
        if (entered) setActive(Math.max(0, items.indexOf(entered.target)));
      },
      { rootMargin: '-49% 0px -49% 0px' },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [children.length]);

  return (
    <div className="ws-story">
      <div aria-hidden="true" className="ws-story-media">
        <div className="ws-story-stack">
          {shots.map((shot, index) => (
            <div key={index} className="ws-story-shot" data-active={index === active ? '' : undefined}>
              {shot}
            </div>
          ))}
        </div>
      </div>
      <ol ref={list}>
        {children.map((child, index) => (
          <li key={index} className="ws-story-item text-left">
            {child}
          </li>
        ))}
      </ol>
    </div>
  );
}
