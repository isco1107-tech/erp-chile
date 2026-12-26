'use client';

import { useId, type CSSProperties } from 'react';
import { ChevronDown, Film, ImageIcon } from 'lucide-react';
import { SECTION_BACKGROUNDS, type BlockStyle, type BlockType, type SectionAlign, type SectionBackground, type SectionBgMotion, type SectionPattern, type SectionReveal, type SectionShape, type SectionSpacing, type SectionTransition, type SectionWidth } from '@/lib/web-sites/blocks';
import { readableOn, type WebSiteTheme } from '@/lib/web-sites/theme';
import { safeImageSrc } from '@/lib/web-sites/urls';
import { cn } from '@/lib/utils';
import { ChoiceGroup } from './fields';
import { ImagePicker } from './ImagePicker';
import { BackgroundVideoField } from './BackgroundVideoField';
import { Label } from '@/components/ui/label';

interface SectionStyleFieldsProps {
  style: BlockStyle;
  onChange: (patch: Partial<BlockStyle>) => void;
  disabled: boolean;
  type: BlockType;
  /** Colores del sitio: si se pasan, las muestras usan los reales; si no, muestras neutras. */
  theme?: Pick<WebSiteTheme, 'primary' | 'accent' | 'background' | 'text'>;
}

const BACKGROUND_LABELS: Record<SectionBackground, { label: string; description: string }> = {
  default: { label: 'Igual que la página', description: 'Sin franja de color.' },
  muted: { label: 'Suave', description: 'Un tono apenas distinto; separa sin llamar la atención.' },
  primary: { label: 'Color principal', description: 'Resalta con el color de tu marca.' },
  accent: { label: 'Acento', description: 'El color de los botones; úsalo poco.' },
  dark: { label: 'Oscuro', description: 'Fondo oscuro con texto claro.' },
  image: { label: 'Foto', description: 'Una foto detrás del texto.' },
  video: { label: 'Video', description: 'Un video mudo y en bucle detrás del texto.' },
  gradient: { label: 'Degradado', description: 'Tu color principal con brillos del acento.' },
  soft: { label: 'Tinte suave', description: 'Fondo claro con un toque de tus colores.' },
};

const NEUTRAL_SWATCH: Record<SectionBackground, string> = {
  default: 'bg-card',
  muted: 'bg-muted',
  primary: 'bg-foreground/85 text-background',
  accent: 'bg-accent-foreground/80 text-background',
  dark: 'bg-foreground text-background',
  image: 'bg-gradient-to-br from-foreground/70 to-foreground/30 text-background',
  video: 'bg-gradient-to-br from-foreground/90 to-foreground/50 text-background',
  gradient: 'bg-gradient-to-br from-foreground/90 to-accent-foreground/70 text-background',
  soft: 'bg-gradient-to-br from-accent/60 to-card',
};

function swatchStyle(background: SectionBackground, theme: SectionStyleFieldsProps['theme']): CSSProperties | undefined {
  if (!theme) return undefined;
  switch (background) {
    case 'default':
      return { backgroundColor: theme.background, color: theme.text };
    case 'muted':
      return { backgroundColor: `color-mix(in srgb, ${theme.text} 7%, ${theme.background})`, color: theme.text };
    case 'primary':
      return { backgroundColor: theme.primary, color: readableOn(theme.primary) };
    case 'accent':
      return { backgroundColor: theme.accent, color: readableOn(theme.accent) };
    case 'dark':
      return { backgroundColor: '#111827', color: '#f9fafb' };
    case 'image':
    case 'video':
      return undefined;
    case 'gradient':
      return { backgroundColor: theme.primary, backgroundImage: `radial-gradient(70% 90% at 0% 0%, ${theme.accent}99, transparent 70%)`, color: readableOn(theme.primary) };
    case 'soft':
      return { backgroundColor: theme.background, backgroundImage: `radial-gradient(80% 100% at 10% 0%, ${theme.accent}33, transparent 70%)`, color: theme.text };
  }
}

