import { renderToStaticMarkup } from 'react-dom/server';
import SiteRenderer from '@/components/web-sites/SiteRenderer';
import { SITE_CSS } from '@/components/web-sites/site/site-css';
import { createBlock, type WebSiteBlock } from '@/lib/web-sites/blocks';
import { MAX_WORD_STAGGER, splitWords } from '@/lib/web-sites/split-words';
import { ANIMATION_INFO, ANIMATION_OPTIONS, DEFAULT_THEME, parseTheme } from '@/lib/web-sites/theme';

/**
 * Animación «Cinematográfica»: títulos palabra por palabra, fotos que se
 * acercan, tarjetas una a una y línea de avance. Estas pruebas cuidan que el
 * texto nunca se pierda ni cambie, que solo exista en el sitio publicado y que
 * los sitios con otra animación sigan pintándose exactamente igual.
 */

const theme = parseTheme({ ...DEFAULT_THEME, animation: 'cinematic' });

function hero(title: string): WebSiteBlock {
  const block = createBlock('hero');
  if (block.type !== 'hero') throw new Error('hero');
  return { ...block, title, subtitle: 'Subtítulo', ctaLabel: '', secondaryLabel: '' };
}

const render = (blocks: WebSiteBlock[], mode: 'public' | 'preview', animationTheme = theme) =>
  renderToStaticMarkup(<SiteRenderer name="Mi sitio" logoUrl={null} theme={animationTheme} blocks={blocks} slug="mi-sitio" mode={mode} />);

describe('splitWords', () => {
  it('une de vuelta el texto exacto, con espacios, saltos y signos', () => {
    for (const text of ['¿Te atreves a brillar?', '  Dos  espacios\ty tab ', 'Una', '', 'Línea\nnueva — guion']) {
      expect(splitWords(text).map((piece) => piece.word + piece.space).join('')).toBe(text);
    }
  });

  it('cada pieza con palabra no tiene espacios dentro', () => {
    for (const piece of splitWords('Miss Universo Temuco, Loncoche y Pucón')) expect(piece.word).not.toMatch(/\s/);
  });
});

describe('animación Cinematográfica', () => {
  it('es una opción del tema con nombre y explicación', () => {
    expect(ANIMATION_OPTIONS).toContain('cinematic');
    expect(ANIMATION_INFO.cinematic.label.trim()).not.toBe('');
    expect(parseTheme({ animation: 'cinematic' }).animation).toBe('cinematic');
  });

  it('en el sitio publicado parte el título en palabras y deja una copia entera para lectores de pantalla', () => {
    const html = render([hero('¿Te atreves a brillar?')], 'public');
    expect(html).toContain('data-anim="cinematic"');
    expect(html).toContain('<span class="sr-only">¿Te atreves a brillar?</span>');
    expect(html.match(/class="ws-w"/g)).toHaveLength(4);
    expect(html).toContain('class="ws-scroll-line"');
  });

  it('el orden de entrada tiene tope en títulos largos', () => {
    const long = Array.from({ length: MAX_WORD_STAGGER + 6 }, (_, i) => `p${i}`).join(' ');
    const orders = [...render([hero(long)], 'public').matchAll(/--i:(\d+)/g)].map((match) => Number(match[1]));
    expect(Math.max(...orders)).toBe(MAX_WORD_STAGGER);
  });

  it('la vista previa del editor no anima ni parte palabras', () => {
    const html = render([hero('¿Te atreves a brillar?')], 'preview');
    expect(html).not.toContain('class="ws-w"');
    expect(html).not.toContain('class="ws-scroll-line"');
  });

  it('con otra animación el sitio se pinta igual que antes (sin piezas ni línea)', () => {
    const html = render([hero('¿Te atreves a brillar?')], 'public', parseTheme({ ...DEFAULT_THEME, animation: 'rise' }));
    expect(html).not.toContain('class="ws-w"');
    expect(html).not.toContain('class="ws-scroll-line"');
    expect(html).toContain('¿Te atreves a brillar?</h1>');
  });

  it('el CSS solo anima opacidad y transformaciones sueltas, y se detiene con reducir movimiento', () => {
    const start = SITE_CSS.indexOf('@keyframes ws-word');
    const block = SITE_CSS.slice(start, SITE_CSS.indexOf('@media (prefers-reduced-motion:reduce)', start));
    const keyframes = [...block.matchAll(/@keyframes ws-(?:word|photo|item|line)\{([^@]*?)\}\}/g)].map((match) => match[1]!);
    expect(keyframes).toHaveLength(4);
    for (const frames of keyframes) {
      for (const property of frames.matchAll(/([a-z-]+):/g)) expect(['opacity', 'translate', 'rotate', 'scale']).toContain(property[1]);
    }
    // Todo lo que se mueve vive dentro de «sin preferencia de movimiento».
    const animated = block.slice(block.indexOf('@media screen and (prefers-reduced-motion:no-preference)'));
    expect(block.slice(0, block.indexOf('@media screen and (prefers-reduced-motion:no-preference)'))).not.toMatch(/animation:/);
    expect(animated).toContain('[data-anim=cinematic]');
  });
});
