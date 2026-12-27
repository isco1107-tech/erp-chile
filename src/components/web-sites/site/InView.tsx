'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Espera a que su contenido entre en pantalla para dejar correr su animación
 * (títulos de sección con efecto). El HTML del servidor va sin marca, así que
 * sin JavaScript el título se ve de inmediato; al montar, si aún no se ve,
 * pone `data-fx="wait"` y el CSS lo deja oculto hasta que aparece. La marca
 * vive en un atributo que React no maneja: un repintado nunca la borra ni
 * deja el título escondido. Sin `data-motion` o con «reducir movimiento», el
 * CSS ignora la marca.
 */
export default function InView({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        el.removeAttribute('data-fx');
        observer.disconnect();
      } else {
        el.setAttribute('data-fx', 'wait');
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.removeAttribute('data-fx');
    };
  }, []);

  return (
    <span ref={ref} className="block">
      {children}
    </span>
  );
}
