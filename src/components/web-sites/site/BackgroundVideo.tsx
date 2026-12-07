'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BackgroundVideoSource } from '@/lib/web-sites/urls';
import { prefersReducedMotion, useOffscreen } from './use-offscreen';

/** Proporción del reproductor de YouTube/Vimeo; se agranda un poco para que sus bordes no se vean. */
const PLAYER_RATIO = 16 / 9;
const PLAYER_BLEED = 1.18;

function wantsSavedData(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

/**
 * Video de fondo de una sección: mudo, en bucle y sin controles, detrás del
 * velo que oscurece para que el texto se lea.
 *
 * - El HTML del servidor NO trae el video: se ve la imagen de espera (la pinta
 *   `SectionFrame`) y el video se monta después, así no frena la carga ni
 *   compite con la foto principal. Con «reducir movimiento» o «ahorro de
 *   datos» no se monta nunca.
 * - Un archivo subido se pausa fuera de pantalla; el de YouTube/Vimeo se monta
 *   solo mientras la sección está cerca de verse.
 * - Botón «Pausar video de fondo» (WCAG 2.2.2: lo que se mueve solo más de 5
 *   segundos se puede detener). La elección vale para esa sección.
 */
export default function BackgroundVideo({ source, motionClass }: { source: BackgroundVideoSource; motionClass?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    // Se decide en el navegador: el servidor no sabe si la persona pidió menos movimiento.
    const decide = () => setEnabled(!prefersReducedMotion() && !wantsSavedData());
    decide();
  }, []);

  useOffscreen(box, setVisible);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (visible && !paused) void el.play().catch(() => undefined);
    else el.pause();
  }, [visible, paused, enabled]);

  useEffect(() => {
    const el = box.current;
    if (!el || source.kind === 'file' || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      // Cubrir la franja como `object-fit: cover`.
      const cover = width / Math.max(height, 1) > PLAYER_RATIO ? { width, height: width / PLAYER_RATIO } : { width: height * PLAYER_RATIO, height };
      setSize({
        width: Math.ceil(cover.width * PLAYER_BLEED),
        height: Math.ceil(cover.height * PLAYER_BLEED),
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [source.kind]);

  const showPlayer = enabled && !paused && visible && size !== null;

  return (
    <>
      <div ref={box} aria-hidden="true" className={motionClass ? `ws-bgv ${motionClass}` : 'ws-bgv'} data-offscreen="">
        {enabled && source.kind === 'file' && (
          <video ref={video} className="ws-bgv-media" muted loop playsInline autoPlay preload="metadata" tabIndex={-1} disablePictureInPicture>
            <source src={source.src} type={source.type} />
          </video>
        )}
        {source.kind !== 'file' && showPlayer && (
          <iframe
            className="ws-bgv-frame"
            src={source.embedUrl}
            title="Video de fondo"
            tabIndex={-1}
            loading="lazy"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            style={{ width: size.width, height: size.height }}
          />
        )}
      </div>
      {enabled && (
        <button
          type="button"
          className="ws-bgv-toggle"
          aria-pressed={paused}
          aria-label={paused ? 'Reproducir video de fondo' : 'Pausar video de fondo'}
          title={paused ? 'Reproducir video de fondo' : 'Pausar video de fondo'}
          onClick={(event) => {
            event.stopPropagation();
            setPaused((value) => !value);
          }}
        >
          {paused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
        </button>
      )}
    </>
  );
}
