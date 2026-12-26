import { renderToStaticMarkup } from 'react-dom/server';
import { EditorAssetsContext } from '@/components/web-sites/editor-shared';
import { SectionStyleFields } from '@/components/web-sites/SectionStyleFields';
import SiteRenderer from '@/components/web-sites/SiteRenderer';
import { ThemePanel } from '@/components/web-sites/ThemePanel';
import { shapePath } from '@/components/web-sites/site/SectionFrame';
import { pageTransitionCss, SITE_CSS } from '@/components/web-sites/site/site-css';
import {
  blockSchema,
  createBlock,
  galleryImageSchema,
  isExitTransition,
  parseBlocks,
  SECTION_PATTERNS,
  SECTION_SHAPES,
  SECTION_TRANSITIONS,
  type SectionTransition,
  type WebSiteBlock,
} from '@/lib/web-sites/blocks';
import { activeMotionPreset, applyMotionPreset, MOTION_PRESETS } from '@/lib/web-sites/motion-director';
import { documentFromBlocks } from '@/lib/web-sites/site';
import {
  BUTTON_EFFECTS,
  CURSOR_EFFECTS,
  DEFAULT_THEME,
  INTRO_STYLES,
  PAGE_TRANSITION_STYLES,
  parseTheme,
  TITLE_EFFECTS,
  type WebSiteTheme,
} from '@/lib/web-sites/theme';

/**
 * Transiciones entre secciones, efectos de título, botones, puntero, telón de
 * bienvenida, foto ampliada y el «Director de movimiento». Lo que se protege:
 * un sitio guardado antes no cambia, nada se mueve sin pedirlo, el texto sigue
 * completo y escapado, y el director nunca toca el contenido.
 */

const render = (blocks: WebSiteBlock[], theme: WebSiteTheme = DEFAULT_THEME, extra: { mode?: 'public' | 'preview'; previewMotion?: boolean } = {}) =>
  renderToStaticMarkup(<SiteRenderer name="Mi sitio" logoUrl={null} theme={theme} blocks={blocks} slug="mi-sitio" mode={extra.mode ?? 'public'} previewMotion={extra.previewMotion} />);
const markup = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '');
const withStyle = (block: WebSiteBlock, style: Partial<WebSiteBlock['style']>) => ({ ...block, style: { ...block.style, ...style } }) as WebSiteBlock;
const hero = (title = 'Hola mundo') => ({ ...createBlock('hero'), title }) as WebSiteBlock;
const cta = (title: string) => ({ ...createBlock('cta'), title }) as WebSiteBlock;
const photo = (n: number) => galleryImageSchema.parse({ url: `https://x.public.blob.vercel-storage.com/${n}.jpg`, alt: `Foto ${n}` });

describe('un sitio guardado antes no cambia', () => {
  it('el tema sin los campos nuevos queda sin efectos nuevos', () => {
    expect(parseTheme({ primary: '#112233' })).toMatchObject({ buttonEffect: 'none', cursorEffect: 'none', headingEffects: false, pageTransitionStyle: 'fade', intro: 'none' });
  });

  it('una sección sin transición queda sin ella y un valor raro se corrige', () => {
    const { transition: _omitted, ...old } = createBlock('hero').style;
    expect(blockSchema.parse({ ...createBlock('hero'), style: old }).style.transition).toBe('none');
    const [parsed] = parseBlocks([{ ...hero(), style: { ...hero().style, transition: 'explode', shape: '"><script>', pattern: 'lava' } }]);
    expect(parsed?.style).toMatchObject({ transition: 'none', shape: 'none', pattern: 'none' });
  });

  it('con el tema de fábrica no se pinta telón, puntero, script ni efecto de botones', () => {
    const html = markup(render([hero(), cta('Ven')]));
    for (const trace of ['ws-intro', 'ws-cursor', '<script', 'data-transition', 'ws-lb']) expect(html).not.toContain(trace);
  });

  it('una galería guardada antes no abre las fotos al tocarlas', () => {
    const { lightbox: _omitted, ...old } = createBlock('gallery') as Extract<WebSiteBlock, { type: 'gallery' }>;
    expect(blockSchema.parse(old)).toMatchObject({ lightbox: false });
  });
});

