'use client';

import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, Aperture, ArrowRight, Ban, Blinds, Circle, CircleDot, DoorOpen, FlipVertical2, Flashlight, Hand, Layers2, Magnet, MousePointer2, MoveDown, MoveLeft, MoveRight, MoveUp, PaintBucket, Rotate3d, Scroll, Sparkle, Sparkles, SquareStack, Sun, Theater, ZoomIn } from 'lucide-react';
import { activeMotionPreset, MOTION_PRESETS, type MotionPreset } from '@/lib/web-sites/motion-director';
import {
  ANIMATION_INFO,
  ANIMATION_OPTIONS,
  activeKit,
  BUTTON_EFFECT_INFO,
  BUTTON_EFFECTS,
  BUTTON_STYLES,
  BUTTON_STYLE_INFO,
  CARD_STYLES,
  CARD_STYLE_INFO,
  HEADING_WEIGHTS,
  HEADING_WEIGHT_INFO,
  CURSOR_EFFECT_INFO,
  CURSOR_EFFECTS,
  HOVER_EFFECTS,
  HOVER_EFFECT_INFO,
  INTRO_INFO,
  INTRO_STYLES,
  PAGE_TRANSITION_INFO,
  PAGE_TRANSITION_STYLES,
  TITLE_EFFECTS,
  TITLE_EFFECT_INFO,
  kitTheme,
  THEME_KITS,
  FONT_OPTIONS,
  FONT_PAIRINGS,
  FONT_STACKS,
  HEX_COLOR_RE,
  RADIUS_OPTIONS,
  RADIUS_VALUES,
  readableOn,
  SPACING_INFO,
  SPACING_OPTIONS,
  THEME_PALETTES,
  themeProblems,
  WIDTH_OPTIONS,
  type SiteAnimation,
  type SiteButtonStyle,
  type SiteCardStyle,
  type SiteFont,
  type SiteHeadingWeight,
  type SiteHeadingFont,
  type SiteHoverEffect,
  type SiteButtonEffect,
  type SiteCursorEffect,
  type SiteIntro,
  type SitePageTransition,
  type SiteTitleEffect,
  type SiteRadius,
  type SiteSpacing,
  type SiteWidth,
  type ThemeKit,
  type WebSiteTheme,
} from '@/lib/web-sites/theme';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { ChoiceGroup, SwitchRow } from './fields';
import { SITE_FONT_CLASSES } from './site-fonts';

type ColorKey = 'primary' | 'accent' | 'background' | 'text';

const COLOR_FIELDS: { key: ColorKey; label: string; hint: string }[] = [
  { key: 'primary', label: 'Color principal', hint: 'Portada, franjas y barra superior. Ej.: el color de tu logo.' },
  { key: 'accent', label: 'Color de acento', hint: 'Botones, títulos destacados y detalles. Ej.: un dorado o un naranjo.' },
  { key: 'background', label: 'Fondo de la página', hint: 'Detrás de los textos. Lo más seguro: blanco o casi blanco.' },
  { key: 'text', label: 'Color del texto', hint: 'Párrafos y títulos. Debe contrastar con el fondo.' },
];

/** `#abc123`, o `abc123` sin numeral (se perdona), o `null` si no es un color completo. */
function normalizeHex(raw: string): string | null {
  const value = raw.trim();
  const withHash = /^[0-9a-fA-F]{6}$/.test(value) ? `#${value}` : value;
  return HEX_COLOR_RE.test(withHash) ? withHash.toLowerCase() : null;
}

