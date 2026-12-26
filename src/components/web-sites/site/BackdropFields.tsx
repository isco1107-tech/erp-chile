import type { CSSProperties } from 'react';
import LoopBox from './LoopBox';

/**
 * Fondos vivos de una sección: cielo de estrellas, olas, haces de luz,
 * horizonte retro, confeti y nieve. Como la aurora y los pétalos: detrás del
 * contenido, `aria-hidden`, solo `transform`/`opacity`, en pausa fuera de
 * pantalla (`LoopBox`) y quietos con «reducir movimiento» (`site-css-fx.ts`).
 * Las posiciones salen de una fórmula fija, nunca de `Math.random`: el
 * servidor y el navegador pintan lo mismo.
 */

const vars = (values: Record<`--${string}`, string | number>) => values as CSSProperties;

const COMETS = [
  { x: 78, y: 12, delay: -2 },
  { x: 52, y: 30, delay: -7.5 },
];

export function StarField() {
  return (
    <LoopBox className="ws-sky">
      <span className="ws-sky-layer" />
      <span className="ws-sky-layer ws-sky-2" />
      <span className="ws-sky-layer ws-sky-3" />
      {COMETS.map((comet) => (
        <span key={comet.x} className="ws-comet" style={vars({ '--x': `${comet.x}%`, '--y': `${comet.y}%`, '--d': `${comet.delay}s` })} />
      ))}
    </LoopBox>
  );
}

/** Cada ola repite su dibujo en dos mitades iguales: al correr media imagen, el giro no se nota. */
const WAVES = [
  'M0,70 C150,20 300,120 450,70 S750,20 900,70 S1050,120 1200,70 C1350,20 1500,120 1650,70 S1950,20 2100,70 S2250,120 2400,70 L2400,140 L0,140 Z',
  'M0,80 C200,130 400,30 600,80 S1000,130 1200,80 C1400,130 1600,30 1800,80 S2200,130 2400,80 L2400,140 L0,140 Z',
  'M0,90 C100,60 200,120 300,90 S500,60 600,90 S800,120 900,90 S1100,60 1200,90 C1300,60 1400,120 1500,90 S1700,60 1800,90 S2000,120 2100,90 S2300,60 2400,90 L2400,140 L0,140 Z',
];

export function WaveField() {
  return (
    <LoopBox className="ws-waves">
      {WAVES.map((d) => (
        <svg key={d} viewBox="0 0 2400 140" preserveAspectRatio="none" focusable="false">
          <path d={d} />
        </svg>
      ))}
    </LoopBox>
  );
}

const BEAMS = [
  { x: 2, width: 26, from: -26, to: -8, duration: 11, delay: -3 },
  { x: 26, width: 20, from: 14, to: -10, duration: 14, delay: -8 },
  { x: 52, width: 24, from: -12, to: 16, duration: 12, delay: -5 },
  { x: 74, width: 26, from: 8, to: 28, duration: 15, delay: -11 },
];

export function BeamField() {
  return (
    <LoopBox className="ws-beams">
      {BEAMS.map((beam) => (
        <span
          key={beam.x}
          className="ws-beam"
          style={vars({ '--x': `${beam.x}%`, '--s': `${beam.width}%`, '--a': `${beam.from}deg`, '--b': `${beam.to}deg`, '--t': `${beam.duration}s`, '--d': `${beam.delay}s` })}
        />
      ))}
    </LoopBox>
  );
}

export function HorizonField() {
  return (
    <LoopBox className="ws-horizon">
      <span className="ws-horizon-sun" />
      <span className="ws-horizon-floor">
        <span className="ws-horizon-grid" />
      </span>
      <span className="ws-horizon-haze" />
    </LoopBox>
  );
}

const PIECES = 22;

/** Confeti (rectángulos de colores que giran) o nieve (copos suaves). */
export function FallField({ kind }: { kind: 'confetti' | 'snow' }) {
  const confetti = kind === 'confetti';
  return (
    <LoopBox className="ws-fall">
      {Array.from({ length: PIECES }, (_, i) => (
        <span
          key={i}
          className={confetti ? `ws-flake ws-confetto ws-confetto-${i % 4}` : 'ws-flake'}
          style={vars({
            '--x': `${(i * 41 + 7) % 100}%`,
            '--y': (i * 29 + 5) % 96,
            '--s': `${confetti ? 9 + ((i * 5) % 7) : 6 + ((i * 7) % 11)}px`,
            '--t': `${(confetti ? 8 : 13) + ((i * 3) % 9)}s`,
            '--d': `${-((i * 7) % 19)}s`,
            '--dx': `${((i * 37) % 120) - 60}px`,
            '--r': `${confetti ? 220 + ((i * 53) % 300) : 40}deg`,
          })}
        />
      ))}
    </LoopBox>
  );
}