describe('transiciones entre secciones', () => {
  const middle = (transition: SectionTransition) => render([hero(), withStyle(cta('Medio'), { transition }), cta('Final')]);

  it('cada transición de la lista se pinta y tiene su CSS', () => {
    for (const transition of SECTION_TRANSITIONS) {
      const html = markup(middle(transition));
      if (transition === 'none') expect(html).not.toContain('data-transition');
      else {
        expect(html).toContain(`data-transition="${transition}"`);
        if (!isExitTransition(transition)) expect(html).toContain(`ws-gate-${transition}`);
        else expect(SITE_CSS).toContain(`[data-transition=${transition}]`);
      }
    }
  });

  it('el telón de una sección es decorativo: oculto para lectores de pantalla', () => {
    for (const transition of ['curtain', 'blinds', 'wipe'] as const) {
      const tag = markup(middle(transition)).match(new RegExp(`<[^>]*ws-gate-${transition}[^>]*>`))?.[0] ?? '';
      expect(tag).toContain('aria-hidden="true"');
    }
  });

  it('la primera sección no entra tras un telón: nada la destaparía al abrir el sitio', () => {
    expect(markup(render([withStyle(hero(), { transition: 'curtain' }), cta('Final')]))).not.toContain('ws-gate');
  });
});

describe('efectos del título', () => {
  it('cada efecto conserva el texto completo y escapado', () => {
    for (const titleEffect of TITLE_EFFECTS) {
      const html = markup(render([hero('Pan & vino <b>rico</b>')], { ...DEFAULT_THEME, titleEffect }));
      expect(html).not.toContain('<b>rico');
      const h1 = html.match(/<h1[\s\S]*?<\/h1>/)?.[0] ?? '';
      const text = h1.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
      expect(text).toContain('Pan & vino <b>rico</b>');
    }
  });

  it('letra por letra deja una copia entera para el lector de pantalla y oculta las sueltas', () => {
    const h1 = markup(render([hero('Hola')], { ...DEFAULT_THEME, titleEffect: 'letters' })).match(/<h1[\s\S]*?<\/h1>/)?.[0] ?? '';
    expect(h1).toMatch(/sr-only[^>]*>Hola</);
    expect(h1).toContain('aria-hidden="true"');
  });

  it('los títulos de las secciones llevan el efecto solo si se pide', () => {
    const block = { ...createBlock('gallery'), heading: 'Nuestros trabajos', images: [photo(1)] } as WebSiteBlock;
    const h2 = (theme: WebSiteTheme) => markup(render([hero(), block], theme)).match(/<h2[\s\S]*?<\/h2>/)?.[0] ?? '';
    const theme: WebSiteTheme = { ...DEFAULT_THEME, titleEffect: 'mask' };
    expect(h2(theme)).not.toContain('ws-mask');
    expect(h2({ ...theme, headingEffects: true })).toContain('ws-mask');
  });
});

