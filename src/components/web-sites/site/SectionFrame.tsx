import type { ReactNode } from 'react';
import BackgroundVideo from './BackgroundVideo';
import CanvasScene from './CanvasScene';
import LoopBox from './LoopBox';
import { AuroraField, OrbField } from './MotionFields';
import PetalField from './PetalField';
import { BLOCK_INFO, type SectionShape, type WebSiteBlock } from '@/lib/web-sites/blocks';
import type { RenderCtx } from './context';
import { cx, Img } from './parts';
import { isScene, spacingClass, type Alignment, type SectionLook, type Tone } from './tone';

/** Borde inferior con forma: el área rellena es la sección siguiente (viewBox 1200×120). */
function shapePath(shape: Exclude<SectionShape, 'none'>): string {
  switch (shape) {
    case 'wave':
      return 'M0,70 C200,130 400,10 600,60 C800,110 1000,20 1200,70 L1200,120 L0,120 Z';
    case 'curve':
      return 'M0,120 Q600,-20 1200,120 Z';
    case 'slant':
      return 'M0,120 L1200,0 L1200,120 Z';
    case 'triangle':
      return 'M0,120 L600,8 L1200,120 Z';
    case 'steps':
      return 'M0,120 L0,90 L300,90 L300,60 L600,60 L600,30 L900,30 L900,0 L1200,0 L1200,120 Z';
    case 'zigzag': {
      const points = ['M0,120 L0,80'];
      for (let x = 0; x < 1200; x += 60) points.push(`L${x + 30},40 L${x + 60},80`);
      points.push('L1200,120 Z');
      return points.join(' ');
    }
  }
}

const WIDTH_CLASS = { auto: 'max-w-[var(--ws-max)]', narrow: 'max-w-3xl', wide: 'max-w-[80rem]' } as const;

interface FrameProps {
  ctx: RenderCtx;
  block: WebSiteBlock;
  anchor: string;
  look: SectionLook;
  align: Alignment;
  /** Contenido a ancho completo, sin el margen lateral (imagen "a todo el ancho"). */
  bleed?: boolean;
  /** Resplandor suave detrás del texto de una portada de color. */
  glow?: boolean;
  /** Va justo bajo un encabezado transparente: deja espacio para que no tape el contenido. */
  underHeader?: boolean;
  /** Tono de lo que viene después (otra sección o el pie): pinta el borde con forma. */
  nextTone?: Tone;
  /** Vista previa con edición por clic. */
  onSelect?: (blockId: string) => void;
  selected?: boolean;
  children: ReactNode;
}

/**
 * Franja de una sección: fondo (color del tema o foto con velo), espaciado,
 * alineación y, en la vista previa del editor, el contorno "Editar «…»" que
 * selecciona la sección. El título de la etiqueta es el nombre del tipo de
 * sección. Un clic en cualquier parte de la franja la selecciona; para el
 * teclado, la etiqueta es un botón real al que se llega con Tab.
 */
