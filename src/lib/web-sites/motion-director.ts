import { isExitTransition, type BlockStyle, type BlockType, type SectionPattern, type SectionReveal, type SectionTransition, type WebSiteBlock } from './blocks';
import type { SiteDocument } from './site';
import type { ThemeMotion, WebSiteTheme } from './theme';

/**
 * «Director de movimiento»: un clic deja todo el sitio con un mismo ritmo.
 * Cada intensidad es un ajuste del tema más un reparto de transiciones,
 * apariciones y fondos entre las secciones. Puro y sin azar: el mismo sitio y
 * la misma intensidad dan siempre el mismo resultado. Solo toca campos de
 * movimiento; textos, fotos, colores, diseños y orden quedan igual.
 */

export type MotionTheme = ThemeMotion & Pick<WebSiteTheme, 'animation'>;

/** Reparto por secciones. Las listas se recorren en orden y vuelven a empezar. */
interface MotionPlan {
  /** Transiciones que se van alternando; vacío = ninguna. */
  transitions: readonly SectionTransition[];
  /** Cada cuántos cambios de sección va una transición (1 = en todos los que se pueda). */
  every: number;
  /** Apariciones propias por sección; vacío = la del diseño. */
  reveals: readonly SectionReveal[];
  /** Movimiento de las fotos y videos de fondo. */
  backgrounds: readonly BlockStyle['bgMotion'][];
  /** Fondos vivos para franjas oscuras o de color que no tengan textura; vacío = ninguno. */
  patterns: readonly SectionPattern[];
}

export interface MotionPreset {
  id: string;
  label: string;
  description: string;
  theme: MotionTheme;
  plan: MotionPlan;
}

const STILL: MotionTheme = {
  animation: 'none',
  cascade: false,
  titleEffect: 'none',
  headingEffects: false,
  hoverEffect: 'lift',
  buttonEffect: 'none',
  cursorEffect: 'none',
  counters: false,
  scrollProgress: false,
  pageTransitions: false,
  pageTransitionStyle: 'fade',
  intro: 'none',
};
const NO_PLAN: MotionPlan = { transitions: [], every: 1, reveals: [], backgrounds: ['none'], patterns: [] };

export const MOTION_PRESETS: readonly MotionPreset[] = [
  { id: 'still', label: 'Quieto', description: 'Sin animaciones. Todo a la vista, de inmediato.', theme: STILL, plan: NO_PLAN },
  {
    id: 'subtle',
    label: 'Sutil',
    description: 'Apariciones suaves y nada más. Para estudios jurídicos, salud y servicios.',
    theme: { ...STILL, animation: 'fade', cascade: true, titleEffect: 'words', counters: true, pageTransitions: true },
    plan: NO_PLAN,
  },
  {
    id: 'elegant',
    label: 'Elegante',
    description: 'Títulos que suben tras un telón y secciones que se disuelven. Para hoteles, joyas y arquitectura.',
    theme: { ...STILL, animation: 'rise', cascade: true, titleEffect: 'mask', headingEffects: true, hoverEffect: 'glow', buttonEffect: 'arrow', counters: true, pageTransitions: true },
    plan: { ...NO_PLAN, transitions: ['dissolve', 'cover'], every: 3, backgrounds: ['parallax'] },
  },
  {
    id: 'dynamic',
    label: 'Dinámico',
    description: 'Cada sección entra a su manera y se tapan unas a otras. Para marcas jóvenes, gimnasios y tecnología.',
    theme: { ...STILL, animation: 'rise', cascade: true, titleEffect: 'letters', headingEffects: true, hoverEffect: 'tilt', buttonEffect: 'shine', counters: true, scrollProgress: true, pageTransitions: true, pageTransitionStyle: 'slide' },
    plan: { transitions: ['cover', 'wipe', 'recede'], every: 2, reveals: ['auto', 'slide', 'right', 'zoom'], backgrounds: ['parallax', 'scroll-zoom'], patterns: [] },
  },
  {
    id: 'cinematic',
    label: 'Cinematográfico',
    description: 'Telón de bienvenida, profundidad y secciones que se pliegan. Para productoras, eventos y lanzamientos.',
    theme: { ...STILL, animation: 'zoom', cascade: true, titleEffect: 'mask', headingEffects: true, hoverEffect: 'spotlight', buttonEffect: 'fill', cursorEffect: 'glow', counters: true, scrollProgress: true, pageTransitions: true, pageTransitionStyle: 'iris', intro: 'lift' },
    plan: { transitions: ['recede', 'curtain', 'fold', 'dissolve'], every: 2, reveals: ['auto', 'rise', 'unfold'], backgrounds: ['scroll-zoom', 'zoom', 'parallax'], patterns: ['beams', 'stars'] },
  },
  {
    id: 'extravagant',
    label: 'Extravagante',
    description: 'Todo a la vez: 3D, telones, persianas, cielos estrellados y botones magnéticos. Para fiestas, festivales y artistas.',
    theme: { ...STILL, animation: 'swing', cascade: true, titleEffect: 'roll', headingEffects: true, hoverEffect: 'tilt', buttonEffect: 'magnetic', cursorEffect: 'ring', counters: true, scrollProgress: true, pageTransitions: true, pageTransitionStyle: 'curtain', intro: 'doors' },
    plan: {
      transitions: ['fold', 'blinds', 'recede', 'wipe', 'cover', 'curtain'],
      every: 1,
      reveals: ['auto', 'drop', 'flip', 'right', 'unfold', 'pop', 'slide'],
      backgrounds: ['scroll-zoom', 'pan', 'parallax'],
      patterns: ['stars', 'aurora', 'horizon', 'beams', 'waves', 'orbs'],
    },
  },
];