describe('botones, puntero, páginas y telón de bienvenida', () => {
  it('el efecto de botones viaja como atributo de lista cerrada', () => {
    for (const buttonEffect of BUTTON_EFFECTS) {
      const html = markup(render([hero()], { ...DEFAULT_THEME, buttonEffect }));
      if (buttonEffect === 'none') expect(html).not.toContain('data-btn-fx=');
      else expect(html).toContain(`data-btn-fx="${buttonEffect}"`);
    }
  });

  it('cada cambio de página tiene su CSS, sin comillas ni «>», y solo si NO se pidió reducir movimiento', () => {
    const all = PAGE_TRANSITION_STYLES.map((style) => pageTransitionCss(style));
    expect(new Set(all).size).toBe(PAGE_TRANSITION_STYLES.length);
    for (const css of all) {
      expect(css).toContain('@view-transition');
      expect(css).toContain('prefers-reduced-motion');
      expect(css).not.toMatch(/["'>&]/);
    }
  });

  it('el telón de bienvenida sale solo en el sitio público, oculto para lectores y con un script constante', () => {
    for (const intro of INTRO_STYLES) {
      const theme = { ...DEFAULT_THEME, intro };
      const pub = markup(render([hero()], theme));
      const preview = markup(render([hero()], theme, { mode: 'preview', previewMotion: true }));
      expect(preview).not.toContain('ws-intro');
      expect(preview).not.toContain('<script');
      if (intro === 'none') continue;
      expect(pub).toMatch(new RegExp(`<div aria-hidden="true" class="ws-intro ws-intro-${intro}"`));
      const script = pub.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';
      expect(script).toContain('sessionStorage');
      expect(script).not.toContain('Mi sitio');
    }
  });

  it('el acompañante del mouse nunca esconde el puntero', () => {
    expect(CURSOR_EFFECTS).toContain('ring');
    expect(SITE_CSS).not.toMatch(/cursor:\s*none/);
  });
});

describe('portadas sobre fotos', () => {
  it('«Cine» y «Muro en 3D» van en oscuro con cualquier fondo: el texto siempre se lee', () => {
    for (const variant of ['cinema', 'wall'] as const)
      for (const background of ['default', 'muted', 'primary', 'accent', 'soft', 'gradient'] as const) {
        const section = markup(render([withStyle({ ...createBlock('hero'), title: 'Hola', variant } as WebSiteBlock, { background })])).match(/<section[^>]*>/)?.[0] ?? '';
        expect(section).toContain('ws-tone-dark');
      }
  });
});

describe('fondos y formas', () => {
  it('cada textura viva es decorativa y no usa azar (servidor y navegador pintan lo mismo)', () => {
    for (const pattern of SECTION_PATTERNS) {
      const blocks = [withStyle(hero(), { background: 'dark', pattern })];
      expect(render(blocks)).toBe(render(blocks));
    }
  });

  it('cada forma del borde tiene su dibujo', () => {
    const paths = SECTION_SHAPES.filter((shape) => shape !== 'none').map((shape) => shapePath(shape));
    for (const path of paths) expect(path).toMatch(/^M/);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe('foto ampliada', () => {
  const gallery = (lightbox: boolean) => ({ ...createBlock('gallery'), heading: 'Fotos', lightbox, images: [photo(1), photo(2)] }) as WebSiteBlock;

  it('se ofrece solo cuando está encendida, con un botón que se puede usar con el teclado', () => {
    expect(markup(render([hero(), gallery(false)]))).not.toContain('data-lb');
    const html = markup(render([hero(), gallery(true)]));
    expect(html).toMatch(/<button[^>]*data-lb/);
    expect(html).toContain('<dialog');
  });
});

describe('CSS de los efectos', () => {
  it('no carga capas grandes con desenfoque, mezcla ni recortes animados', () => {
    expect(SITE_CSS).not.toMatch(/filter:\s*blur/);
    expect(SITE_CSS).not.toContain('mix-blend-mode');
    const frames = [...SITE_CSS.matchAll(/@keyframes (ws-[\w-]+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)];
    expect(frames.length).toBeGreaterThan(30);
    for (const [, , body] of frames) expect(body).not.toMatch(/background-position|(^|[;{])(top|left|width|height|margin)[\w-]*:/);
  });

  it('las llaves cuadran (un cierre de más apagaría todo lo que sigue)', () => {
    expect(SITE_CSS.split('{').length).toBe(SITE_CSS.split('}').length);
  });

  it('ninguna transición corre sin data-motion', () => {
    for (const line of SITE_CSS.split('\n').filter((row) => /\[data-transition=|\.ws-gate[\w-]*[^{]*\{[^}]*animation/.test(row) && /animation(-name)?:/.test(row) && !/animation(-name)?:none/.test(row)))
      expect(line).toContain('data-motion');
  });
});

describe('Director de movimiento', () => {
  const blocks = [
    withStyle(hero(), { background: 'image', backgroundImage: 'https://x.public.blob.vercel-storage.com/f.jpg' }),
    withStyle(cta('Uno'), { background: 'dark' }),
    createBlock('features'),
    { ...createBlock('faq'), heading: 'Preguntas' } as WebSiteBlock,
    withStyle(createBlock('gallery'), { background: 'primary', pattern: 'dots' }),
    createBlock('contact'),
  ];
  const document = documentFromBlocks(blocks);
  const preset = (id: string) => MOTION_PRESETS.find((entry) => entry.id === id)!;
  const MOTION_FIELDS = ['transition', 'reveal', 'bgMotion', 'pattern'];

  it.each(MOTION_PRESETS.map((entry) => entry.id))('«%s» solo toca campos de movimiento y deja un sitio válido', (id) => {
    const next = applyMotionPreset(document, DEFAULT_THEME, preset(id));
    const after = next.document.pages[0]!.blocks;
    after.forEach((block, index) => {
      const strip = (value: WebSiteBlock) => ({ ...value, style: Object.fromEntries(Object.entries(value.style).filter(([key]) => !MOTION_FIELDS.includes(key))) });
      expect(strip(block)).toEqual(strip(blocks[index]!));
      expect(blockSchema.safeParse(block).success).toBe(true);
    });
    expect(parseTheme(next.theme)).toEqual(next.theme);
    for (const key of ['primary', 'accent', 'background', 'text', 'font', 'headingFont'] as const) expect(next.theme[key]).toBe(DEFAULT_THEME[key]);
    expect(activeMotionPreset(next.theme)?.id).toBe(id);
    expect(applyMotionPreset(document, DEFAULT_THEME, preset(id))).toEqual(next);
  });

  it('las secciones para leer o llenar quedan sin transición, y sus vecinas no les caen encima', () => {
    const after = applyMotionPreset(document, DEFAULT_THEME, preset('extravagant')).document.pages[0]!.blocks;
    expect(after.some((block) => block.style.transition !== 'none')).toBe(true);
    for (const block of after.filter((entry) => entry.type === 'faq' || entry.type === 'contact')) expect(block.style).toMatchObject({ transition: 'none', reveal: 'auto' });
    const beforeFaq = after[2]!.style.transition;
    expect(beforeFaq === 'none' || !isExitTransition(beforeFaq)).toBe(true);
  });

  it('respeta la textura que eligió la persona y «Quieto» retira solo lo que puso el director', () => {
    const wild = applyMotionPreset(document, DEFAULT_THEME, preset('extravagant'));
    expect(wild.document.pages[0]!.blocks[4]!.style.pattern).toBe('dots');
    expect(wild.document.pages[0]!.blocks[1]!.style.pattern).not.toBe('none');
    const calm = applyMotionPreset(wild.document, wild.theme, preset('still')).document.pages[0]!.blocks;
    expect(calm.map((block) => block.style.pattern)).toEqual(blocks.map((block) => block.style.pattern));
    expect(calm.every((block) => block.style.transition === 'none' && block.style.reveal === 'auto')).toBe(true);
  });
});

describe('editor', () => {
  it('la pestaña Diseño ofrece la intensidad y los efectos nuevos', () => {
    const html = renderToStaticMarkup(<ThemePanel theme={{ ...DEFAULT_THEME, pageTransitions: true }} onChange={() => undefined} disabled={false} onApplyMotion={() => undefined} />);
    for (const text of ['Intensidad del movimiento', 'Extravagante', 'Letra por letra', 'También en los títulos de las secciones', 'Magnético', 'Puntero del mouse', 'Cómo cambia de página', 'Iris', 'Bienvenida', 'Telón que sube'])
      expect(html).toContain(text);
  });

  it('cada sección ofrece las transiciones, texturas y formas nuevas', () => {
    const html = renderToStaticMarkup(
      <EditorAssetsContext.Provider value={{ siteId: 's1', assets: [], videos: [], readOnly: false, addAsset: () => undefined }}>
        <SectionStyleFields style={createBlock('cta').style} onChange={() => undefined} disabled={false} type="cta" />
      </EditorAssetsContext.Provider>,
    );
    for (const text of ['Transición con las otras secciones', 'Persianas', 'Plegarse', 'Cielo estrellado', 'Horizonte retro', 'Papel rasgado', 'Desplegar']) expect(html).toContain(text);
  });
});
