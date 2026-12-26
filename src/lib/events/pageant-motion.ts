import { z } from 'zod';
import type { WebSiteTheme } from '@/lib/web-sites/theme';
import { FESTIVAL_STAR_VALLEY, festivalStarVertices } from './festival-art';

/**
 * Movimiento del micrositio del certamen (`publicSiteDesign.options.motion`),
 * independiente del estilo: sirve igual en «Gala» y en «Festival».
 *
 *   - `suave`: el de siempre. Lo que entra en pantalla aparece con un fundido.
 *   - `show`: puesta en escena completa. Focos, polvo de estrellas y flashes de
 *     cámara, títulos palabra por palabra, fotos que se abren en forma de
 *     estrella y cambios de sección con un telón de ocho puntas.
 *
 * Aquí vive solo lo puro (opciones, geometría del telón, cifras y textos). La
 * hoja está en `components/public/pageant/styles-motion.ts` y lo que necesita
 * navegador en `components/public/pageant/motion/`.
 */

export const PAGEANT_MOTIONS = ['suave', 'show'] as const;
export type PageantMotion = (typeof PAGEANT_MOTIONS)[number];
export const pageantMotionSchema = z.enum(PAGEANT_MOTIONS).catch('suave').default('suave');

export const PAGEANT_MOTION_INFO: Record<PageantMotion, { label: string; description: string }> = {
  suave: { label: 'Suave', description: 'Cada parte aparece con un fundido al bajar por la página.' },
  show: { label: 'Espectáculo', description: 'Focos, polvo de estrellas, flashes, títulos por palabra y cambios de sección con telón de estrella.' },
};

/** Atributo del contenedor `.pgs` que activa la hoja del movimiento. */
export const PAGEANT_MOTION_ATTRIBUTE = 'data-show';

// ── Telón de estrella ───────────────────────────────────────────────────────

const px = (value: number) => `${Math.round(value * 10) / 10}px`;

function corners(x: number, y: number, radius: number, turn: number): string {
  return festivalStarVertices(radius, undefined, turn).map(([dx, dy]) => `${px(x + dx)} ${px(y + dy)}`).join(', ');
}

/** Radio con que una estrella abierta en (x, y) ya cubre toda la pantalla: su esquina recta pasa la esquina más lejana. */
export function starReach(x: number, y: number, width: number, height: number): number {
  const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  return Math.ceil((far / FESTIVAL_STAR_VALLEY) * 1.02);
}

export interface StarCutFrames {
  /** La escena nueva, vista a través de la estrella que crece. */
  scene: string[];
  /** El borde de luz que va por delante. */
  edge: string[];
}

/** Cuadros del telón: la estrella crece y termina de girar a la vez. Siempre la misma cantidad de esquinas, para poder interpolar. */
export function starCutFrames(x: number, y: number, width: number, height: number, steps = 8): StarCutFrames {
  const reach = starReach(x, y, width, height);
  const frames = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  return {
    scene: frames.map((t) => `polygon(${corners(x, y, reach * t, (t - 1) * 45)})`),
    // Estrella con un hueco también de estrella. El primer punto de cada contorno se repite para cerrarlo antes de saltar al otro.
    edge: frames.map((t) => {
      const outer = corners(x, y, reach * t * 1.1 + 26 * Math.min(1, t * steps), (t - 1) * 45);
      const inner = corners(x, y, reach * t, (t - 1) * 45);
      return `polygon(evenodd, ${outer}, ${outer.split(', ')[0]}, ${inner}, ${inner.split(', ')[0]}, ${outer.split(', ')[0]})`;
    }),
  };
}

/** Radio (en % de la caja) con que la estrella ya muestra la foto entera, esquinas incluidas. */
export const STAR_IRIS_OPEN = Math.ceil(((50 * Math.SQRT2) / FESTIVAL_STAR_VALLEY) * 1.02);

/** La misma estrella en porcentajes de una caja, para abrir una foto (se estira con ella). */
export function starIris(radius: number, turn = 0): string {
  return `polygon(${festivalStarVertices(radius, undefined, turn).map(([dx, dy]) => `${(50 + dx).toFixed(1)}% ${(50 + dy).toFixed(1)}%`).join(', ')})`;
}

// ── Cifras y textos ─────────────────────────────────────────────────────────

export interface CountPlan {
  target: number;
  /** El texto con la cuenta en `value`; al llegar al final devuelve exactamente el original. */
  at: (progress: number) => string;
}

/**
 * Cómo contar desde cero hasta la cifra de un texto («74», «$1.250», «12 cupos»).
 * Un texto sin una cifra única, o que parece un año, no se cuenta: se deja tal cual.
 */
export function countPlan(text: string): CountPlan | null {
  const match = /^(\D*)(\d{1,3}(?:\.\d{3})+|\d{1,3})(\D*)$/.exec(text.trim());
  if (!match) return null;
  const [, before, digits, after] = match as unknown as [string, string, string, string];
  const target = Number(digits.replaceAll('.', ''));
  if (target < 2) return null;
  const write = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, '.');
  return { target, at: (progress) => (progress >= 1 ? text : `${before}${write(Math.round(target * Math.max(0, progress)))}${after}`) };
}

/** Palabras de un título, para que entren una tras otra. */
export function titleWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

// ── Secciones del estudio visual ────────────────────────────────────────────

/** Con el movimiento completo, las secciones del estudio que estaban quietas también entran en escena. Lo elegido a mano se respeta. */
export function applyMotionToStudioTheme(theme: WebSiteTheme, motion: PageantMotion): WebSiteTheme {
  if (motion !== 'show') return theme;
  return {
    ...theme,
    animation: theme.animation === 'none' ? 'rise' : theme.animation,
    titleEffect: theme.titleEffect === 'none' ? 'words' : theme.titleEffect,
    cascade: true,
    counters: true,
  };
}
