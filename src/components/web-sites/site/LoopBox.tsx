'use client';

import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useOffscreen } from './use-offscreen';

/**
 * Capa decorativa que se mueve sin fin (fondo «Aurora», «Burbujas de luz» o el
 * acercamiento lento de una foto de fondo): se pausa fuera de pantalla con
 * `data-offscreen`. Parte pausada (`data-offscreen` en el HTML del servidor)
 * y arranca cuando el navegador confirma que se ve.
 */
export default function LoopBox({ className, style, children }: { className: string; style?: CSSProperties; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useOffscreen(ref);
  return (
    <div ref={ref} aria-hidden="true" className={className} style={style} data-offscreen="">
      {children}
    </div>
  );
}
