import { flushSync } from 'react-dom';
import { starCutFrames } from '@/lib/events/pageant-motion';

/**
 * Cambios de escena del micrositio con la API de transiciones de vista del
 * navegador: el telón de estrella (otra vista, otra sección, el menú) y la foto
 * de una candidata que vuela de su tarjeta a la ficha.
 *
 * El cambio SIEMPRE ocurre: sin la API, con «reducir movimiento» o con otro
 * telón en curso, se aplica al instante. La animación es solo la presentación.
 */

export interface StagePoint {
  x: number;
  y: number;
}

/** Marca en `<html>` mientras dura un cambio: la hoja del movimiento ajusta con ella los pseudo-elementos de la transición. */
const MARK = 'pgsCut';
/** Nombre de la foto que viaja entre la tarjeta y la ficha. */
const PORTRAIT = 'pgs-portrait';
const DURATION = 1050;

export function canCut(): boolean {
  return typeof document.startViewTransition === 'function' && !(MARK in document.documentElement.dataset) && document.visibilityState === 'visible' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function centerOf(element: Element): StagePoint {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function begin(kind: 'star' | 'portrait', change: () => void): ViewTransition {
  const root = document.documentElement;
  root.dataset[MARK] = kind;
  const transition = document.startViewTransition(change);
  void transition.finished.catch(() => undefined).then(() => delete root.dataset[MARK]);
  return transition;
}

/** Abre la escena nueva dentro de una estrella que crece desde `from`, con un borde de luz por delante. */
export function starCut(from: StagePoint, change: () => void): void {
  if (!canCut()) return change();
  const root = document.documentElement;
  const edge = document.createElement('div');
  edge.className = 'pgs-cut-edge';
  edge.setAttribute('aria-hidden', 'true');
  // La luz toma los colores del sitio, que viven en `.pgs` y no en `<html>`.
  const stage = document.querySelector('.pgs');
  const transition = begin('star', () => {
    flushSync(change);
    stage?.appendChild(edge);
  });
  transition.ready
    .then(() => {
      const { scene, edge: light } = starCutFrames(from.x, from.y, window.innerWidth, window.innerHeight);
      const timing = { duration: DURATION, easing: 'cubic-bezier(0.65, 0, 0.2, 1)', fill: 'both' as const };
      root.animate({ clipPath: scene }, { ...timing, pseudoElement: '::view-transition-new(root)' });
      root.animate({ clipPath: light }, { ...timing, pseudoElement: '::view-transition-new(pgs-cut-edge)' });
    })
    .catch(() => undefined);
  void transition.finished.catch(() => undefined).then(() => edge.remove());
}

/** La foto `from` se transforma en la que deja `change` (la que encuentre `to`). */
export function portraitCut(from: HTMLElement | null | undefined, change: () => void, to: () => HTMLElement | null | undefined): void {
  if (!from || !canCut()) return change();
  from.style.viewTransitionName = PORTRAIT;
  let landed: HTMLElement | null | undefined;
  const transition = begin('portrait', () => {
    from.style.viewTransitionName = '';
    flushSync(change);
    landed = to();
    if (landed) landed.style.viewTransitionName = PORTRAIT;
  });
  void transition.finished.catch(() => undefined).then(() => {
    if (landed) landed.style.viewTransitionName = '';
  });
}

/** Lleva a una sección de la misma página igual que un enlace: dirección, foco del teclado e historial. */
export function goToSection(id: string): void {
  window.location.hash = id;
  document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' });
}
