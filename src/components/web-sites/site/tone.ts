import type { WebSiteBlock } from '@/lib/web-sites/blocks';
import { brightOn, contrastRatio, darkColor, isDarkBackground, readableOn, velvetColor, type WebSiteTheme } from '@/lib/web-sites/theme';
import { backgroundVideoSource, safeImageSrc, type BackgroundVideoSource } from '@/lib/web-sites/urls';

/**
 * "Tonos" de una franja: el fondo y los colores que se derivan de él (texto,
 * texto apagado, líneas, tarjetas, botón). Cada tono es una clase CSS
 * (`ws-tone-*`) que define las variables locales `--s-*`; todo lo que vive
 * dentro las usa, así que el mismo componente se ve bien sobre fondo claro,
 * de color, oscuro o sobre una foto.
 */

export type Tone = 'default' | 'muted' | 'primary' | 'accent' | 'dark';

/** Texto sobre las franjas oscuras de color «Azul noche». */
export const DARK_FG = '#f3f4f6';

/** Contraste mínimo (WCAG, elementos gráficos y texto grande) para usar el color de acento como botón. */
const MIN_ACCENT_CONTRAST = 3;

/**
 * Variables por tema que dependen del contraste entre los colores elegidos:
 * si el acento se pierde sobre el color principal (paleta "Blanco y negro"),
 * el botón sobre ese fondo se invierte en vez de quedar invisible. Todos los
 * valores son referencias a variables ya validadas o literales de esta lista.
 */
export function toneVariables(theme: WebSiteTheme): Record<string, string> {
  const accentOn = (background: string) => contrastRatio(theme.accent, background) >= MIN_ACCENT_CONTRAST;
  const primaryOnAccent = contrastRatio(theme.primary, theme.accent) >= MIN_ACCENT_CONTRAST;
  const onPage = accentOn(theme.background);
  const onPrimary = accentOn(theme.primary);
  const dark = darkColor(theme);
  if (theme.darkTone === 'brand') {
    // Oscuro de la marca: el texto toma el color de la página y el acento se enciende (el de fondo claro ahí se vería opaco).
    const mark = brightOn(theme.accent, dark);
    const nightPrimary = contrastRatio(theme.primary, '#ffffff') >= 9;
    const markOnPrimary = nightPrimary ? brightOn(theme.accent, theme.primary) : null;
    return {
      ...baseTone(onPage, onPrimary, primaryOnAccent),
      ...(markOnPrimary ? { '--ws-mark-primary': markOnPrimary, '--ws-btn-primary': markOnPrimary, '--ws-btn-primary-fg': readableOn(markOnPrimary) } : {}),
      '--ws-dark': dark,
      '--ws-on-dark': isDarkBackground(theme) ? theme.text : theme.background,
      '--ws-mark-dark': mark,
      '--ws-btn-dark': mark,
      '--ws-btn-dark-fg': readableOn(mark),
    };
  }
  const onDark = accentOn(dark);
  return {
    ...baseTone(onPage, onPrimary, primaryOnAccent),
    '--ws-dark': dark,
    '--ws-on-dark': DARK_FG,
    '--ws-mark-dark': onDark ? 'var(--ws-accent)' : 'var(--ws-on-dark)',
    '--ws-btn-dark': onDark ? 'var(--ws-accent)' : 'var(--ws-on-dark)',
    '--ws-btn-dark-fg': onDark ? 'var(--ws-on-accent)' : 'var(--ws-dark)',
  };
}

function baseTone(onPage: boolean, onPrimary: boolean, primaryOnAccent: boolean): Record<string, string> {
  return {
    '--ws-mark-default': onPage ? 'var(--ws-accent)' : 'var(--ws-text)',
    '--ws-btn-default': onPage ? 'var(--ws-accent)' : 'var(--ws-text)',
    '--ws-btn-default-fg': onPage ? 'var(--ws-on-accent)' : 'var(--ws-bg)',
    '--ws-mark-primary': onPrimary ? 'var(--ws-accent)' : 'var(--ws-on-primary)',
    '--ws-btn-primary': onPrimary ? 'var(--ws-accent)' : 'var(--ws-on-primary)',
    '--ws-btn-primary-fg': onPrimary ? 'var(--ws-on-accent)' : 'var(--ws-primary)',
    '--ws-btn-accent': primaryOnAccent ? 'var(--ws-primary)' : 'var(--ws-on-accent)',
    '--ws-btn-accent-fg': primaryOnAccent ? 'var(--ws-on-primary)' : 'var(--ws-accent)',
  };
}