function Swatch({ background, theme }: { background: SectionBackground; theme: SectionStyleFieldsProps['theme'] }) {
  const custom = swatchStyle(background, theme);
  return (
    <span
      className={cn('flex h-12 flex-col justify-center gap-1 rounded-md border border-border px-2', !custom && NEUTRAL_SWATCH[background], (background === 'image' || background === 'video') && 'items-start')}
      style={custom}
    >
      {background === 'image' ? <ImageIcon className="size-4 opacity-80" /> : background === 'video' ? <Film className="size-4 opacity-80" /> : null}
      <span className="block h-[3px] w-2/3 rounded-full bg-current opacity-80" />
      <span className="block h-[3px] w-1/2 rounded-full bg-current opacity-45" />
    </span>
  );
}

const SPACING_OPTIONS: { value: SectionSpacing; label: string; description: string }[] = [
  { value: 'auto', label: 'Automático', description: 'El del diseño general.' },
  { value: 'none', label: 'Sin espacio', description: 'Pegada a las de arriba y abajo.' },
  { value: 'sm', label: 'Poco', description: 'Compacta.' },
  { value: 'md', label: 'Normal', description: 'Aire equilibrado.' },
  { value: 'lg', label: 'Mucho', description: 'Respira más.' },
];

const ALIGN_OPTIONS: { value: SectionAlign; label: string; description: string }[] = [
  { value: 'auto', label: 'Automática', description: 'Como está pensada la sección.' },
  { value: 'left', label: 'A la izquierda', description: 'Textos alineados a la izquierda.' },
  { value: 'center', label: 'Centrada', description: 'Textos al centro.' },
];

const PATTERN_OPTIONS: { value: SectionPattern; label: string; description: string }[] = [
  { value: 'none', label: 'Sin textura', description: 'Fondo liso.' },
  { value: 'dots', label: 'Puntos', description: 'Una trama de puntos suave.' },
  { value: 'grid', label: 'Cuadrícula', description: 'Líneas finas, estilo técnico.' },
  { value: 'diagonal', label: 'Diagonales', description: 'Rayas diagonales muy tenues.' },
  { value: 'rings', label: 'Ondas', description: 'Círculos desde una esquina.' },
  { value: 'petals', label: 'Pétalos en movimiento', description: 'Pétalos que caen y destellos dorados, con el color de acento.' },
  { value: 'aurora', label: 'Aurora en movimiento', description: 'Manchas de luz de tus colores que se desplazan lento.' },
  { value: 'orbs', label: 'Burbujas de luz', description: 'Círculos suaves que flotan, con el color de acento.' },
  { value: 'grain', label: 'Grano de película', description: 'Un grano fino, como foto analógica. Quieto.' },
  { value: 'stars', label: 'Cielo estrellado', description: 'Estrellas que titilan y una fugaz de vez en cuando. Luce en fondos oscuros.' },
  { value: 'waves', label: 'Olas en movimiento', description: 'Tres olas que corren al pie de la sección.' },
  { value: 'beams', label: 'Haces de luz', description: 'Focos que barren desde arriba, como en un escenario.' },
  { value: 'horizon', label: 'Horizonte retro', description: 'Una grilla en perspectiva que avanza hacia ti, con su sol.' },
  { value: 'confetti', label: 'Confeti', description: 'Papel picado que cae girando. Para celebrar.' },
  { value: 'snow', label: 'Nieve', description: 'Copos suaves que caen lento.' },
];

