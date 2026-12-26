'use client';

import { useEffect, useRef } from 'react';
import { FESTIVAL_RIBBONS as RIBBONS, FESTIVAL_STAR as STAR } from '@/lib/events/festival-art';
import type { HostEventView } from '@/lib/events/pageant-host-event';
import { Arrow, Calendar, Pin, Tiara } from './icons';
import { CountUp, StageLights, Words } from './motion/StageEffects';

/**
 * Escenario del estilo «Festival»: las cintas de luz del fondo, la estrella de
 * ocho puntas en neón que lleva la corona al centro y la franja del evento
 * anfitrión. Todo es geometría propia dibujada en SVG (ninguna imagen ni logo
 * de un evento en particular) y toma los colores de las variables del sitio.
 *
 * Fluidez: el dibujo es fijo y lo que se mueve son capas HTML completas con
 * `transform`/`opacity`. El resplandor son trazos anchos y transparentes, nunca
 * un `filter` (ver `tests/pageant-styles-perf.test.ts`).
 */

/** Estrella chica: de línea como marca de la barra superior y el pie, y rellena en la cinta (de línea no se leería). */
export function StarMark({ className, filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg className={className} viewBox="-108 -108 216 216" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="9" strokeLinejoin="miter" aria-hidden="true">
      <path d={STAR.outer} />
      {!filled && <path d={STAR.mark} />}
    </svg>
  );
}

/** Fondo de la portada: halos de color, cinta de luz y, con el movimiento completo, los focos. Decorativo. */
export function FestivalBackdrop({ lights = false }: { lights?: boolean }) {
  return (
    <div className="pgs-fest-sky" aria-hidden="true">
      <span className="pgs-fest-halo" />
      <svg className="pgs-fest-ribbon" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="pgs-fest-light" x1="0" y1="900" x2="1600" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--r-1)" />
            <stop offset="0.3" stopColor="var(--r-2)" />
            <stop offset="0.55" stopColor="var(--r-3)" />
            <stop offset="0.8" stopColor="var(--r-4)" />
            <stop offset="1" stopColor="var(--r-5)" />
          </linearGradient>
        </defs>
        {RIBBONS.map(({ strands, body }, ribbon) => (
          <g key={ribbon} stroke="url(#pgs-fest-light)" strokeWidth="1.3" opacity={ribbon === 0 ? 1 : 0.6}>
            <path d={body} fill="url(#pgs-fest-light)" stroke="none" opacity="0.26" />
            {strands.map((d, i) => (
              <path key={i} d={d} opacity={i === 0 || i === strands.length - 1 ? 1 : 0.42} strokeWidth={i === 0 ? 2.6 : undefined} />
            ))}
          </g>
        ))}
      </svg>
      {lights && <StageLights />}
      <span className="pgs-fest-veil" />
    </div>
  );
}

/** La estrella se inclina hacia el puntero (solo con mouse y sin «reducir movimiento»): escribe dos variables, el CSS hace el resto. */
function useTilt(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const star = ref.current;
    const stage = star?.closest<HTMLElement>('.pgs-hero');
    if (!enabled || !star || !stage || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    let frame = 0;
    const lean = (x: number, y: number) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        star.style.setProperty('--lean-x', x.toFixed(3));
        star.style.setProperty('--lean-y', y.toFixed(3));
      });
    };
    const onMove = (event: PointerEvent) => {
      const box = stage.getBoundingClientRect();
      lean(((event.clientX - box.left) / box.width) * 2 - 1, ((event.clientY - box.top) / box.height) * 2 - 1);
    };
    const onLeave = () => lean(0, 0);
    stage.addEventListener('pointermove', onMove, { passive: true });
    stage.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }, [enabled]);
  return ref;
}