/** Colores de la portada «Gala» (`HeroGala`): el piso oscuro, el neón y el terciopelo del telón. */
export function stageColors(theme: WebSiteTheme): { background: string; accent: string; velvet: string } {
  const background = darkColor(theme);
  return { background, accent: brightOn(theme.accent, background), velvet: velvetColor(theme.accent) };
}

/**
 * Diseños que arman su propia escena de borde a borde (la familia «Gala»):
 * ponen ellos el espaciado y, mientras no se elija otro fondo, van sobre
 * oscuro. `bleed: false` = usa el margen y el espaciado normales.
 */
const SCENES: Partial<Record<WebSiteBlock['type'], Record<string, { bleed: boolean; dark: boolean }>>> = {
  hero: { gala: { bleed: true, dark: true }, arches: { bleed: true, dark: true }, poster: { bleed: true, dark: true } },
  text: { manifesto: { bleed: false, dark: false } },
  split: { poster: { bleed: true, dark: false } },
  features: { acts: { bleed: true, dark: true } },
  team: { runway: { bleed: true, dark: true } },
  quote: { cinema: { bleed: false, dark: true } },
  timeline: { reel: { bleed: true, dark: false } },
  cta: { finale: { bleed: true, dark: true } },
  marquee: { sash: { bleed: true, dark: true } },
};
const sceneOf = (block: WebSiteBlock) => SCENES[block.type]?.[block.variant];

/** ¿El diseño trae su propia puesta en escena? Entonces no usa la aparición al bajar del tema (salvo que se elija una para esa sección). */
export const isScene = (block: WebSiteBlock) => Boolean(sceneOf(block));

/** ¿Es un diseño de la familia «Gala»? Además de las escenas, los dos que van en una franja normal. Decide si la página lleva su hoja de estilos. */
export const isGala = (block: WebSiteBlock) => isScene(block) || (block.type === 'features' && block.variant === 'headlines') || (block.type === 'steps' && block.variant === 'stairs');

/** Efecto de fondo sobre el color de la franja: degradado de marca (sobre el principal) o tinte suave (sobre el de la página). */
export type SectionFx = 'gradient' | 'soft' | null;

export interface SectionLook {
  tone: Tone;
  /** Foto de fondo (ya validada) o `null`. */
  image: string | null;
  /** Oscurecimiento de la foto, 0–90. */
  overlay: number;
  fx: SectionFx;
  /** Video de fondo (ya validado) o ausente; `image` es entonces su imagen de espera. */
  video?: BackgroundVideoSource | null;
}

/** Foto de fondo pedida en el estilo de la sección, si es válida. */
function styleImage(block: WebSiteBlock): string | null {
  return block.style.background === 'image' ? safeImageSrc(block.style.backgroundImage) : null;
}

/**
 * Fondo real de una sección. La portada y el llamado a la acción en banda
 * tienen un fondo propio cuando el estilo queda en "el de la página" (color
 * principal, o la foto de la portada); el resto respeta lo que se eligió.
 */
export function sectionLook(block: WebSiteBlock): SectionLook {
  const overlay = block.style.overlay;
  const background = block.style.background;
  const chosen: Tone = background === 'image' || background === 'gradient' || background === 'video' ? 'primary' : background === 'soft' ? 'default' : background;
  const fx: SectionFx = background === 'gradient' ? 'gradient' : background === 'soft' ? 'soft' : null;
  // La «Gala» pinta su propio escenario: ningún fondo elegido se vería detrás.
  if (block.type === 'hero' && block.variant === 'gala') return { tone: 'dark', image: null, overlay, fx: null };
  if (background === 'video') {
    const video = backgroundVideoSource(block.style.backgroundVideo);
    // Sin video válido queda como una franja oscura (con la imagen de espera si la hay): «qué falta» lo avisa.
    return { tone: 'dark', image: safeImageSrc(block.style.backgroundImage), overlay, fx: null, video };
  }
  const photo = styleImage(block);
  if (photo) return { tone: 'dark', image: photo, overlay, fx: null };
  if (sceneOf(block)?.dark && chosen === 'default' && !fx) return { tone: 'dark', image: null, overlay, fx };

  if (block.type === 'hero') {
    if (block.variant === 'center' || block.variant === 'full' || block.variant === 'card') {
      const heroPhoto = safeImageSrc(block.imageUrl);
      if (heroPhoto) return { tone: 'dark', image: heroPhoto, overlay, fx: null };
      return { tone: chosen === 'default' && !fx ? 'primary' : chosen, image: null, overlay, fx };
    }
    // La «Vitrina» pinta sus propias fotos con velo oscuro: la franja es oscura (y el encabezado transparente, claro).
    if (block.variant === 'showcase') return { tone: chosen === 'default' && !fx ? 'dark' : chosen, image: null, overlay, fx };
    if (block.variant === 'gradient') return { tone: chosen === 'default' && !fx ? 'primary' : chosen, image: null, overlay, fx: fx ?? (chosen === 'default' ? 'gradient' : null) };
    return { tone: chosen, image: null, overlay, fx };
  }
  if (block.type === 'cta' && block.variant === 'band') return { tone: chosen === 'default' && !fx ? 'accent' : chosen, image: null, overlay, fx };
  if (block.type === 'marquee' && block.variant !== 'big') return { tone: chosen === 'default' && !fx ? 'primary' : chosen, image: null, overlay, fx };
  return { tone: chosen, image: null, overlay, fx };
}