const PATTERN_PREVIEW: Record<SectionPattern, string> = {
  none: '',
  dots: 'bg-[radial-gradient(currentColor_1px,transparent_1.5px)] bg-[length:8px_8px]',
  grid: 'bg-[linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] bg-[length:12px_12px]',
  diagonal: 'bg-[repeating-linear-gradient(45deg,currentColor_0_1px,transparent_1px_6px)]',
  rings: 'bg-[repeating-radial-gradient(circle_at_100%_0%,transparent_0_8px,currentColor_8px_9px)]',
  petals: 'bg-[radial-gradient(ellipse_3px_5px_at_30%_30%,currentColor_90%,transparent),radial-gradient(ellipse_4px_3px_at_70%_65%,currentColor_90%,transparent),radial-gradient(circle_1.5px_at_55%_20%,currentColor_90%,transparent)] bg-[length:16px_16px]',
  aurora: 'bg-[radial-gradient(60%_80%_at_20%_30%,currentColor,transparent_70%),radial-gradient(50%_70%_at_85%_70%,currentColor,transparent_70%)] opacity-70',
  orbs: 'bg-[radial-gradient(circle_7px_at_25%_35%,currentColor_80%,transparent),radial-gradient(circle_10px_at_70%_60%,currentColor_80%,transparent),radial-gradient(circle_4px_at_50%_15%,currentColor_80%,transparent)]',
  grain: 'bg-[radial-gradient(currentColor_0.5px,transparent_1px)] bg-[length:3px_3px] opacity-80',
  stars: 'bg-[radial-gradient(circle_1px_at_20%_30%,currentColor_90%,transparent),radial-gradient(circle_1.5px_at_70%_20%,currentColor_90%,transparent),radial-gradient(circle_1px_at_45%_75%,currentColor_90%,transparent),radial-gradient(circle_1.5px_at_90%_70%,currentColor_90%,transparent)] bg-[length:34px_26px]',
  waves: 'bg-[radial-gradient(ellipse_26px_14px_at_25%_100%,currentColor_96%,transparent),radial-gradient(ellipse_26px_20px_at_75%_110%,currentColor_96%,transparent)] bg-[length:52px_100%]',
  beams: 'bg-[conic-gradient(from_160deg_at_25%_-20%,transparent_0_8deg,currentColor_10deg_22deg,transparent_24deg),conic-gradient(from_175deg_at_70%_-20%,transparent_0_4deg,currentColor_6deg_20deg,transparent_22deg)]',
  horizon: 'bg-[linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] bg-[length:14px_7px] top-1/2',
  confetti: 'bg-[linear-gradient(60deg,transparent_40%,currentColor_41%_52%,transparent_53%),linear-gradient(-35deg,transparent_44%,currentColor_45%_54%,transparent_55%)] bg-[length:17px_13px,23px_19px]',
  snow: 'bg-[radial-gradient(circle_2.5px_at_30%_40%,currentColor_60%,transparent),radial-gradient(circle_1.5px_at_75%_70%,currentColor_60%,transparent)] bg-[length:20px_18px]',
};

const BG_MOTION_OPTIONS: { value: SectionBgMotion; label: string; description: string }[] = [
  { value: 'none', label: 'Quieto', description: 'El fondo no se mueve.' },
  { value: 'parallax', label: 'Parallax', description: 'El fondo se desplaza más lento que el texto al bajar.' },
  { value: 'zoom', label: 'Acercamiento lento', description: 'La foto se acerca muy despacio, como en un documental.' },
  { value: 'pan', label: 'Paneo lento', description: 'La foto se recorre de lado a lado, muy despacio.' },
  { value: 'scroll-zoom', label: 'Acercar al bajar', description: 'La foto crece a medida que la persona baja.' },
];

const REVEAL_OPTIONS: { value: SectionReveal; label: string; description: string }[] = [
  { value: 'auto', label: 'La del diseño', description: 'La animación elegida en Diseño.' },
  { value: 'none', label: 'Sin animación', description: 'Aparece quieta.' },
  { value: 'fade', label: 'Aparecer', description: 'Se funde de transparente a visible.' },
  { value: 'rise', label: 'Subir', description: 'Sube un poco mientras aparece.' },
  { value: 'zoom', label: 'Acercar', description: 'Crece levemente al aparecer.' },
  { value: 'slide', label: 'Deslizar', description: 'Entra desde un costado.' },
  { value: 'flip', label: 'Inclinar', description: 'Se endereza como una tarjeta que gira.' },
  { value: 'pop', label: 'Rebote', description: 'Aparece con un pequeño rebote.' },
  { value: 'right', label: 'Desde la derecha', description: 'Entra desde el costado derecho.' },
  { value: 'drop', label: 'Caer', description: 'Baja desde arriba y se asienta.' },
  { value: 'swing', label: 'Puerta', description: 'Gira en 3D como una puerta que se abre.' },
  { value: 'unfold', label: 'Desplegar', description: 'Se estira desde arriba, como un afiche.' },
];

