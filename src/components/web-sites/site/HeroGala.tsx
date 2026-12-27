'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GalaColors, GalaHandle } from './gala/gala-scene';
import TiaraDrawing from './gala/TiaraDrawing';
import { prefersReducedMotion, wantsSavedData } from './use-offscreen';

/** Pórticos de neón del escenario dibujado: tamaño respecto de la corona y brillo. */
const PORTALS = [
  { size: 0.86, glow: 0.4 },
  { size: 1.12, glow: 0.55 },
  { size: 1.5, glow: 0.75 },
  { size: 2.1, glow: 1 },
] as const;

/**
 * Portada «Gala»: un escenario con telón, pórticos de neón y una corona de oro
 * que se teje sola bajo los focos.
 *
 * El HTML del servidor trae el escenario DIBUJADO (CSS y un SVG): es lo que se
 * ve sin JavaScript, con «reducir movimiento», con ahorro de datos, sin WebGL,
 * en el editor y en las miniaturas. La escena 3D (`gala/gala-scene.ts`, unos
 * 12 kB) se descarga después de cargar la página, solo con `data-motion`, y
 * reemplaza al dibujo cuando ya pintó su primer cuadro: el título nunca espera
 * por ella. El telón de los dos parte cerrado, así que el cambio no se nota;
 * si la escena llega tarde (el dibujado ya se abrió), entra con la función
 * empezada en vez de volver a cerrarlo.
 *
 * Se detiene fuera de pantalla y con la pestaña oculta, y tiene botón de pausa
 * (WCAG 2.2.2).
 */
export default function HeroGala({ colors, children }: { colors: GalaColors; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const drape = useRef<HTMLSpanElement>(null);
  const scene = useRef<GalaHandle | null>(null);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const { background, accent, velvet } = colors;

  useEffect(() => {
    const el = root.current;
    if (!el?.closest('[data-motion]') || el.closest('[data-still]') || prefersReducedMotion() || wantsSavedData()) return;
    let gone = false;
    const start = async () => {
      const { startGala } = await import('./gala/gala-scene');
      const canvas = surface.current;
      const box = slot.current;
      if (gone || !canvas || !box) return;
      const curtain = drape.current && getComputedStyle(drape.current).transform;
      const closed = curtain && curtain !== 'none' ? new DOMMatrixReadOnly(curtain).a > 0.98 : false;
      scene.current = startGala({
        canvas,
        slot: box,
        colors: { background, accent, velvet },
        built: !closed,
        onReady: () => setLive(true),
        onFail: () => setLive(false),
      });
    };
    const idle = 'requestIdleCallback' in window;
    const run = () => void start().catch(() => undefined);
    const ticket = idle ? window.requestIdleCallback(run, { timeout: 400 }) : window.setTimeout(run, 60);
    return () => {
      gone = true;
      if (idle) window.cancelIdleCallback(ticket);
      else window.clearTimeout(ticket);
      scene.current?.stop();
      scene.current = null;
      setLive(false);
      setPaused(false);
    };
  }, [background, accent, velvet]);

  return (
    <div ref={root} className="ws-gala ws-tone-dark" data-scene={live ? 'on' : undefined} style={{ '--ws-velvet': velvet } as CSSProperties}>
      <div aria-hidden="true" className="ws-gala-set">
        <span className="ws-beam ws-gala-beam" style={{ '--x': '22%', '--a': '-19deg' } as CSSProperties} />
        <span className="ws-beam ws-gala-beam" style={{ '--x': '78%', '--a': '19deg' } as CSSProperties} />
        <span className="ws-beam ws-gala-beam" style={{ '--x': '50%', '--a': '0deg' } as CSSProperties} />
      </div>
      <div ref={slot} aria-hidden="true" className="ws-gala-crown">
        {PORTALS.map((portal) => (
          <span key={portal.size} className="ws-portal ws-gala-portal" style={{ '--k': portal.size, '--o': portal.glow } as CSSProperties} />
        ))}
        <TiaraDrawing />
      </div>
      <span ref={drape} aria-hidden="true" className="ws-gala-drape ws-gala-drape-l" />
      <span aria-hidden="true" className="ws-gala-drape ws-gala-drape-r" />
      <span aria-hidden="true" className="ws-gala-floor" />
      <canvas ref={surface} aria-hidden="true" className="ws-gala-canvas" />
      {children}
      {live && (
        <button
          type="button"
          className="ws-cbtn ws-gala-pause"
          aria-pressed={paused}
          aria-label={paused ? 'Reanudar la portada' : 'Pausar la portada'}
          title={paused ? 'Reanudar' : 'Pausar'}
          onClick={(event) => {
            event.stopPropagation();
            scene.current?.pause(!paused);
            setPaused(!paused);
          }}
        >
          {paused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
        </button>
      )}
    </div>
  );
}