/** Secciones para leer o llenar con calma: nunca llevan transición ni una aparición especial. */
const CALM: ReadonlySet<BlockType> = new Set(['form', 'contact', 'faq', 'map', 'embed', 'pricelist', 'schedule', 'hours', 'divider']);

const MEDIA = new Set<BlockStyle['background']>(['image', 'video']);
const COLORED = new Set<BlockStyle['background']>(['primary', 'dark', 'gradient']);

/** Texturas que pone el director: al bajar la intensidad se retiran; una textura quieta que eligió la persona, no. */
const LIVE_PATTERNS = new Set<SectionPattern>(MOTION_PRESETS.flatMap((preset) => preset.plan.patterns));

const at = <T,>(list: readonly T[], index: number, fallback: T): T => (list.length === 0 ? fallback : list[index % list.length]!);

function directBlocks(blocks: WebSiteBlock[], plan: MotionPlan): WebSiteBlock[] {
  const visible = blocks.filter((block) => !block.hidden && block.type !== 'divider');
  const transitions = new Map<string, SectionTransition>();
  let used = 0;
  let last = -plan.every;
  // Cada cambio de sección admite una sola transición: o sale la de arriba, o entra la de abajo.
  for (let joint = 0; joint < visible.length - 1 && plan.transitions.length > 0; joint += 1) {
    if (joint - last < plan.every) continue;
    const above = visible[joint]!;
    const below = visible[joint + 1]!;
    if (CALM.has(above.type) || CALM.has(below.type)) continue;
    const transition = at(plan.transitions, used, 'none');
    const target = isExitTransition(transition) ? above : below;
    if (transitions.has(target.id)) continue;
    transitions.set(target.id, transition);
    used += 1;
    last = joint;
  }

  let media = 0;
  let colored = 0;
  return blocks.map((block) => {
    const order = visible.indexOf(block);
    const { background, pattern } = block.style;
    let nextPattern = pattern;
    if (plan.patterns.length > 0 && COLORED.has(background) && pattern === 'none' && !CALM.has(block.type) && order >= 0) {
      nextPattern = at(plan.patterns, colored, 'none');
      colored += 1;
    } else if (plan.patterns.length === 0 && LIVE_PATTERNS.has(pattern)) nextPattern = 'none';
    const style: BlockStyle = {
      ...block.style,
      transition: transitions.get(block.id) ?? 'none',
      reveal: CALM.has(block.type) || order < 0 ? 'auto' : at(plan.reveals, order, 'auto'),
      bgMotion: MEDIA.has(background) ? at(plan.backgrounds, media++, 'none') : 'none',
      pattern: nextPattern,
    };
    return { ...block, style } as WebSiteBlock;
  });
}

/** El sitio completo con la intensidad elegida: tema y secciones de todas sus páginas. */
export function applyMotionPreset(document: SiteDocument, theme: WebSiteTheme, preset: MotionPreset): { document: SiteDocument; theme: WebSiteTheme } {
  return {
    document: { ...document, pages: document.pages.map((page) => ({ ...page, blocks: directBlocks(page.blocks, preset.plan) })) },
    theme: { ...theme, ...preset.theme },
  };
}

/** Intensidad que coincide con el tema (el reparto por secciones se puede haber retocado a mano). */
export function activeMotionPreset(theme: WebSiteTheme): MotionPreset | null {
  return MOTION_PRESETS.find((preset) => (Object.keys(preset.theme) as (keyof MotionTheme)[]).every((key) => preset.theme[key] === theme[key])) ?? null;
}
