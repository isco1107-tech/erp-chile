import { z } from 'zod';
import type { WebSiteTheme } from '@/lib/web-sites/theme';
import type { PageantMotion } from './pageant-motion';
import { derivePaletteTokens, parsePageantPalette, type PageantPalette } from './pageant-palette';
import type { PageantTypography } from './pageant-typography';

/**
 * Estilo del micrositio del certamen: su lenguaje visual completo (composición
 * de la portada, tipografía de fábrica, fondos y formas), no solo sus colores.
 *
 *   - `gala`: el de siempre. Portada centrada, tiara, letra fina y secciones
 *     claras alternadas. Un sitio sin estilo guardado es «gala».
 *   - `festival`: escenario nocturno. Portada a la izquierda con letra gruesa,
 *     estrella de ocho puntas en neón con la corona al centro, cintas de luz y
 *     todas las secciones oscuras. Para un certamen que nace de un festival.
 *
 * Puro y sin datos de ningún certamen: el estilo se elige en «Sitio público» y
 * vive en `publicSiteDesign.options` (no necesita migración).
 */

export const PAGEANT_LOOKS = ['gala', 'festival'] as const;
export type PageantLook = (typeof PAGEANT_LOOKS)[number];
export const pageantLookSchema = z.enum(PAGEANT_LOOKS).catch('gala').default('gala');

export const PAGEANT_LOOK_INFO: Record<PageantLook, { label: string; description: string }> = {
  gala: { label: 'Gala', description: 'Portada centrada con tiara, letra fina y secciones claras alternadas con noche.' },
  festival: { label: 'Festival', description: 'Escenario nocturno: letra gruesa, estrella de neón con corona, cintas de luz y todo el sitio oscuro.' },
};

/** Protagonista de la portada en el estilo «Festival». */
export const PAGEANT_HERO_VISUALS = ['star', 'cover'] as const;
export type PageantHeroVisual = (typeof PAGEANT_HERO_VISUALS)[number];
export const pageantHeroVisualSchema = z.enum(PAGEANT_HERO_VISUALS).catch('star').default('star');

/** Atributo del contenedor `.pgs` que activa la hoja del estilo (`styles-festival.ts`). */
export const PAGEANT_LOOK_ATTRIBUTE = 'data-look';

/**
 * Colores de fábrica del estilo «Festival»: noche casi negra, lila para la
 * palabra destacada y coral para etiquetas y botones. Los lee la hoja del
 * estilo, el estudio visual, la vista previa del panel y la imagen para
 * compartir, así todos muestran lo mismo.
 */
export const FESTIVAL_COLORS = {
  night: '#05060f',
  night2: '#0a0c1d',
  night3: '#170f3a',
  text: '#f6f4ff',
  accent: '#c6aef5',
  accentBright: '#efe8ff',
  accentMid: '#8f6be8',
  spark: '#ff8d62',
  onAccent: '#0b0618',
  cobalt: '#2467ff',
  cyan: '#35c9f5',
  violet: '#7a3cf0',
  magenta: '#e23ea0',
} as const;

/** Lo que cada estilo trae puesto: colores y letra propios (sin elegir = los de fábrica) y cuánto se mueve. */
export interface PageantLookPaint {
  palette: PageantPalette | null;
  typography: PageantTypography;
  motion: PageantMotion;
}

/** Un festival es escenario: su estilo parte con el movimiento completo. */
const LOOK_MOTION: Record<PageantLook, PageantMotion> = { gala: 'suave', festival: 'show' };

/**
 * Qué colores, letra y movimiento quedan al cambiar de estilo. Los de un estilo no sirven en
 * el otro (una paleta clara de gala apagaría el neón), así que el elegido parte
 * con los suyos; los que se dejan quedan guardados para quien vuelve atrás.
 */
export function changePageantLook(
  kept: Partial<Record<PageantLook, PageantLookPaint>>,
  from: PageantLook,
  to: PageantLook,
  current: PageantLookPaint
): { paint: PageantLookPaint; kept: Partial<Record<PageantLook, PageantLookPaint>> } {
  const next = { ...kept, [from]: current };
  return { paint: next[to] ?? { palette: null, typography: {}, motion: LOOK_MOTION[to] }, kept: next };
}

type StudioTheme = Pick<WebSiteTheme, 'primary' | 'accent' | 'background' | 'text' | 'font' | 'headingFont' | 'headingWeight' | 'radius' | 'width'>;

/**
 * Tema de las secciones del estudio visual en el estilo «Festival»: oscuras y
 * con la misma letra que el resto. Sin esto, un bloque de texto quedaba como un
 * recuadro blanco en medio de la noche. Con colores propios salen de la paleta.
 */
export function festivalStudioTheme(palette: PageantPalette | null): StudioTheme {
  const tokens = palette ? derivePaletteTokens(palette).main : null;
  return {
    primary: tokens?.['--a'] ?? FESTIVAL_COLORS.accent,
    accent: tokens?.['--a'] ?? FESTIVAL_COLORS.spark,
    background: tokens?.['--night'] ?? FESTIVAL_COLORS.night,
    text: FESTIVAL_COLORS.text,
    font: 'poppins',
    headingFont: 'same',
    headingWeight: 'bold',
    radius: 'soft',
    width: 'wide',
  };
}

/** El tema del estudio visual según el estilo del sitio («gala» lo deja como está). */
export function applyLookToStudioTheme(theme: WebSiteTheme, look: PageantLook, palette: unknown): WebSiteTheme {
  return look === 'festival' ? { ...theme, ...festivalStudioTheme(parsePageantPalette(palette)) } : theme;
}
