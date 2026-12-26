'use client';

import { useEffect, useRef, type SVGProps } from 'react';
import { FESTIVAL_BLOOM, FESTIVAL_STAR_OUTSIDE, FESTIVAL_RIBBONS as RIBBONS, FESTIVAL_STAR as STAR, FESTIVAL_STAR_BAND as BAND } from '@/lib/events/festival-art';
import type { HostEventView } from '@/lib/events/pageant-host-event';
import { Arrow, Calendar, Instagram, Pin, Tiara } from './icons';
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

/** Estrella chica: de dos franjas como marca de la barra superior y el pie, y rellena en la cinta (de línea no se leería). */
export function StarMark({ className, filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg className={className} viewBox="-104 -104 208 208" fill="none" aria-hidden="true">
      {filled ? <path d={STAR.shape} fill="currentColor" /> : <StarBands stroke="currentColor" />}
    </svg>
  );
}

/** Las dos franjas de la estrella, del mismo grosor. */
function StarBands({ line, ...stroke }: { line?: string } & Pick<SVGProps<SVGGElement>, 'stroke' | 'strokeWidth' | 'opacity'>) {
  return (
    <g strokeWidth={BAND} strokeLinejoin="miter" strokeMiterlimit="6" {...stroke}>
      <path className={line} pathLength={line ? 100 : undefined} d={STAR.outer} />
      <path className={line && `${line} is-inner`} pathLength={line ? 100 : undefined} d={STAR.inner} />
    </g>
  );
}

/** En la portada: de qué evento es parte el certamen. Abre la página del evento; si no tiene, baja a la franja con la fecha y el recinto. */
export function HeroHostEvent({ host }: { host: HostEventView }) {
  return (
    <a
      data-pageant-item="inicio.host"
      className="pgs-hero-host pgs-rise"
      style={{ animationDelay: '0.73s' }}
      {...(host.href ? { href: host.href, target: '_blank', rel: 'noopener noreferrer' } : { href: '#evento-anfitrion' })}
    >
      <StarMark className="pgs-hero-host-mark" />
      <span>
        <span className="pgs-hero-host-lead">Es {host.link}</span>
        <span className="pgs-hero-host-name">
          {host.name}
          {host.href && <Arrow className="pgs-hero-host-go" />}
        </span>
      </span>
    </a>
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

/** Lo que rodea a la protagonista: el halo, los ecos que se abren como ondas de sonido y el resplandor de color. */
function StarGlow({ outside = false }: { outside?: boolean }) {
  return (
    <>
      {!outside && <span className="pgs-fest-glow" />}
      {[1, 2, 3].map((echo) => (
        <svg key={echo} className={`pgs-fest-echo is-${echo}`} viewBox="-104 -104 208 208" fill="none">
          <path d={STAR.shape} />
        </svg>
      ))}
      <svg className="pgs-fest-bloom" viewBox="-104 -104 208 208" fill="none" strokeLinejoin="round">
        <defs>
          <linearGradient id="pgs-fest-aura" x1="-90" y1="-70" x2="90" y2="80" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--aura-1)" />
            <stop offset="0.5" stopColor="var(--aura-2)" />
            <stop offset="1" stopColor="var(--aura-3)" />
          </linearGradient>
          {outside && (
            <clipPath id="pgs-fest-outside">
              <path d={FESTIVAL_STAR_OUTSIDE} clipRule="evenodd" />
            </clipPath>
          )}
        </defs>
        <g stroke="url(#pgs-fest-aura)" clipPath={outside ? 'url(#pgs-fest-outside)' : undefined}>
          {FESTIVAL_BLOOM.map(({ width, opacity }) => (
            <path key={width} d={STAR.outer} strokeWidth={width} opacity={opacity} />
          ))}
        </g>
      </svg>
    </>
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

/**
 * El símbolo propio del certamen en el lugar de la estrella: conserva el
 * resplandor y los ecos del estilo, y cada tanto lo cruza un destello recortado
 * con su misma silueta.
 */
export function FestivalLogo({ src, still = false }: { src: string; still?: boolean }) {
  const ref = useTilt(!still);
  const outline = `url(${JSON.stringify(src)}) center / contain no-repeat`;
  return (
    <div ref={ref} className="pgs-fest-star is-logo" aria-hidden="true">
      <StarGlow outside />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="pgs-fest-logo" src={src} alt="" fetchPriority="high" />
      {!still && <span className="pgs-fest-glint" style={{ mask: outline, WebkitMask: outline }} />}
    </div>
  );
}

/**
 * La estrella protagonista: dos franjas de neón iguales, el resplandor de color
 * alrededor, una luz que las recorre sin parar, ecos que se abren como ondas de
 * sonido y la corona en el centro, que la estrella deja vacío.
 */
export function FestivalStar({ still = false }: { still?: boolean }) {
  const ref = useTilt(!still);
  return (
    <div ref={ref} className="pgs-fest-star" aria-hidden="true">
      <StarGlow />
      <svg className="pgs-fest-neon" viewBox="-104 -104 208 208" fill="none">
        <defs>
          <linearGradient id="pgs-fest-neon" x1="-80" y1="-100" x2="80" y2="100" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--neon-1)" />
            <stop offset="0.5" stopColor="var(--neon-2)" />
            <stop offset="1" stopColor="var(--neon-3)" />
          </linearGradient>
          <radialGradient id="pgs-fest-core" cx="0" cy="0" r="62" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="rgb(var(--glow-rgb))" stopOpacity="0.5" />
            <stop offset="1" stopColor="rgb(var(--night-rgb))" stopOpacity="0.2" />
          </radialGradient>
        </defs>
        <path d={STAR.shape} fill="rgb(var(--night-rgb))" opacity="0.72" />
        <path d={STAR.shape} fill="url(#pgs-fest-core)" />
        <StarBands line="pgs-fest-line" stroke="url(#pgs-fest-neon)" />
      </svg>
      <span className="pgs-fest-shine" />
      <Tiara className="pgs-fest-tiara" />
    </div>
  );
}

/** Franja «Este certamen es parte de…»: el evento del que nace el certamen, su fecha y los días que faltan. */
export function HostEventBand({ host, editKey, show = false }: { host: HostEventView; editKey?: { 'data-edit-key'?: string }; show?: boolean }) {
  const counting = host.phase === 'upcoming';
  const name = show ? <Words text={host.name} /> : host.name;
  return (
    <section id="evento-anfitrion" className="pgs-host" aria-labelledby="pgs-host-name" {...editKey}>
      <div className="pgs-wrap pgs-host-row" data-reveal={show ? '' : undefined}>
        <div className="pgs-host-body">
          <p className="pgs-host-kicker">Este certamen es {host.link}</p>
          <p id="pgs-host-name" className="pgs-host-name">
            {host.href ? (
              <a href={host.href} target="_blank" rel="noopener noreferrer">
                {name}
              </a>
            ) : (
              name
            )}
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
        {(counting || host.phase === 'live' || host.href || host.instagram) && (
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
            {(host.href || host.instagram) && (
              <div className="pgs-host-links">
                {host.href && (
                  <a className="pgs-link" href={host.href} target="_blank" rel="noopener noreferrer">
                    Conoce el evento
                    <Arrow className="pgs-btn-icon" />
                  </a>
                )}
                {host.instagram && (
                  <a className="pgs-link pgs-host-insta" href={`https://www.instagram.com/${host.instagram}/`} target="_blank" rel="noopener noreferrer" aria-label={`Instagram del evento: @${host.instagram}`}>
                    <Instagram className="pgs-btn-icon" />@{host.instagram}
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