/** La estrella protagonista: neón de dos contornos, ecos que se abren como ondas de sonido y la corona al centro. */
export function FestivalStar({ still = false }: { still?: boolean }) {
  const ref = useTilt(!still);
  return (
    <div ref={ref} className="pgs-fest-star" aria-hidden="true">
      <span className="pgs-fest-glow" />
      {[1, 2, 3].map((echo) => (
        <svg key={echo} className={`pgs-fest-echo is-${echo}`} viewBox="-108 -108 216 216" fill="none">
          <path d={STAR.outer} />
        </svg>
      ))}
      <svg className="pgs-fest-neon" viewBox="-116 -116 232 232" fill="none" strokeLinejoin="miter" strokeMiterlimit="6">
        <defs>
          <linearGradient id="pgs-fest-neon" x1="-90" y1="-100" x2="90" y2="100" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--neon-1)" />
            <stop offset="0.45" stopColor="var(--neon-2)" />
            <stop offset="1" stopColor="var(--neon-3)" />
          </linearGradient>
          <radialGradient id="pgs-fest-core">
            <stop offset="0" stopColor="rgb(var(--glow-rgb))" stopOpacity="0.75" />
            <stop offset="1" stopColor="rgb(var(--night-rgb))" stopOpacity="0.5" />
          </radialGradient>
        </defs>
        <path d={STAR.outer} fill="rgb(var(--night-rgb))" opacity="0.5" />
        <path d={STAR.inner} fill="url(#pgs-fest-core)" />
        <g stroke="url(#pgs-fest-neon)">
          <g className="pgs-fest-bloom">
            <path d={STAR.outer} strokeWidth="24" opacity="0.06" />
            <path d={STAR.outer} strokeWidth="17" opacity="0.1" />
            <path d={STAR.outer} strokeWidth="11" opacity="0.18" />
            <path d={STAR.inner} strokeWidth="11" opacity="0.12" />
          </g>
          <path className="pgs-fest-line" pathLength="100" d={STAR.outer} strokeWidth="4.6" />
          <path className="pgs-fest-line is-thin" pathLength="100" d={STAR.middle} strokeWidth="0.9" opacity="0.7" />
          <path className="pgs-fest-line is-inner" pathLength="100" d={STAR.inner} strokeWidth="2.6" />
        </g>
        {/* El filamento: una línea blanca fina dentro del tubo es lo que hace leer el trazo como luz. */}
        <path className="pgs-fest-line" pathLength="100" d={STAR.outer} stroke="#fff" strokeWidth="1.1" opacity="0.85" />
      </svg>
      <Tiara className="pgs-fest-tiara" />
    </div>
  );
}

/** Franja «En el marco de…»: el evento del que nace el certamen, su fecha y los días que faltan. */
export function HostEventBand({ host, editKey, show = false }: { host: HostEventView; editKey?: { 'data-edit-key'?: string }; show?: boolean }) {
  const counting = host.phase === 'upcoming';
  return (
    <section className="pgs-host" aria-labelledby="pgs-host-name" {...editKey}>
      <div className="pgs-wrap pgs-host-row" data-reveal={show ? '' : undefined}>
        <div className="pgs-host-body">
          <p className="pgs-host-kicker">En el marco de</p>
          <p id="pgs-host-name" className="pgs-host-name">
            {show ? <Words text={host.name} /> : host.name}
          </p>
          {(host.dates || host.venue) && (
            <p className="pgs-host-meta">
              {host.dates && (
                <span>
                  <Calendar className="pgs-inline-icon" />
                  <span>{host.dates}</span>
                </span>
              )}
              {host.venue && (
                <span>
                  <Pin className="pgs-inline-icon" />
                  <span>{host.venue}</span>
                </span>
              )}
            </p>
          )}
        </div>
        {(counting || host.phase === 'live' || host.href) && (
          <div className="pgs-host-side">
            {counting && (
              <p className="pgs-host-days">
                <span className="pgs-host-number">{show ? <CountUp value={String(host.daysLeft)} /> : host.daysLeft}</span>
                <span className="pgs-host-unit">
                  {host.daysLeft === 1 ? 'día' : 'días'} para el {host.startLabel}
                </span>
              </p>
            )}
            {host.phase === 'live' && (
              <p className="pgs-host-live">
                <span className="pgs-live-dot" aria-hidden="true" />
                Se vive ahora
              </p>
            )}
            {host.href && (
              <a className="pgs-link" href={host.href} target="_blank" rel="noopener noreferrer">
                Conoce el evento
                <Arrow className="pgs-btn-icon" />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