const TRANSITION_OPTIONS: { value: SectionTransition; label: string; description: string }[] = [
  { value: 'none', label: 'Sin transición', description: 'Una sección después de la otra, como siempre.' },
  { value: 'cover', label: 'Tapar', description: 'Se queda quieta y la siguiente sube y la tapa.' },
  { value: 'recede', label: 'Alejarse', description: 'Se achica hacia el fondo mientras llega la siguiente.' },
  { value: 'fold', label: 'Plegarse', description: 'Se inclina hacia atrás en 3D al salir.' },
  { value: 'dissolve', label: 'Disolverse', description: 'Se desvanece bajo la siguiente.' },
  { value: 'curtain', label: 'Telón', description: 'Entra tras un telón que se abre hacia los lados.' },
  { value: 'blinds', label: 'Persianas', description: 'Entra tras franjas de color que se recogen una a una.' },
  { value: 'wipe', label: 'Barrido', description: 'Dos paneles de color cruzan en diagonal y la destapan.' },
];

/** Dibujo de cada transición: la sección (oscura) y la que la reemplaza o el telón que la destapa. */
function TransitionSketch({ value }: { value: SectionTransition }) {
  const back = 'absolute inset-x-2 top-1.5 h-6 rounded-[3px] bg-foreground/45';
  const front = 'absolute inset-x-1 bottom-0 h-5 rounded-t-[3px] border border-border bg-card shadow-sm';
  return (
    <span className="relative block h-12 overflow-hidden rounded-md border border-border bg-muted/50">
      {value === 'none' ? (
        <>
          <span className="absolute inset-x-1 top-0 h-[22px] rounded-b-[3px] bg-foreground/45" />
          <span className="absolute inset-x-1 bottom-0 h-[22px] rounded-t-[3px] border border-border bg-card" />
        </>
      ) : null}
      {value === 'cover' ? <span className="absolute inset-x-1 top-1 h-9 rounded-[3px] bg-foreground/45" /> : null}
      {value === 'recede' ? <span className={cn(back, 'inset-x-5')} /> : null}
      {value === 'fold' ? <span className={cn(back, '[transform:perspective(60px)_rotateX(-28deg)]')} /> : null}
      {value === 'dissolve' ? <span className={cn(back, 'bg-gradient-to-b from-foreground/40 to-transparent')} /> : null}
      {value === 'cover' || value === 'recede' || value === 'fold' || value === 'dissolve' ? <span className={front} /> : null}
      {value === 'curtain' ? (
        <>
          <span className="absolute inset-y-0 left-0 w-1/3 bg-primary/70" />
          <span className="absolute inset-y-0 right-0 w-1/3 bg-primary/70" />
        </>
      ) : null}
      {value === 'blinds' ? (
        <span className="absolute inset-0 flex">
          {['h-1/4', 'h-2/5', 'h-3/5', 'h-3/4', 'h-full'].map((height) => (
            <span key={height} className={cn('block flex-1 self-center bg-primary/70', height)} />
          ))}
        </span>
      ) : null}
      {value === 'wipe' ? (
        <>
          <span className="absolute -inset-y-1 left-1/2 w-full -skew-x-12 bg-primary/40" />
          <span className="absolute -inset-y-1 left-2/3 w-full -skew-x-12 bg-primary/80" />
        </>
      ) : null}
    </span>
  );
}