/** Tono del panel de un llamado a la acción en tarjeta: contrasta con la franja que lo rodea. */
export function ctaCardTone(sectionTone: Tone): Tone {
  return sectionTone === 'accent' ? 'primary' : 'accent';
}

export function spacingClass(block: WebSiteBlock): string {
  switch (block.style.spacing) {
    case 'none':
      return 'ws-sp-none';
    case 'sm':
      return 'ws-sp-sm';
    case 'md':
      return 'ws-sp-md';
    case 'lg':
      return 'ws-sp-lg';
    case 'auto':
      if (sceneOf(block)) return sceneOf(block)?.bleed ? 'ws-sp-none' : 'ws-sp-lg';
      if (block.type === 'hero') return block.variant === 'minimal' ? 'ws-sp-md' : block.variant === 'showcase' ? 'ws-sp-none' : 'ws-sp-hero';
      if (block.type === 'divider') return 'ws-sp-none';
      if (block.type === 'marquee') return block.variant === 'big' ? 'ws-sp-sm' : 'ws-sp-xs';
      return 'ws-sp-md';
  }
}

/** ¿El contenido va de borde a borde, sin el margen lateral? (Imagen «a todo el ancho», la portada «Vitrina» y las escenas.) */
export function sectionBleeds(block: WebSiteBlock): boolean {
  return Boolean(sceneOf(block)?.bleed) || (block.type === 'image' && block.size === 'full') || (block.type === 'hero' && block.variant === 'showcase');
}

export type Alignment = 'left' | 'center';

/** Alineación real del contenido: la elegida o la natural de cada tipo de sección. */
export function resolveAlign(block: WebSiteBlock): Alignment {
  if (block.style.align !== 'auto') return block.style.align;
  switch (block.type) {
    case 'hero':
      return block.variant === 'center' || block.variant === 'full' || block.variant === 'card' || block.variant === 'gradient' || block.variant === 'stacked' || block.variant === 'gala' || block.variant === 'arches' ? 'center' : 'left';
    case 'cta':
      return block.variant === 'split' || block.variant === 'banner' ? 'left' : 'center';
    case 'text':
      return block.variant === 'lead' ? 'center' : 'left';
    case 'stats':
      return block.variant === 'side' ? 'left' : 'center';
    case 'steps':
      return block.variant === 'stairs' ? 'left' : 'center';
    case 'quote':
      return block.variant === 'bar' || block.variant === 'photo' ? 'left' : 'center';
    case 'faq':
      return 'left';
    case 'links':
    case 'marquee':
    case 'comparison':
    case 'beforeafter':
    case 'tabs':
    case 'hours':
    case 'areas':
      return 'center';
    case 'timeline':
      return block.variant === 'alternating' ? 'center' : 'left';
    case 'embed':
      return block.variant === 'split' ? 'left' : 'center';
    case 'posts':
      return 'left';
    case 'pricing':
    case 'logos':
    case 'countdown':
    case 'divider':
      return 'center';
    case 'team':
      return block.variant === 'list' ? 'left' : 'center';
    case 'video':
      return block.variant === 'split' ? 'left' : 'center';
    case 'features':
      return block.variant === 'icons' ? 'center' : 'left';
    case 'gallery':
      return 'left';
    case 'split':
    case 'image':
    case 'testimonials':
    case 'map':
    case 'catalog':
    case 'schedule':
      return 'left';
    case 'pricelist':
      return block.variant === 'menu' ? 'center' : 'left';
    case 'contact':
      return block.variant === 'centered' ? 'center' : 'left';
    case 'form':
      return block.variant === 'card' || block.variant === 'steps' ? 'center' : 'left';
  }
}

/** Texto del título principal de una sección (`''` si no tiene): decide cuál lleva el `<h1>` de la página. */
export function blockHeadingText(block: WebSiteBlock): string {
  switch (block.type) {
    case 'hero':
    case 'cta':
    case 'links':
      return block.title.trim();
    case 'quote':
    case 'image':
    case 'divider':
    case 'marquee':
      return '';
    default:
      return block.heading.trim();
  }
}
