'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { Img } from './parts';
import { prefersReducedMotion, useOffscreen } from './use-offscreen';

/** Segundos que se ve cada diapositiva cuando pasan solas. */
export const SHOWCASE_SECONDS = 7;

export interface ShowcaseSlide {
  /** Contenido ya armado de la diapositiva (foto, velo, titular y botones). */
  content: ReactNode;
  /** Titular corto para su pestaña de abajo. */
  title: string;
  /** Miniatura de la pestaña (ya revisada con `safeImageSrc`), o `null`. */
  thumb: string | null;
}

/**
 * Portada «Vitrina», como la de un canal de TV: diapositivas a pantalla
 * completa, una sobre otra, que se funden entre sí, con pestañas abajo que
 * muestran cuánto falta para la siguiente.
 *
 * El avance lo marca la animación de la barra de la pestaña activa (al
 * terminar, pasa a la siguiente), así la barra y el cambio siempre coinciden
 * y pausar es solo detener esa animación. Pasan solas únicamente con
 * `data-motion` en el sitio, sin `data-still` y sin «reducir movimiento»
 * (el CSS tampoco anima la barra en esos casos); se pausan fuera de pantalla,
 * con el foco del teclado dentro, con la pestaña del navegador oculta y con el
 * botón de pausa (WCAG 2.2.2). Las diapositivas que no se ven quedan con
 * `visibility: hidden`: ni el teclado ni el lector de pantalla pasan por ellas.
 */
export default function HeroShowcase({ slides, label }: { slides: ShowcaseSlide[]; label: string }) {
  const root = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const [hidden, setHidden] = useState(false);
  const count = slides.length;

  useOffscreen(root);

  useEffect(() => {
    const el = root.current;
    setAuto(count > 1 && Boolean(el?.closest('[data-motion]')) && !el?.closest('[data-still]') && !prefersReducedMotion());
  }, [count]);

  useEffect(() => {
    const update = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  if (count === 0) return null;
  const active = Math.min(index, count - 1);
  const paused = userPaused || focusInside || hidden;
  const go = (next: number) => setIndex(((next % count) + count) % count);

  return (
    <div
      ref={root}
      role="region"
      aria-roledescription="carrusel"
      aria-label={label}
      className="ws-show"
      data-paused={paused ? '' : undefined}
      style={{ '--ws-show-s': `${SHOWCASE_SECONDS}s` } as CSSProperties}
      onFocus={() => setFocusInside(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusInside(false);
      }}
    >
      <div
        className="ws-show-stack"
        aria-live={auto && !paused ? 'off' : 'polite'}
        onPointerDown={(event) => {
          swipe.current = event.pointerType === 'mouse' ? null : event.clientX;
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (start === null || count < 2) return;
          const delta = event.clientX - start;
          if (Math.abs(delta) > 50) go(active + (delta < 0 ? 1 : -1));
        }}
      >
        {slides.map((slide, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="diapositiva"
            aria-label={`${i + 1} de ${count}`}
            className="ws-show-slide"
            aria-hidden={i === active ? undefined : true}
            data-active={i === active ? '' : undefined}
          >
            {slide.content}
          </div>
        ))}
      </div>

      {count > 1 && (
        <div className="ws-show-nav ws-tone-dark">
          <div className="mx-auto flex max-w-[var(--ws-max)] items-end gap-3 px-5 @2xl:gap-5 @2xl:px-8">
            {/* La pausa va a la izquierda: a la derecha, en el celular, la tapa el botón flotante de WhatsApp. */}
            {auto && (
              <button
                type="button"
                className="ws-cbtn ws-show-pause shrink-0"
                aria-pressed={userPaused}
                aria-label={userPaused ? 'Reanudar la portada' : 'Pausar la portada'}
                title={userPaused ? 'Reanudar' : 'Pausar'}
                onClick={(event) => {
                  event.stopPropagation();
                  setUserPaused((value) => !value);
                }}
              >
                {userPaused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
              </button>
            )}
            <ul className="flex min-w-0 flex-1 gap-2 @2xl:gap-4">
              {slides.map((slide, i) => (
                <li key={i} className="min-w-0 flex-1">
                  <button
                    type="button"
                    className="ws-show-tab"
                    aria-current={i === active ? 'true' : undefined}
                    aria-label={`Ver ${i + 1} de ${count}: ${slide.title}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      go(i);
                    }}
                  >
                    <span aria-hidden="true" className="ws-show-track">
                      <span
                        key={i === active ? `run-${active}` : 'idle'}
                        className="ws-show-bar"
                        data-run={auto && i === active ? '' : undefined}
                        onAnimationEnd={(event) => {
                          if (event.target === event.currentTarget && event.animationName === 'ws-show-bar') go(active + 1);
                        }}
                      />
                    </span>
                    <span aria-hidden="true" className="mt-3 hidden items-center gap-3 @5xl:flex">
                      {slide.thumb && <Img src={slide.thumb} alt="" className="ws-show-thumb" />}
                      {/* Recorte a dos líneas: el titular completo está en la diapositiva y en la etiqueta del botón. */}
                      <span className="ws-show-tab-text" data-truncate="">
                        {slide.title}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