function ColorField({ label, hint, value, disabled, onChange }: { label: string; hint: string; value: string; disabled: boolean; onChange: (hex: string) => void }) {
  const id = useId();
  // Mientras se escribe, el texto puede estar a medias: solo se guarda al completar un color válido.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const invalid = draft !== null && normalizeHex(draft) === null;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-hex`}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value.toLowerCase()}
          disabled={disabled}
          aria-label={`${label}: elegir con el selector de color`}
          onChange={(event) => {
            setDraft(null);
            onChange(event.target.value);
          }}
          className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Input
          id={`${id}-hex`}
          value={shown}
          maxLength={7}
          disabled={disabled}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={invalid ? true : undefined}
          aria-describedby={`${id}-hint${invalid ? ` ${id}-error` : ''}`}
          className="font-mono uppercase"
          onChange={(event) => {
            const text = event.target.value;
            const hex = normalizeHex(text);
            if (hex) {
              setDraft(null);
              onChange(hex);
            } else {
              setDraft(text);
            }
          }}
          onBlur={() => setDraft(null)}
        />
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
      {invalid ? (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          Escribe el color con 6 dígitos, por ejemplo #B8963E.
        </p>
      ) : null}
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Vistas rápidas (usan los colores y tipografías reales del sitio del cliente)
// ---------------------------------------------------------------------------

type Colors = Pick<WebSiteTheme, 'primary' | 'accent' | 'background' | 'text'>;

/** Página en miniatura con esos cuatro colores. */
function PaletteThumb({ colors }: { colors: Colors }) {
  return (
    <span className="block space-y-2">
      <span className="block overflow-hidden rounded-md border border-border" style={{ backgroundColor: colors.background }}>
        <span className="flex items-center justify-between px-2 py-1.5" style={{ backgroundColor: colors.primary }}>
          <span className="block h-1 w-6 rounded-full" style={{ backgroundColor: readableOn(colors.primary) }} />
          <span className="flex gap-1">
            <span className="block h-1 w-3 rounded-full opacity-60" style={{ backgroundColor: readableOn(colors.primary) }} />
            <span className="block h-1 w-3 rounded-full opacity-60" style={{ backgroundColor: readableOn(colors.primary) }} />
          </span>
        </span>
        <span className="block space-y-1 px-2 py-2.5">
          <span className="block h-1.5 w-2/3 rounded-full" style={{ backgroundColor: colors.text }} />
          <span className="block h-1 w-full rounded-full opacity-40" style={{ backgroundColor: colors.text }} />
          <span className="block h-1 w-4/5 rounded-full opacity-40" style={{ backgroundColor: colors.text }} />
          <span className="mt-1.5 block h-2.5 w-10 rounded-full" style={{ backgroundColor: colors.accent }} />
        </span>
      </span>
      <span className="flex gap-1.5">
        {(['primary', 'accent', 'background', 'text'] as const).map((key) => (
          <span key={key} className="block size-4 rounded-full border border-border" style={{ backgroundColor: colors[key] }} />
        ))}
      </span>
    </span>
  );
}

/** Marco con el fondo y el texto del sitio, para que las muestras se vean como quedarán. */
function Stage({ theme, children, className }: { theme: WebSiteTheme; children: ReactNode; className?: string }) {
  return (
    <span className={cn('flex min-h-14 items-center justify-center rounded-md border border-border p-2', className)} style={{ backgroundColor: theme.background, color: theme.text }}>
      {children}
    </span>
  );
}

function fontFamily(font: SiteFont): CSSProperties {
  return { fontFamily: FONT_STACKS[font].css };
}

function headingFontOf(theme: Pick<WebSiteTheme, 'font' | 'headingFont'>): SiteFont {
  return theme.headingFont === 'same' ? theme.font : theme.headingFont;
}

function ButtonSample({ variant, theme }: { variant: SiteButtonStyle; theme: WebSiteTheme }) {
  const radius = variant === 'pill' ? 999 : RADIUS_VALUES[theme.radius].px;
  const style: CSSProperties = {
    ...fontFamily(theme.font),
    borderRadius: radius,
    padding: '6px 14px',
    fontSize: 12,
    fontWeight: 600,
    display: 'inline-block',
    lineHeight: 1.2,
  };
  if (variant === 'outline') Object.assign(style, { border: `2px solid ${theme.accent}`, color: theme.accent, padding: '4px 12px' });
  else if (variant === 'gradient') Object.assign(style, { backgroundImage: `linear-gradient(135deg, ${theme.primary}, ${theme.accent})`, color: readableOn(theme.primary) });
  else if (variant === 'soft') Object.assign(style, { backgroundColor: `${theme.accent}29`, color: theme.text });
  else if (variant === 'brutal') Object.assign(style, { backgroundColor: theme.accent, color: readableOn(theme.accent), border: `2px solid ${theme.text}`, boxShadow: `3px 3px 0 ${theme.text}`, padding: '4px 12px' });
  else if (variant === 'glow') Object.assign(style, { backgroundColor: theme.accent, color: readableOn(theme.accent), boxShadow: `0 4px 14px -2px ${theme.accent}` });
  else Object.assign(style, { backgroundColor: theme.accent, color: readableOn(theme.accent) });
  return <span style={style}>Cotizar</span>;
}

const ANIMATION_ICONS: Record<SiteAnimation, ReactNode> = {
  none: <Ban className="size-5" />,
  fade: <Sun className="size-5" />,
  rise: <MoveUp className="size-5" />,
  zoom: <ZoomIn className="size-5" />,
  slide: <MoveRight className="size-5" />,
  flip: <FlipVertical2 className="size-5" />,
  pop: <Sparkles className="size-5" />,
  right: <MoveLeft className="size-5" />,
  drop: <MoveDown className="size-5" />,
  swing: <DoorOpen className="size-5" />,
  unfold: <Scroll className="size-5" />,
};

const HOVER_ICONS: Record<SiteHoverEffect, ReactNode> = {
  lift: <MoveUp className="size-5" />,
  tilt: <Rotate3d className="size-5" />,
  spotlight: <Flashlight className="size-5" />,
  glow: <Sun className="size-5" />,
  none: <Hand className="size-5" />,
  shine: <Sparkle className="size-5" />,
  offset: <SquareStack className="size-5" />,
};

const BUTTON_FX_ICONS: Record<SiteButtonEffect, ReactNode> = {
  none: <Hand className="size-5" />,
  shine: <Sparkle className="size-5" />,
  fill: <PaintBucket className="size-5" />,
  arrow: <ArrowRight className="size-5" />,
  magnetic: <Magnet className="size-5" />,
};

const CURSOR_ICONS: Record<SiteCursorEffect, ReactNode> = {
  none: <MousePointer2 className="size-5" />,
  ring: <Circle className="size-5" />,
  dot: <CircleDot className="size-5" />,
  glow: <Flashlight className="size-5" />,
};

const PAGE_TRANSITION_ICONS: Record<SitePageTransition, ReactNode> = {
  fade: <Sun className="size-5" />,
  slide: <MoveLeft className="size-5" />,
  rise: <MoveUp className="size-5" />,
  zoom: <Layers2 className="size-5" />,
  curtain: <Theater className="size-5" />,
  iris: <Aperture className="size-5" />,
};

const INTRO_ICONS: Record<SiteIntro, ReactNode> = {
  none: <Ban className="size-5" />,
  lift: <Blinds className="size-5" />,
  doors: <DoorOpen className="size-5" />,
  fade: <Sun className="size-5" />,
};

/** Recuadro con un ícono: la muestra de las opciones que son puro movimiento. */
function IconTile({ children }: { children: ReactNode }) {
  return <span className="grid h-14 place-items-center rounded-md border border-border bg-muted/50 text-accent-foreground">{children}</span>;
}

/** Barras que crecen con la intensidad del movimiento. */
function IntensitySketch({ level }: { level: number }) {
  return (
    <IconTile>
      <span className="flex h-7 items-end gap-1">
        {['h-1.5', 'h-2.5', 'h-3.5', 'h-5', 'h-7'].map((height, index) => (
          <span key={height} className={cn('block w-1.5 rounded-sm', height, index < level ? 'bg-primary' : 'bg-foreground/15')} />
        ))}
      </span>
    </IconTile>
  );
}

/** Título de muestra con el efecto elegido, con las tipografías y colores del sitio. */
function TitleEffectSample({ effect, theme }: { effect: SiteTitleEffect; theme: WebSiteTheme }) {
  const style: CSSProperties = { ...fontFamily(headingFontOf(theme)), fontWeight: 700, fontSize: 15, color: theme.text };
  if (effect === 'gradient')
    Object.assign(style, { backgroundImage: `linear-gradient(100deg, ${theme.text} 10%, ${theme.accent} 70%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' });
  if (effect === 'words')
    return (
      <span style={style}>
        <span className="inline-block -translate-y-0.5 opacity-50">Tu</span> <span className="inline-block">marca</span>{' '}
        <span className="inline-block translate-y-1 opacity-30">aquí</span>
      </span>
    );
  if (effect === 'marker')
    return (
      <span style={style}>
        Tu marca{' '}
        <span style={{ backgroundImage: `linear-gradient(${theme.accent}73, ${theme.accent}73)`, backgroundRepeat: 'no-repeat', backgroundSize: '100% 40%', backgroundPosition: '0 90%' }}>aquí</span>
      </span>
    );
  if (effect === 'letters')
    return (
      <span style={style}>
        {Array.from('Tu marca aquí').map((letter, index) => (
          <span key={index} className="inline-block whitespace-pre" style={{ transform: `translateY(${Math.max(0, index - 5)}px)`, opacity: 1 - Math.max(0, index - 5) * 0.11 }}>
            {letter}
          </span>
        ))}
      </span>
    );
  if (effect === 'mask')
    return (
      <span style={style} className="inline-flex gap-1">
        {['Tu', 'marca', 'aquí'].map((word, index) => (
          <span key={word} className="inline-block overflow-hidden">
            <span className="inline-block" style={{ transform: `translateY(${index * 32}%)` }}>
              {word}
            </span>
          </span>
        ))}
      </span>
    );
  if (effect === 'roll')
    return (
      <span style={style} className="inline-flex gap-1">
        {['Tu', 'marca', 'aquí'].map((word, index) => (
          <span key={word} className="inline-block" style={{ transform: `perspective(80px) rotateX(${index * -32}deg)`, opacity: 1 - index * 0.25 }}>
            {word}
          </span>
        ))}
      </span>
    );
  if (effect === 'type')
    return (
      <span style={style}>
        Tu marca a<span className="ml-0.5 inline-block h-4 w-0.5 align-middle" style={{ backgroundColor: theme.accent }} />
      </span>
    );
  return <span style={style}>Tu marca aquí</span>;
}

/** Tarjeta en miniatura con el estilo elegido y los colores del sitio. */
function CardSample({ variant, theme }: { variant: SiteCardStyle; theme: WebSiteTheme }) {
  const radius = Math.min(RADIUS_VALUES[theme.radius].px, 12);
  const style: CSSProperties = { borderRadius: radius, padding: 8, width: '70%', backgroundColor: `${theme.text}0a`, border: `1px solid ${theme.text}26` };
  if (variant === 'shadow') Object.assign(style, { border: '1px solid transparent', boxShadow: '0 6px 16px -8px rgb(0 0 0 / .45)', backgroundColor: theme.background });
  else if (variant === 'flat') Object.assign(style, { border: '1px solid transparent' });
  else if (variant === 'brutal') Object.assign(style, { border: `2px solid ${theme.text}`, boxShadow: `3px 3px 0 ${theme.text}`, backgroundColor: theme.background });
  else if (variant === 'glass') Object.assign(style, { backgroundColor: `${theme.text}12`, border: `1px solid ${theme.text}30` });
  return (
    <span className="block" style={style}>
      <span className="block h-1.5 w-2/3 rounded-full" style={{ backgroundColor: theme.text }} />
      <span className="mt-1 block h-1 w-full rounded-full opacity-40" style={{ backgroundColor: theme.text }} />
    </span>
  );
}

/** Página en miniatura con un estilo completo: sus colores, su letra y su botón. */
function KitThumb({ kit }: { kit: ThemeKit }) {
  const theme = { ...DEFAULT_KIT_BASE, ...kitTheme(kit) } as WebSiteTheme;
  const title = theme.headingFont === 'same' ? theme.font : theme.headingFont;
  return (
    <span className="block overflow-hidden rounded-md border border-border" style={{ backgroundColor: theme.background, color: theme.text }}>
      <span className="flex items-center justify-between px-2 py-1.5" style={{ backgroundColor: theme.primary }}>
        <span className="block h-1 w-6 rounded-full" style={{ backgroundColor: readableOn(theme.primary) }} />
        <span className="block h-1 w-8 rounded-full opacity-60" style={{ backgroundColor: readableOn(theme.primary) }} />
      </span>
      <span className="block space-y-1.5 px-2 py-2.5">
        <span className="block truncate text-base leading-tight" style={{ ...fontFamily(title), fontWeight: HEADING_WEIGHT_INFO[theme.headingWeight].value, textTransform: theme.headingCase === 'uppercase' ? 'uppercase' : 'none' }}>
          Tu negocio
        </span>
        <span className="block text-[11px] leading-snug opacity-75" style={fontFamily(theme.font)}>
          Así se lee el texto.
        </span>
        <ButtonSample variant={theme.buttonStyle} theme={theme} />
      </span>
    </span>
  );
}

const SPACING_GAP: Record<SiteSpacing, string> = { compact: 'gap-0.5', normal: 'gap-1.5', airy: 'gap-3' };

interface ThemePanelProps {
  theme: WebSiteTheme;
  onChange: (patch: Partial<WebSiteTheme>) => void;
  disabled: boolean;
  /** Aplica una intensidad de movimiento a TODO el sitio (tema y secciones) en un solo paso. Sin esto, solo cambia el tema. */
  onApplyMotion?: (preset: MotionPreset) => void;
}

const DEFAULT_KIT_BASE: Partial<WebSiteTheme> = { headingFont: 'same', headingCase: 'normal', headingWeight: 'bold', radius: 'soft' };

/** Apariencia del sitio: estilos completos, paletas, colores, tipografías, botones, tarjetas, bordes, espacio, ancho y animación (solo modo guiado). */
export function ThemePanel({ theme, onChange, disabled, onApplyMotion }: ThemePanelProps) {
  const problems = themeProblems(theme);
  const activePalette = THEME_PALETTES.find((palette) => (['primary', 'accent', 'background', 'text'] as const).every((key) => palette.colors[key].toLowerCase() === theme[key].toLowerCase()));
  const activePairing = FONT_PAIRINGS.find((pairing) => pairing.font === theme.font && pairing.headingFont === theme.headingFont);
  const headingFont = headingFontOf(theme);
  const currentKit = activeKit(theme);

  const textFonts = FONT_OPTIONS.filter((font) => !FONT_STACKS[font].headingOnly || font === theme.font);

  return (
    <div className={cn('@container space-y-6', SITE_FONT_CLASSES)}>
      {problems.length > 0 ? (
        <div role="status" className="space-y-1.5 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4" aria-hidden="true" /> Ojo con la legibilidad
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <Section title="Estilos completos" description="Un clic cambia todo el diseño: colores, tipografías, botones, tarjetas, espacio y animación, pensados para combinar. Tus textos y fotos no cambian. Después puedes ajustar cada detalle abajo.">
        <ChoiceGroup
          label="Elige un estilo"
          value={currentKit?.id ?? ''}
          disabled={disabled}
          onChange={(id) => {
            const kit = THEME_KITS.find((item) => item.id === id);
            if (kit) onChange(kitTheme(kit));
          }}
          options={THEME_KITS.map((kit) => ({ value: kit.id, label: kit.label, description: kit.description, preview: <KitThumb kit={kit} /> }))}
          hint={currentKit ? undefined : 'Tu diseño es personalizado: ningún estilo completo coincide exactamente.'}
        />
      </Section>

      <Section title="Paletas listas" description="Un clic cambia los cuatro colores del sitio. Todas están probadas para que el texto se lea bien; después puedes ajustarlas.">
        <ChoiceGroup
          label="Elige una paleta"
          value={activePalette?.id ?? ''}
          disabled={disabled}
          onChange={(id) => {
            const palette = THEME_PALETTES.find((item) => item.id === id);
            if (palette) onChange({ ...palette.colors });
          }}
          options={THEME_PALETTES.map((palette) => ({
            value: palette.id,
            label: palette.label,
            description: `Ideal para: ${palette.mood}`,
            preview: <PaletteThumb colors={palette.colors} />,
          }))}
          hint={activePalette ? undefined : 'Tus colores son personalizados: ninguna paleta coincide exactamente.'}
        />
      </Section>

      <Section title="Colores personalizados" description="Si ya tienes los colores de tu marca (los de tu logo), escríbelos aquí. Si no, quédate con una paleta lista.">
        <div className="grid gap-4 @md:grid-cols-2">
          {COLOR_FIELDS.map((field) => (
            <ColorField key={field.key} label={field.label} hint={field.hint} value={theme[field.key]} disabled={disabled} onChange={(hex) => onChange({ [field.key]: hex })} />
          ))}
        </div>
      </Section>

      <Section title="Combinaciones de tipografía" description="Un tipo de letra para los títulos y otro para el texto, que se ven bien juntos. Si dudas, elige “Moderna”.">
        <ChoiceGroup
          label="Elige una combinación"
          value={activePairing?.id ?? ''}
          disabled={disabled}
          onChange={(id) => {
            const pairing = FONT_PAIRINGS.find((item) => item.id === id);
            if (pairing) onChange({ font: pairing.font, headingFont: pairing.headingFont });
          }}
          options={FONT_PAIRINGS.map((pairing) => {
            const titleFont = pairing.headingFont === 'same' ? pairing.font : pairing.headingFont;
            return {
              value: pairing.id,
              label: pairing.label,
              description: pairing.headingFont === 'same' ? FONT_STACKS[pairing.font].label : `${FONT_STACKS[titleFont].label} + ${FONT_STACKS[pairing.font].label}`,
              preview: (
                <Stage theme={theme} className="flex-col items-start gap-0.5">
                  <span className="text-lg leading-tight font-semibold" style={fontFamily(titleFont)}>
                    Título de ejemplo
                  </span>
                  <span className="text-xs" style={fontFamily(pairing.font)}>
                    Texto de ejemplo para leer.
                  </span>
                </Stage>
              ),
            };
          })}
          hint={activePairing ? undefined : 'Elegiste las tipografías por separado (abajo): ninguna combinación coincide exactamente.'}
        />
      </Section>

      <Section title="Tipografías por separado" description="Para afinar: una tipografía para el texto corrido y otra para los títulos.">
        <ChoiceGroup
          label="Tipografía del texto"
          hint="Las que se ven bien en párrafos largos. Las de estilo llamativo (Playfair, Oswald…) quedan solo para títulos."
          value={theme.font}
          disabled={disabled}
          onChange={(font) => onChange({ font })}
          options={textFonts.map((font) => ({
            value: font,
            label: FONT_STACKS[font].label,
            description: FONT_STACKS[font].headingOnly ? 'Solo para títulos: elige otra para el texto.' : FONT_STACKS[font].description,
            preview: (
              <Stage theme={theme} className="flex-col gap-0.5">
                <span className="text-xl leading-none" style={fontFamily(font)}>
                  Aa
                </span>
                <span className="text-[11px]" style={fontFamily(font)}>
                  Texto de ejemplo
                </span>
              </Stage>
            ),
          }))}
        />
        <ChoiceGroup<SiteHeadingFont>
          label="Tipografía de los títulos"
          hint="“La misma del texto” es lo más seguro. Una distinta le da personalidad."
          value={theme.headingFont}
          disabled={disabled}
          onChange={(next) => onChange({ headingFont: next })}
          options={[
            {
              value: 'same',
              label: 'La misma del texto',
              description: 'Todo el sitio con una sola letra.',
              preview: (
                <Stage theme={theme} className="flex-col gap-0.5">
                  <span className="text-xl leading-none font-semibold" style={fontFamily(theme.font)}>
                    Aa
                  </span>
                  <span className="text-[11px]" style={fontFamily(theme.font)}>
                    Título de ejemplo
                  </span>
                </Stage>
              ),
            },
            ...FONT_OPTIONS.map((font) => ({
              value: font as SiteHeadingFont,
              label: FONT_STACKS[font].label,
              description: FONT_STACKS[font].description,
              preview: (
                <Stage theme={theme} className="flex-col gap-0.5">
                  <span className="text-xl leading-none font-semibold" style={fontFamily(font)}>
                    Aa
                  </span>
                  <span className="text-[11px] font-semibold" style={fontFamily(font)}>
                    Título de ejemplo
                  </span>
                </Stage>
              ),
            })),
          ]}
        />
      </Section>

      <Section title="Estilo de los botones" description="Así se verán “Cotizar”, “Reservar” y todos los botones del sitio, con tus colores.">
        <ChoiceGroup<SiteButtonStyle>
          label="Estilo"
          value={theme.buttonStyle}
          disabled={disabled}
          columns={4}
          onChange={(buttonStyle) => onChange({ buttonStyle })}
          options={BUTTON_STYLES.map((variant) => ({
            value: variant,
            label: BUTTON_STYLE_INFO[variant].label,
            description: BUTTON_STYLE_INFO[variant].description,
            preview: (
              <Stage theme={theme}>
                <ButtonSample variant={variant} theme={theme} />
              </Stage>
            ),
          }))}
        />
      </Section>

      <Section title="Tarjetas" description="Cómo se ven los recuadros de servicios, planes, testimonios y más.">
        <ChoiceGroup<SiteCardStyle>
          label="Estilo de las tarjetas"
          value={theme.cardStyle}
          disabled={disabled}
          onChange={(cardStyle) => onChange({ cardStyle })}
          options={CARD_STYLES.map((variant) => ({
            value: variant,
            label: CARD_STYLE_INFO[variant].label,
            description: CARD_STYLE_INFO[variant].description,
            preview: (
              <Stage theme={theme}>
                <CardSample variant={variant} theme={theme} />
              </Stage>
            ),
          }))}
        />
      </Section>

      <Section title="Títulos y bordes">
        <ChoiceGroup<SiteHeadingWeight>
          label="Grosor de los títulos"
          value={theme.headingWeight}
          disabled={disabled}
          columns={4}
          onChange={(headingWeight) => onChange({ headingWeight })}
          options={HEADING_WEIGHTS.map((weight) => ({
            value: weight,
            label: HEADING_WEIGHT_INFO[weight].label,
            description: HEADING_WEIGHT_INFO[weight].description,
            preview: (
              <Stage theme={theme}>
                <span className="text-lg leading-none" style={{ ...fontFamily(headingFont), fontWeight: HEADING_WEIGHT_INFO[weight].value }}>
                  Título
                </span>
              </Stage>
            ),
          }))}
        />
        <ChoiceGroup
          label="Títulos en mayúsculas"
          value={theme.headingCase}
          disabled={disabled}
          columns={2}
          onChange={(headingCase) => onChange({ headingCase })}
          options={[
            {
              value: 'normal',
              label: 'Normales',
              description: 'Más cercanos y fáciles de leer.',
              preview: (
                <Stage theme={theme}>
                  <span className="text-sm font-semibold" style={fontFamily(headingFont)}>
                    Nuestros servicios
                  </span>
                </Stage>
              ),
            },
            {
              value: 'uppercase',
              label: 'MAYÚSCULAS',
              description: 'Más formales; van bien con letras condensadas.',
              preview: (
                <Stage theme={theme}>
                  <span className="text-sm font-semibold tracking-wide uppercase" style={fontFamily(headingFont)}>
                    Nuestros servicios
                  </span>
                </Stage>
              ),
            },
          ]}
        />
        <ChoiceGroup<SiteRadius>
          label="Bordes de botones y tarjetas"
          value={theme.radius}
          disabled={disabled}
          onChange={(radius) => onChange({ radius })}
          options={RADIUS_OPTIONS.map((radius) => ({
            value: radius,
            label: RADIUS_VALUES[radius].label,
            description: radius === 'none' ? 'Esquinas rectas; serio y moderno.' : radius === 'soft' ? 'Esquinas apenas redondeadas; lo más usado.' : radius === 'medium' ? 'Redondeo marcado; moderno y amable.' : 'Muy redondeadas; amable y juvenil.',
            preview: (
              <Stage theme={theme} className="gap-2">
                <span className="block h-8 w-10 border-2" style={{ borderRadius: RADIUS_VALUES[radius].px, borderColor: theme.accent }} />
                <span className="block h-4 w-8" style={{ borderRadius: Math.min(RADIUS_VALUES[radius].px, 12), backgroundColor: theme.accent }} />
              </Stage>
            ),
          }))}
        />
      </Section>

      <Section title="Espacio y ancho">
        <ChoiceGroup<SiteSpacing>
          label="Espacio entre secciones"
          value={theme.spacing}
          disabled={disabled}
          onChange={(spacing) => onChange({ spacing })}
          options={SPACING_OPTIONS.map((spacing) => ({
            value: spacing,
            label: SPACING_INFO[spacing].label,
            description: SPACING_INFO[spacing].description,
            preview: (
              <Stage theme={theme} className={cn('flex-col', SPACING_GAP[spacing])}>
                <span className="block h-3 w-3/4 rounded-[3px] opacity-25" style={{ backgroundColor: theme.text }} />
                <span className="block h-3 w-3/4 rounded-[3px] opacity-25" style={{ backgroundColor: theme.text }} />
                <span className="block h-3 w-3/4 rounded-[3px] opacity-25" style={{ backgroundColor: theme.text }} />
              </Stage>
            ),
          }))}
        />
        <ChoiceGroup<SiteWidth>
          label="Ancho del contenido"
          value={theme.width}
          disabled={disabled}
          onChange={(width) => onChange({ width })}
          options={WIDTH_OPTIONS.map((width) => ({
            value: width,
            label: width === 'narrow' ? 'Angosto' : width === 'normal' ? 'Centrado' : 'Ancho',
            description: width === 'narrow' ? 'Como una revista: ideal para mucho texto.' : width === 'normal' ? 'Líneas más cortas: se lee más cómodo.' : 'Más espacio para fotos y tarjetas en pantallas grandes.',
            preview: (
              <Stage theme={theme}>
                <span className={cn('block h-8 rounded-[3px] opacity-25', width === 'narrow' ? 'w-1/2' : width === 'normal' ? 'w-2/3' : 'w-full')} style={{ backgroundColor: theme.text }} />
              </Stage>
            ),
          }))}
        />
      </Section>

      <Section
        title="Intensidad del movimiento"
        description={
          onApplyMotion
            ? 'Un clic pone a todo el sitio en movimiento: títulos, botones, transiciones entre secciones y fondos, con un ritmo que combina. Tus textos, fotos, colores y diseños no cambian, y puedes deshacerlo. Después ajusta cada detalle abajo o en cada sección.'
            : 'Un clic ajusta títulos, botones y apariciones con un ritmo que combina. Después puedes cambiar cada detalle abajo.'
        }
      >
        <ChoiceGroup
          label="Elige la intensidad"
          value={activeMotionPreset(theme)?.id ?? ''}
          disabled={disabled}
          columns={3}
          onChange={(id) => {
            const preset = MOTION_PRESETS.find((item) => item.id === id);
            if (!preset) return;
            if (onApplyMotion) onApplyMotion(preset);
            else onChange(preset.theme);
          }}
          options={MOTION_PRESETS.map((preset, level) => ({ value: preset.id, label: preset.label, description: preset.description, preview: <IntensitySketch level={level} /> }))}
        />
      </Section>

      <Section
        title="Animación al bajar"
        description="Cómo aparecen las secciones cuando la persona baja por la página. Lo sutil suele verse más profesional. Para verlo mientras editas, usa «Ver con movimiento» sobre la vista previa."
      >
        <ChoiceGroup<SiteAnimation>
          label="Animación"
          value={theme.animation}
          disabled={disabled}
          columns={3}
          onChange={(animation) => onChange({ animation })}
          options={ANIMATION_OPTIONS.map((animation) => ({
            value: animation,
            label: ANIMATION_INFO[animation].label,
            description: ANIMATION_INFO[animation].description,
            preview: (
              <span className="grid h-14 place-items-center rounded-md border border-border bg-muted/50 text-accent-foreground">{ANIMATION_ICONS[animation]}</span>
            ),
          }))}
        />
        <SwitchRow
          label="Elementos en cascada"
          description="Tarjetas, fotos y elementos de cada sección aparecen uno tras otro, no todos juntos."
          checked={theme.cascade}
          disabled={disabled}
          onChange={(cascade) => onChange({ cascade })}
        />
      </Section>

      <Section title="Título de la portada" description="Un toque de movimiento o color en el título grande de la portada. Si quieres, también en los títulos de las demás secciones.">
        <ChoiceGroup<SiteTitleEffect>
          label="Efecto del título"
          value={theme.titleEffect}
          disabled={disabled}
          columns={2}
          onChange={(titleEffect) => onChange({ titleEffect })}
          options={TITLE_EFFECTS.map((effect) => ({
            value: effect,
            label: TITLE_EFFECT_INFO[effect].label,
            description: TITLE_EFFECT_INFO[effect].description,
            preview: (
              <Stage theme={theme} className="h-14">
                <TitleEffectSample effect={effect} theme={theme} />
              </Stage>
            ),
          }))}
        />
        <SwitchRow
          label="También en los títulos de las secciones"
          description="El mismo efecto corre en cada título cuando aparece en pantalla."
          checked={theme.headingEffects}
          disabled={disabled || theme.titleEffect === 'none'}
          onChange={(headingEffects) => onChange({ headingEffects })}
        />
      </Section>

      <Section title="Efectos al pasar el mouse" description="Cómo reaccionan las tarjetas de servicios, planes y testimonios al pasar el mouse. En celulares no hay mouse: ahí se ven quietas.">
        <ChoiceGroup<SiteHoverEffect>
          label="Tarjetas"
          value={theme.hoverEffect}
          disabled={disabled}
          columns={3}
          onChange={(hoverEffect) => onChange({ hoverEffect })}
          options={HOVER_EFFECTS.map((effect) => ({
            value: effect,
            label: HOVER_EFFECT_INFO[effect].label,
            description: HOVER_EFFECT_INFO[effect].description,
            preview: <IconTile>{HOVER_ICONS[effect]}</IconTile>,
          }))}
        />
        <ChoiceGroup<SiteButtonEffect>
          label="Botones"
          value={theme.buttonEffect}
          disabled={disabled}
          columns={3}
          onChange={(buttonEffect) => onChange({ buttonEffect })}
          options={BUTTON_EFFECTS.map((effect) => ({ value: effect, label: BUTTON_EFFECT_INFO[effect].label, description: BUTTON_EFFECT_INFO[effect].description, preview: <IconTile>{BUTTON_FX_ICONS[effect]}</IconTile> }))}
        />
        <ChoiceGroup<SiteCursorEffect>
          label="Puntero del mouse"
          hint="Se ve en el sitio publicado, no en la vista previa."
          value={theme.cursorEffect}
          disabled={disabled}
          columns={2}
          onChange={(cursorEffect) => onChange({ cursorEffect })}
          options={CURSOR_EFFECTS.map((effect) => ({ value: effect, label: CURSOR_EFFECT_INFO[effect].label, description: CURSOR_EFFECT_INFO[effect].description, preview: <IconTile>{CURSOR_ICONS[effect]}</IconTile> }))}
        />
      </Section>

      <Section title="Más efectos" description="Detalles que hoy traen los sitios modernos. Todos respetan a quien pidió «reducir movimiento» en su teléfono o computador.">
        <div className="space-y-3">
          <SwitchRow
            label="Cifras que cuentan"
            description="Los números de la sección «Cifras» suben desde cero cuando aparecen en pantalla (por ejemplo, +1.200 clientes)."
            checked={theme.counters}
            disabled={disabled}
            onChange={(counters) => onChange({ counters })}
          />
          <SwitchRow
            label="Barra de avance al bajar"
            description="Una línea fina arriba de la pantalla se llena a medida que la persona baja por la página."
            checked={theme.scrollProgress}
            disabled={disabled}
            onChange={(scrollProgress) => onChange({ scrollProgress })}
          />
          <SwitchRow
            label="Transición entre páginas"
            description="Al pasar de una página del sitio a otra, el cambio se anima en vez de saltar."
            checked={theme.pageTransitions}
            disabled={disabled}
            onChange={(pageTransitions) => onChange({ pageTransitions })}
          />
          {theme.pageTransitions ? (
            <ChoiceGroup<SitePageTransition>
              label="Cómo cambia de página"
              hint="Se ve en el sitio publicado, en Chrome, Edge y Safari. En otros navegadores la página cambia como siempre."
              value={theme.pageTransitionStyle}
              disabled={disabled}
              columns={3}
              onChange={(pageTransitionStyle) => onChange({ pageTransitionStyle })}
              options={PAGE_TRANSITION_STYLES.map((style) => ({ value: style, label: PAGE_TRANSITION_INFO[style].label, description: PAGE_TRANSITION_INFO[style].description, preview: <IconTile>{PAGE_TRANSITION_ICONS[style]}</IconTile> }))}
            />
          ) : null}
          <ChoiceGroup<SiteIntro>
            label="Bienvenida"
            hint="Dura unos dos segundos, una sola vez por visita y solo en la página de inicio publicada."
            value={theme.intro}
            disabled={disabled}
            columns={2}
            onChange={(intro) => onChange({ intro })}
            options={INTRO_STYLES.map((intro) => ({ value: intro, label: INTRO_INFO[intro].label, description: INTRO_INFO[intro].description, preview: <IconTile>{INTRO_ICONS[intro]}</IconTile> }))}
          />
        </div>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <MousePointer2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Los videos, los fondos que se mueven y las transiciones entre secciones se eligen en cada sección: pestaña Contenido → la sección → «Fondo, movimiento y espacio».
        </p>
      </Section>
    </div>
  );
}