export default function SectionFrame({ ctx, block, anchor, look, align, bleed = false, glow = false, underHeader = false, nextTone, onSelect, selected = false, children }: FrameProps) {
  const label = block.style.canvas?.enabled && block.style.canvas.replaceContent ? 'Lienzo libre' : BLOCK_INFO[block.type].label;
  const { pattern, shape, width, bgMotion, reveal } = block.style;
  const motionClass = bgMotion === 'zoom' ? 'ws-kenburns' : bgMotion === 'parallax' ? 'ws-parallax' : undefined;
  const shaped = shape !== 'none' && nextTone !== undefined;
  const canvas = block.style.canvas;
  const canvasOverlay = canvas?.enabled && canvas.fitContent && !canvas.replaceContent;
  return (
    <section
      id={`${ctx.idPrefix}${anchor}`}
      data-block-id={block.id}
      data-ws-type={block.type}
      data-ws-variant={block.variant}
      data-reveal={reveal === 'auto' ? (isScene(block) ? 'none' : undefined) : reveal}
      className={cx('ws-section ws-bg', `ws-tone-${look.tone}`, spacingClass(block), underHeader && 'ws-under-header', shaped && 'ws-has-shape', onSelect && 'group/sec isolate cursor-pointer')}
      onClick={onSelect ? () => onSelect(block.id) : undefined}
    >
      {(look.image || look.video) && (
        <>
          {look.image && <BackgroundPhoto src={look.image} motionClass={look.video ? undefined : motionClass} />}
          {look.video && (
            <div className="ws-bg-clip">
              <BackgroundVideo source={look.video} motionClass={motionClass} />
            </div>
          )}
          <div aria-hidden="true" className="ws-scrim absolute inset-0" style={{ opacity: look.overlay / 100 }} />
        </>
      )}
      {look.fx && !look.image && <div aria-hidden="true" className={cx('ws-fx', look.fx === 'gradient' ? 'ws-fx-gradient' : 'ws-fx-soft')} />}
      {glow && !look.image && !look.fx && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,color-mix(in_srgb,var(--ws-accent)_38%,transparent),transparent_70%)] opacity-70" />
      )}
      {pattern === 'petals' && !look.image && <PetalField />}
      {pattern === 'aurora' && !look.image && <AuroraField />}
      {pattern === 'orbs' && !look.image && <OrbField />}
      {pattern !== 'none' && pattern !== 'petals' && pattern !== 'aurora' && pattern !== 'orbs' && !look.image && (
        <div aria-hidden="true" className={cx('ws-pattern', `ws-pat-${pattern}`)} />
      )}
      <div className={cx('ws-reveal relative mx-auto w-full', bleed ? 'px-0' : cx(WIDTH_CLASS[width], 'px-5 @2xl:px-8'), align === 'center' && 'text-center')}>
        {(!canvas?.enabled || !canvas.replaceContent) && children}
        {canvas?.enabled && !canvasOverlay && <CanvasScene canvas={canvas} ctx={ctx} blockId={block.id} />}
      </div>
      {canvasOverlay && <div className="pgs-canvas-overlay"><CanvasScene canvas={canvas} ctx={ctx} blockId={block.id} /></div>}
      {shaped && (
        <div aria-hidden="true" className={cx('ws-shape', `ws-tone-${nextTone}`)}>
          <svg viewBox="0 0 1200 120" preserveAspectRatio="none" focusable="false">
            <path d={shapePath(shape)} />
          </svg>
        </div>
      )}
      {onSelect && (
        <>
          <span
            aria-hidden="true"
            className={cx(
              'pointer-events-none absolute inset-0 z-20 opacity-0 ring-2 ring-inset ring-ring transition-opacity group-hover/sec:opacity-100',
              selected && 'opacity-100 ring-4'
            )}
          />
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSelect(block.id);
            }}
            className={cx(
              'absolute top-2 left-2 z-30 rounded-md bg-primary px-2.5 py-1 text-left text-xs font-semibold text-primary-foreground opacity-0 shadow-md outline-none transition-opacity group-hover/sec:opacity-100 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring',
              selected && 'opacity-100'
            )}
          >
            Editar «{label}»
          </button>
        </>
      )}
    </section>
  );
}

/**
 * Foto de fondo de la franja. Quieta, con «parallax» (se desplaza más lento que
 * la página; CSS con `animation-timeline: view()`) o con «acercamiento lento»
 * (se pausa fuera de pantalla). El recorte va con `overflow: clip`, que no
 * crea un contenedor de scroll: con `hidden`, el parallax mediría contra la
 * propia caja y no contra la página.
 */
function BackgroundPhoto({ src, motionClass }: { src: string; motionClass?: string }) {
  if (!motionClass) return <Img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" eager />;
  const photo = <Img src={src} alt="" className="ws-bg-media" eager />;
  return (
    <div aria-hidden="true" className="ws-bg-clip">
      {motionClass === 'ws-kenburns' ? <LoopBox className="ws-kenburns">{photo}</LoopBox> : <div className={motionClass}>{photo}</div>}
    </div>
  );
}

/** Marcador de una sección sin contenido: solo se ve en la vista previa (al publicar se omite). */
export function EmptyBlock({ block }: { block: WebSiteBlock }) {
  return (
    <div className="ws-muted rounded-[var(--ws-radius)] border-2 border-dashed border-[color:var(--s-line)] px-6 py-10 text-center">
      <p className="font-semibold">{BLOCK_INFO[block.type].label}</p>
      <p className="mt-1 text-sm">Esta sección está vacía. Completa sus campos para que aparezca en el sitio publicado.</p>
    </div>
  );
}