function OverlayField({ id, value, disabled, label, onChange }: { id: string; value: number; disabled: boolean; label: string; onChange: (value: number) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-sm font-medium tabular-nums">{value} %</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={90}
        step={5}
        value={value}
        disabled={disabled}
        aria-valuetext={`${value} por ciento`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-[var(--color-primary)] disabled:opacity-50"
      />
      <p className="text-xs text-muted-foreground">Más oscuro = texto más legible. Si el fondo es claro o tiene mucho detalle, sube este valor.</p>
    </div>
  );
}

const SHAPE_OPTIONS: { value: SectionShape; label: string; description: string }[] = [
  { value: 'none', label: 'Recto', description: 'Borde horizontal de siempre.' },
  { value: 'wave', label: 'Ola', description: 'Una onda suave.' },
  { value: 'curve', label: 'Curva', description: 'Un arco amplio.' },
  { value: 'slant', label: 'Diagonal', description: 'Corte inclinado.' },
  { value: 'zigzag', label: 'Zigzag', description: 'Dientes de sierra.' },
  { value: 'triangle', label: 'Punta', description: 'Un triángulo al centro.' },
  { value: 'steps', label: 'Escalones', description: 'Peldaños de un lado al otro.' },
  { value: 'layers', label: 'Capas', description: 'Tres ondas superpuestas, con profundidad.' },
  { value: 'clouds', label: 'Nubes', description: 'Bordes redondos y esponjosos.' },
  { value: 'drip', label: 'Goteo', description: 'Como pintura que chorrea.' },
  { value: 'torn', label: 'Papel rasgado', description: 'Un corte irregular, hecho a mano.' },
  { value: 'peaks', label: 'Montañas', description: 'Una cordillera de punta a punta.' },
];

const SHAPE_PATH: Record<SectionShape, string> = {
  none: 'M0,24 L120,24 L120,30 L0,30 Z',
  wave: 'M0,18 C20,30 40,6 60,16 C80,26 100,8 120,18 L120,30 L0,30 Z',
  curve: 'M0,30 Q60,0 120,30 Z',
  slant: 'M0,30 L120,6 L120,30 Z',
  zigzag: 'M0,30 L0,22 L10,12 L20,22 L30,12 L40,22 L50,12 L60,22 L70,12 L80,22 L90,12 L100,22 L110,12 L120,22 L120,30 Z',
  triangle: 'M0,30 L60,4 L120,30 Z',
  steps: 'M0,30 L0,24 L30,24 L30,18 L60,18 L60,12 L90,12 L90,6 L120,6 L120,30 Z',
  layers: 'M0,14 C30,28 50,4 76,14 S108,22 120,10 L120,15 C100,26 80,10 60,20 S20,26 0,18 Z M0,24 C30,14 50,30 80,22 S110,18 120,24 L120,30 L0,30 Z',
  clouds: 'M0,30 L0,22 Q8,8 18,16 Q26,4 38,14 Q48,2 60,14 Q70,6 80,15 Q90,3 102,14 Q112,8 120,20 L120,30 Z',
  drip: 'M0,30 L0,18 Q6,18 9,10 Q12,4 15,10 Q18,18 28,18 Q34,18 37,6 Q40,-2 43,6 Q46,18 60,18 Q68,18 71,11 Q74,6 77,11 Q80,18 90,18 Q96,18 99,5 Q102,-1 105,5 Q108,18 120,18 L120,30 Z',
  torn: 'M0,30 L0,16 L8,11 L14,19 L23,13 L31,21 L38,10 L47,17 L55,12 L62,20 L70,14 L79,22 L86,11 L95,18 L103,13 L111,20 L120,14 L120,30 Z',
  peaks: 'M0,30 L0,24 L16,9 L26,19 L44,3 L58,18 L68,11 L82,23 L98,5 L109,17 L120,9 L120,30 Z',
};

const WIDTH_OPTIONS: { value: SectionWidth; label: string; description: string }[] = [
  { value: 'auto', label: 'El del sitio', description: 'El ancho elegido en Diseño.' },
  { value: 'narrow', label: 'Angosto', description: 'Ideal para leer textos largos.' },
  { value: 'wide', label: 'Ancho', description: 'Más espacio para fotos y tarjetas.' },
];

function SpacingSketch({ value }: { value: SectionSpacing }) {
  const pad = value === 'none' ? 'py-0' : value === 'sm' ? 'py-0.5' : value === 'lg' ? 'py-3' : 'py-1.5';
  return (
    <span className="flex h-9 flex-col justify-center rounded-md border border-border bg-muted/50 px-2">
      <span className={cn('flex flex-col rounded-[3px] bg-foreground/10 px-1', pad, value === 'auto' && 'py-1')}>
        <span className="block h-[3px] w-2/3 rounded-full bg-foreground/45" />
      </span>
    </span>
  );
}

function AlignSketch({ value }: { value: SectionAlign }) {
  const align = value === 'center' ? 'items-center' : value === 'left' ? 'items-start' : 'items-start';
  return (
    <span className={cn('flex h-9 flex-col justify-center gap-1 rounded-md border border-border bg-muted/50 px-2', align)}>
      <span className="block h-[3px] w-2/3 rounded-full bg-foreground/45" />
      <span className="block h-[3px] w-1/2 rounded-full bg-foreground/25" />
      {value === 'auto' ? <span className="block h-[3px] w-1/3 rounded-full bg-foreground/15" /> : null}
    </span>
  );
}

/** Bloque plegable “Fondo, movimiento y espacio”: fondo (color, foto o video), textura, movimiento, borde, animación al aparecer, espacio, ancho y alineación. */
export function SectionStyleFields({ style, onChange, disabled, type, theme }: SectionStyleFieldsProps) {
  const sliderId = useId();
  const photo = safeImageSrc(style.backgroundImage);
  const background = BACKGROUND_LABELS[style.background];
  const spacing = SPACING_OPTIONS.find((option) => option.value === style.spacing);
  const showAlign = type !== 'divider' && type !== 'image';
  const media = style.background === 'image' || style.background === 'video';

  return (
    <details className="group rounded-lg border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Fondo, movimiento y espacio</span>
          <span className="block truncate text-xs text-muted-foreground">
            Fondo: {background.label} · Borde: {SHAPE_OPTIONS.find((option) => option.value === style.shape)?.label ?? 'Recto'} · Espacio: {spacing?.label ?? 'Automático'}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="space-y-5 border-t border-border p-3">
        <ChoiceGroup
          label="Fondo de la sección"
          hint="Alternar fondos entre secciones seguidas (claro, suave, oscuro) ayuda a leer la página por bloques."
          value={style.background}
          onChange={(next) => onChange({ background: next })}
          disabled={disabled}
          options={SECTION_BACKGROUNDS.map((value) => ({
            value,
            label: BACKGROUND_LABELS[value].label,
            description: BACKGROUND_LABELS[value].description,
            preview: <Swatch background={value} theme={theme} />,
          }))}
        />

        {style.background === 'image' ? (
          <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
            <ImagePicker label="Foto de fondo" value={style.backgroundImage} onChange={(backgroundImage) => onChange({ backgroundImage })} hint="Horizontal y de buena calidad. Usa fotos propias: las de internet se notan y pueden tener derechos de autor." />
            {!style.backgroundImage ? <p className="text-xs font-medium text-warning">Elige una foto para que el fondo se vea.</p> : null}
            <OverlayField id={sliderId} label="Oscurecer la foto" value={style.overlay} disabled={disabled} onChange={(overlay) => onChange({ overlay })} />
            <div className="relative grid h-24 place-items-center overflow-hidden rounded-lg bg-muted" aria-hidden="true">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />
              ) : null}
              <span className="absolute inset-0 bg-black" style={{ opacity: style.overlay / 100 }} />
              <span className="relative text-sm font-semibold text-white">Así se leerá tu texto</span>
            </div>
          </div>
        ) : null}

        {style.background === 'video' ? (
          <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
            <BackgroundVideoField value={style.backgroundVideo} disabled={disabled} onChange={(backgroundVideo) => onChange({ backgroundVideo })} />
            <ImagePicker
              label="Imagen mientras carga"
              value={style.backgroundImage}
              onChange={(backgroundImage) => onChange({ backgroundImage })}
              hint="Se ve antes de que el video empiece, en celulares con ahorro de datos y para quien pidió «reducir movimiento». Ideal: un cuadro del mismo video."
            />
            <OverlayField id={sliderId} label="Oscurecer el fondo" value={style.overlay} disabled={disabled} onChange={(overlay) => onChange({ overlay })} />
          </div>
        ) : null}

        {media ? (
          <ChoiceGroup
            label="Movimiento del fondo"
            hint="Movimiento suave de la foto o del video al bajar por la página. Quien pidió «reducir movimiento» lo ve quieto."
            value={style.bgMotion}
            onChange={(next) => onChange({ bgMotion: next })}
            disabled={disabled}
            options={BG_MOTION_OPTIONS}
          />
        ) : null}

        {!media ? (
          <ChoiceGroup
            label="Textura del fondo"
            hint="Un detalle sutil que da profundidad. Úsala en una o dos secciones, no en todas."
            value={style.pattern}
            onChange={(next) => onChange({ pattern: next })}
            disabled={disabled}
            options={PATTERN_OPTIONS.map((option) => ({
              ...option,
              preview: (
                <span className="relative flex h-10 overflow-hidden rounded-md border border-border bg-card text-foreground/25">
                  <span className={cn('absolute inset-0', PATTERN_PREVIEW[option.value])} />
                </span>
              ),
            }))}
          />
        ) : null}

        <ChoiceGroup
          label="Forma del borde de abajo"
          hint="Se dibuja con el color de la sección siguiente. Luce cuando las dos secciones tienen fondos distintos."
          value={style.shape}
          onChange={(next) => onChange({ shape: next })}
          disabled={disabled}
          options={SHAPE_OPTIONS.map((option) => ({
            ...option,
            preview: (
              <span className="flex h-10 items-end overflow-hidden rounded-md border border-border bg-foreground/75">
                <svg viewBox="0 0 120 30" preserveAspectRatio="none" className="block h-6 w-full fill-card">
                  <path d={SHAPE_PATH[option.value]} />
                </svg>
              </span>
            ),
          }))}
        />

        <ChoiceGroup
          label="Cómo aparece al bajar"
          hint="Cambia solo la animación de esta sección. Para verla mientras editas, usa «Ver con movimiento» sobre la vista previa."
          value={style.reveal}
          onChange={(next) => onChange({ reveal: next })}
          disabled={disabled}
          options={REVEAL_OPTIONS}
        />

        <ChoiceGroup
          label="Transición con las otras secciones"
          hint="«Tapar», «Alejarse», «Plegarse» y «Disolverse» ocurren al salir de esta sección; «Telón», «Persianas» y «Barrido», al llegar a ella. Úsalas en las dos o tres secciones más importantes. Se ven con «Ver con movimiento»."
          value={style.transition}
          onChange={(next) => onChange({ transition: next })}
          disabled={disabled}
          options={TRANSITION_OPTIONS.map((option) => ({ ...option, preview: <TransitionSketch value={option.value} /> }))}
        />

        <ChoiceGroup
          label="Espacio arriba y abajo"
          value={style.spacing}
          onChange={(next) => onChange({ spacing: next })}
          disabled={disabled}
          options={SPACING_OPTIONS.map((option) => ({ ...option, preview: <SpacingSketch value={option.value} /> }))}
        />

        <ChoiceGroup
          label="Ancho del contenido"
          value={style.width}
          onChange={(next) => onChange({ width: next })}
          disabled={disabled}
          options={WIDTH_OPTIONS.map((option) => ({
            ...option,
            preview: (
              <span className="flex h-9 items-center justify-center rounded-md border border-border bg-muted/50 px-1">
                <span className={cn('block h-4 rounded-[3px] bg-foreground/25', option.value === 'narrow' ? 'w-1/2' : option.value === 'wide' ? 'w-full' : 'w-3/4')} />
              </span>
            ),
          }))}
        />

        {showAlign ? (
          <ChoiceGroup
            label="Alineación del texto"
            value={style.align}
            onChange={(next) => onChange({ align: next })}
            disabled={disabled}
            options={ALIGN_OPTIONS.map((option) => ({ ...option, preview: <AlignSketch value={option.value} /> }))}
          />
        ) : null}
      </div>
    </details>
  );
}
