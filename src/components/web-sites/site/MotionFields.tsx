'use client';

import { useRef, type CSSProperties } from 'react';
import { useOffscreen } from './use-offscreen';

/**
 * Texturas que se mueven detrás del contenido de una sección: «Aurora»
 * (manchas de los colores del tema que flotan, como los fondos de los sitios
 * hechos con IA) y «Burbujas de luz» (círculos suaves que suben). Solo animan
 * `transform`/`opacity` (los degradados ya vienen difuminados: nada de
 * `filter: blur`), se pausan fuera de pantalla y con «reducir movimiento»
 * quedan quietas. Posiciones fijas, nunca `Math.random`: el servidor y el
 * navegador pintan lo mismo.
 */
export function AuroraField() {
  const ref = useRef<HTMLDivElement>(null);
  useOffscreen(ref);
  return (
    <div ref={ref} aria-hidden="true" className="ws-aurora" data-offscreen="">
      <span className="ws-aurora-blob ws-aurora-1" />
      <span className="ws-aurora-blob ws-aurora-2" />
      <span className="ws-aurora-blob ws-aurora-3" />
    </div>
  );
}

const ORBS: ReadonlyArray<{
  x: number;
  y: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
}> = [
  { x: 6, y: 20, size: 46, delay: 0, duration: 17, drift: 30 },
  { x: 17, y: 70, size: 22, delay: -6, duration: 13, drift: -20 },
  { x: 29, y: 40, size: 64, delay: -11, duration: 21, drift: 40 },
  { x: 43, y: 85, size: 18, delay: -3, duration: 12, drift: 15 },
  { x: 55, y: 12, size: 38, delay: -8, duration: 19, drift: -35 },
  { x: 66, y: 55, size: 26, delay: -14, duration: 15, drift: 25 },
  { x: 78, y: 30, size: 56, delay: -5, duration: 22, drift: -30 },
  { x: 90, y: 75, size: 30, delay: -10, duration: 16, drift: 20 },
];

export function OrbField() {
  const ref = useRef<HTMLDivElement>(null);
  useOffscreen(ref);
  return (
    <div ref={ref} aria-hidden="true" className="ws-orbs" data-offscreen="">
      {ORBS.map((orb, index) => (
        <span
          key={index}
          className="ws-orb"
          style={
            {
              '--x': `${orb.x}%`,
              '--y': orb.y,
              '--s': `${orb.size}px`,
              '--d': `${orb.delay}s`,
              '--t': `${orb.duration}s`,
              '--dx': `${orb.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
