'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { safeImageSrc } from '@/lib/web-sites/urls';

export interface LightboxImage {
  src: string;
  alt: string;
  caption: string;
}

/**
 * Fotos que se abren en grande («Ampliar las fotos al tocarlas»). Cada foto de
 * la galería es un botón con `data-lb`; aquí hay un solo escuchador y un
 * `<dialog>` nativo, que ya trae el foco encerrado, Escape y la capa superior.
 * Flechas del teclado o de la pantalla para pasar de una a otra.
 */
export default function Lightbox({ images, children }: { images: LightboxImage[]; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  const image = index === null ? undefined : images[index];
  const src = safeImageSrc(image?.src);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (index !== null && !el.open) el.showModal();
    if (index === null && el.open) el.close();
  }, [index]);

  const open = (event: MouseEvent) => {
    const button = event.target instanceof Element ? event.target.closest('[data-lb]') : null;
    const next = Number(button?.getAttribute('data-lb') ?? NaN);
    if (Number.isInteger(next) && images[next]) setIndex(next);
  };
  const move = (step: number) => setIndex((current) => (current === null ? current : (current + step + images.length) % images.length));

  return (
    <div onClick={open}>
      {children}
      <dialog
        ref={dialog}
        className="ws-lb"
        aria-label="Foto ampliada"
        onClose={() => setIndex(null)}
        onClick={(event) => {
          event.stopPropagation();
          // Un toque fuera de la foto cierra.
          if (event.target instanceof Element && event.target.classList.contains('ws-lb-stage')) setIndex(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') move(1);
          if (event.key === 'ArrowLeft') move(-1);
        }}
      >
        {image && src && (
          <div className="ws-lb-stage">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={index} src={src} alt={image.alt} className="ws-lb-img" />
            <p className="ws-lb-caption" aria-live="polite">
              {image.caption || image.alt}
              {images.length > 1 && (
                <span className="block text-sm opacity-75">
                  {(index ?? 0) + 1} de {images.length}
                </span>
              )}
            </p>
          </div>
        )}
        <button type="button" className="ws-lb-btn" style={{ top: '.8rem', right: '.8rem' }} aria-label="Cerrar" onClick={() => setIndex(null)}>
          <X className="size-5" aria-hidden="true" />
        </button>
        {images.length > 1 && (
          <>
            <button type="button" className="ws-lb-btn" style={{ bottom: '1rem', left: '1rem' }} aria-label="Foto anterior" onClick={() => move(-1)}>
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button type="button" className="ws-lb-btn" style={{ bottom: '1rem', right: '1rem' }} aria-label="Foto siguiente" onClick={() => move(1)}>
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </>
        )}
      </dialog>
    </div>
  );
}
