import { renderToStaticMarkup } from 'react-dom/server';
import SiteRenderer from '@/components/web-sites/SiteRenderer';
import { SITE_CSS } from '@/components/web-sites/site/site-css';
import { resolveAlign, sectionBleeds, sectionLook, spacingClass } from '@/components/web-sites/site/tone';
import { blockLinks, createBlock, heroBlockSchema, parseBlocks, type BlockOf } from '@/lib/web-sites/blocks';
import { DEFAULT_THEME } from '@/lib/web-sites/theme';

/**
 * Portada «Vitrina» (como la de un canal de TV): diapositivas a pantalla
 * completa que pasan solas. Lo que se protege: el servidor pinta la primera a
 * la vista y las demás ocultas para el lector de pantalla; nada pasa solo sin
 * `data-motion` ni con «reducir movimiento»; los enlaces de cada diapositiva
 * pasan por las mismas reglas que cualquier botón; y una portada guardada antes
 * se lee igual.
 */

const FOLDER = 'https://ejemplo.public.blob.vercel-storage.com/web-sites/empresa/sitio';

function showcase(patch: Partial<BlockOf<'hero'>> = {}): BlockOf<'hero'> {
  return heroBlockSchema.parse({
    ...createBlock('hero'),
    id: 'portada',
    variant: 'showcase',
    eyebrow: 'Temuco',
    title: 'Pasarela, coronas y escenario',
    subtitle: 'Academia de modelaje y certámenes.',
    imageUrl: `${FOLDER}/directora.jpg`,
    ctaLabel: 'Inscríbete',
    ctaHref: '#ficha',
    images: [
      { url: `${FOLDER}/reina-1.jpg`, alt: 'Reina 2026', caption: 'Coronada Miss Universo Temuco', eyebrow: 'Reina 2026', buttonLabel: 'Ver más', href: 'https://missuniversotemuco.com/' },
      { url: `${FOLDER}/reina-2.jpg`, alt: 'Reina Loncoche', caption: 'Finalista nacional', eyebrow: '', buttonLabel: 'Peligro', href: 'javascript:alert(1)' },
    ],
    ...patch,
  });
}

const render = (block: BlockOf<'hero'>, mode: 'public' | 'preview' = 'public') =>
  renderToStaticMarkup(<SiteRenderer name="Mi sitio" logoUrl={null} theme={DEFAULT_THEME} blocks={[block]} slug="mi-sitio" mode={mode} />).replace(/<style>[\s\S]*?<\/style>/g, '');

describe('portada «Vitrina»', () => {
  it('una diapositiva por foto: la primera activa y las demás ocultas para el lector de pantalla', () => {
    const html = render(showcase());
    const slides = html.match(/<div role="group" aria-roledescription="diapositiva"[^>]*>/g) ?? [];
    expect(slides).toHaveLength(3);
    expect(slides[0]).toContain('data-active=""');
    expect(slides[0]).not.toContain('aria-hidden');
    for (const slide of slides.slice(1)) {
      expect(slide).toContain('aria-hidden="true"');
      expect(slide).not.toContain('data-active');
    }
    expect(html).toContain('aria-roledescription="carrusel"');
    // Una pestaña por diapositiva, con el titular completo en su etiqueta.
    expect(html.match(/class="ws-show-tab"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Ver 2 de 3: Coronada Miss Universo Temuco"');
  });

  it('el título de la portada es el único h1; los titulares de las demás diapositivas son h2', () => {
    const html = render(showcase());
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h2[^>]*>Coronada Miss Universo Temuco<\/h2>/);
  });

  it('el botón de cada diapositiva pasa por las reglas de enlaces: uno peligroso no se pinta', () => {
    const html = render(showcase());
    expect(html).toContain('href="https://missuniversotemuco.com/"');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('>Peligro<');
  });

  it('desde el servidor nada pasa solo: sin barra en marcha ni botón de pausa (el navegador decide con data-motion)', () => {
    const html = render(showcase());
    expect(html).not.toContain('data-run');
    expect(html).not.toContain('Pausar la portada');
  });

  it('con una sola foto no hay pestañas', () => {
    const html = render(showcase({ images: [] }));
    expect(html).not.toContain('ws-show-tab');
    expect(html).toContain('Pasarela, coronas y escenario');
  });

  it('va de borde a borde, sin espaciado propio, oscura y alineada a la izquierda', () => {
    const block = showcase();
    expect(sectionBleeds(block)).toBe(true);
    expect(spacingClass(block)).toBe('ws-sp-none');
    expect(sectionLook(block).tone).toBe('dark');
    expect(sectionLook(block).image).toBeNull();
    expect(resolveAlign(block)).toBe('left');
    expect(sectionBleeds(showcase({ variant: 'collage' }))).toBe(false);
  });

  it('la revisión de enlaces cuenta el botón de cada diapositiva solo en la «Vitrina»', () => {
    const hrefs = (block: BlockOf<'hero'>) => blockLinks(block).map((link) => link.href);
    expect(hrefs(showcase())).toEqual(['#ficha', 'https://missuniversotemuco.com/', 'javascript:alert(1)']);
    expect(hrefs(showcase({ variant: 'collage' }))).toEqual(['#ficha']);
  });

  it('una portada guardada antes (fotos del collage sin los campos nuevos) se lee igual', () => {
    const [hero] = parseBlocks([{ id: 'portada', type: 'hero', variant: 'collage', title: 'Hola', images: [{ url: `${FOLDER}/a.jpg`, alt: 'Foto', caption: '' }] }]);
    expect(hero?.type === 'hero' && hero.images).toEqual([{ url: `${FOLDER}/a.jpg`, alt: 'Foto', caption: '', eyebrow: '', buttonLabel: '', href: '' }]);
  });
});

describe('movimiento de la «Vitrina» (CSS)', () => {
  const motionBlock = (() => {
    const start = SITE_CSS.indexOf('@keyframes ws-show-bar');
    return SITE_CSS.slice(start, SITE_CSS.indexOf('\n}\n', start) + 3);
  })();

  it('el fundido, el acercamiento y la barra que avanza solo corren con data-motion, sin data-still y sin «reducir movimiento»', () => {
    expect(motionBlock).toContain('@media screen and (prefers-reduced-motion:no-preference){');
    for (const rule of motionBlock.split('\n').filter((line) => line.includes('animation:') || line.includes('transition:')))
      expect(rule.startsWith('.ws-root[data-motion]:not([data-still]) .ws-show-')).toBe(true);
  });

  it('fuera de pantalla o en pausa se detienen la barra y el acercamiento', () => {
    expect(SITE_CSS).toContain('.ws-show[data-paused] :is(.ws-show-bar,.ws-show-img),.ws-show[data-offscreen] :is(.ws-show-bar,.ws-show-img){animation-play-state:paused}');
  });

  it('en capas grandes solo se anima transform y opacity', () => {
    const keyframes = SITE_CSS.match(/@keyframes ws-show-[a-z]+\{[^\n]*\}/g) ?? [];
    expect(keyframes.length).toBe(3);
    for (const frame of keyframes) expect(frame).not.toMatch(/filter|background|width|height|top|left/);
  });
});
