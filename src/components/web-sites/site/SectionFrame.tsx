import type { CSSProperties, ReactNode } from 'react';
import BackgroundVideo from './BackgroundVideo';
import CanvasScene from './CanvasScene';
import LoopBox from './LoopBox';
import { BeamField, FallField, HorizonField, StarField, WaveField } from './BackdropFields';
import { AuroraField, OrbField } from './MotionFields';
import PetalField from './PetalField';
import { BLOCK_INFO, type SectionPattern, type SectionShape, type SectionTransition, type WebSiteBlock } from '@/lib/web-sites/blocks';
import type { RenderCtx } from './context';
import { cx, Img } from './parts';
import { spacingClass, type Alignment, type SectionLook, type Tone } from './tone';

/** Pico irregular del papel rasgado: alturas fijas, para que servidor y navegador dibujen lo mismo. */
const TORN = [62, 40, 71, 52, 84, 47, 66, 36, 58, 78, 49, 69, 41, 74, 55, 63, 38, 72, 50, 80, 45, 67, 54, 76, 43, 60, 70, 48, 65, 57];

/** Borde inferior con forma: el área rellena es la sección siguiente (viewBox 1200×120). */
export function shapePath(shape: Exclude<SectionShape, 'none'>): string {
  switch (shape) {
    case 'layers':
      return 'M0,95 C250,50 420,125 700,88 S1050,60 1200,92 L1200,120 L0,120 Z';
    case 'clouds':
      return 'M0,120 L0,86 Q50,34 118,66 Q160,14 246,44 Q306,6 372,50 Q440,22 492,66 Q560,30 624,62 Q676,12 762,42 Q826,8 890,52 Q956,20 1012,64 Q1070,30 1126,60 Q1174,44 1200,78 L1200,120 Z';
    case 'drip':
      return 'M0,120 L0,70 Q40,70 60,44 Q80,18 110,44 Q130,70 170,74 Q214,78 236,34 Q258,-4 288,34 Q312,72 360,72 Q420,72 440,52 Q462,32 486,52 Q508,74 560,74 Q612,74 634,26 Q656,-10 690,26 Q712,72 770,72 Q826,72 848,48 Q872,26 896,48 Q918,72 966,74 Q1016,76 1036,38 Q1060,4 1086,38 Q1108,70 1150,72 L1200,72 L1200,120 Z';
    case 'torn':
      return `M0,120 L0,58 ${TORN.map((y, i) => `L${(i + 1) * 40 - (i % 3) * 7},${y}`).join(' ')} L1200,60 L1200,120 Z`;
    case 'peaks':
      return 'M0,120 L0,96 L150,40 L250,78 L420,12 L560,74 L660,46 L800,92 L960,24 L1080,70 L1200,34 L1200,120 Z';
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

/** «Capas»: dos ondas translúcidas detrás de la que tapa. */
const LAYER_PATHS = [
  { d: 'M0,40 C260,110 480,0 760,46 S1080,90 1200,30 L1200,120 L0,120 Z', opacity: 0.3 },
  { d: 'M0,78 C220,20 460,110 720,62 S1060,30 1200,72 L1200,120 L0,120 Z', opacity: 0.55 },
];

/** Fondo decorativo elegido para la sección. Las que se mueven son componentes; el resto, una textura en CSS. */
function PatternLayer({ pattern }: { pattern: Exclude<SectionPattern, 'none'> }) {
  switch (pattern) {
    case 'petals':
      return <PetalField />;
    case 'aurora':
      return <AuroraField />;
    case 'orbs':
      return <OrbField />;
    case 'stars':
      return <StarField />;
    case 'waves':
      return <WaveField />;
    case 'beams':
      return <BeamField />;
    case 'horizon':
      return <HorizonField />;
    case 'confetti':
    case 'snow':
      return <FallField kind={pattern} />;
    default:
      return <div aria-hidden="true" className={cx('ws-pattern', `ws-pat-${pattern}`)} />;
  }
}

/** Telón que se abre al entrar la sección. Sin movimiento no existe (`display: none` en `site-css-fx.ts`). */
function Gate({ kind }: { kind: 'curtain' | 'blinds' | 'wipe' }) {
  const panels = kind === 'blinds' ? 6 : 2;
  return (
    <div aria-hidden="true" className={`ws-gate ws-gate-${kind}`}>
      {Array.from({ length: panels }, (_, i) => (
        <span key={i} style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
}

const MOTION_CLASS = { none: undefined, zoom: 'ws-kenburns', parallax: 'ws-parallax', pan: 'ws-pan', 'scroll-zoom': 'ws-scrollzoom' } as const;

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
  /** Transición con la sección vecina, ya resuelta (la primera no entra y la última no sale: `SiteRenderer`). */
  transition?: SectionTransition;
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
export default function SectionFrame({ ctx, block, anchor, look, align, bleed = false, glow = false, underHeader = false, nextTone, transition = 'none', onSelect, selected = false, children }: FrameProps) {
  const label = block.style.canvas?.enabled && block.style.canvas.replaceContent ? 'Lienzo libre' : BLOCK_INFO[block.type].label;
  const { pattern, shape, width, bgMotion, reveal } = block.style;
  const motionClass = MOTION_CLASS[bgMotion];
  const shaped = shape !== 'none' && nextTone !== undefined;
  const canvas = block.style.canvas;
  const canvasOverlay = canvas?.enabled && canvas.fitContent && !canvas.replaceContent;
  return (
    <section
      id={`${ctx.idPrefix}${anchor}`}
      data-block-id={block.id}
      data-ws-type={block.type}
      data-ws-variant={block.variant}
      data-reveal={reveal === 'auto' ? undefined : reveal}
      data-transition={transition === 'none' ? undefined : transition}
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
      {pattern !== 'none' && !look.image && <PatternLayer pattern={pattern} />}
      <div className={cx('ws-reveal relative mx-auto w-full', bleed ? 'px-0' : cx(WIDTH_CLASS[width], 'px-5 @2xl:px-8'), align === 'center' && 'text-center')}>
        {(!canvas?.enabled || !canvas.replaceContent) && children}
        {canvas?.enabled && !canvasOverlay && <CanvasScene canvas={canvas} ctx={ctx} blockId={block.id} />}
      </div>
      {canvasOverlay && <div className="pgs-canvas-overlay"><CanvasScene canvas={canvas} ctx={ctx} blockId={block.id} /></div>}
      {shaped && (
        <div aria-hidden="true" className={cx('ws-shape', `ws-tone-${nextTone}`)}>
          <svg viewBox="0 0 1200 120" preserveAspectRatio="none" focusable="false">
            {shape === 'layers' && LAYER_PATHS.map((layer) => <path key={layer.opacity} d={layer.d} opacity={layer.opacity} />)}
            <path d={shapePath(shape)} />
          </svg>
        </div>
      )}
      {(transition === 'curtain' || transition === 'blinds' || transition === 'wipe') && <Gate kind={transition} />}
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
      {motionClass === 'ws-kenburns' || motionClass === 'ws-pan' ? <LoopBox className={motionClass}>{photo}</LoopBox> : <div className={motionClass}>{photo}</div>}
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
