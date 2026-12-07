import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditorAssetsContext } from '@/components/web-sites/editor-shared';
import { SectionStyleFields } from '@/components/web-sites/SectionStyleFields';
import { ThemePanel } from '@/components/web-sites/ThemePanel';
import SiteRenderer from '@/components/web-sites/SiteRenderer';
import { PAGE_TRANSITION_CSS, SITE_CSS } from '@/components/web-sites/site/site-css';
import { HOVER_CARD_SELECTOR } from '@/components/web-sites/site/MotionRuntime';
import { blockVideoUrls, createBlock, parseBlocks, SECTION_REVEALS, type WebSiteBlock } from '@/lib/web-sites/blocks';
import { countEase, formatCountable, parseCountable } from '@/lib/web-sites/count-up';
import { evaluateReadiness } from '@/lib/web-sites/readiness';
import { activeKit, ANIMATION_OPTIONS, DEFAULT_THEME, kitTheme, NEW_SITE_THEME, parseTheme, THEME_KITS, themeProblems, type WebSiteTheme } from '@/lib/web-sites/theme';
import { backgroundVideoSource } from '@/lib/web-sites/urls';
import { sniffVideoType } from '@/lib/security/file-signature';

/**
 * Movimiento del sitio (animaciones al bajar, cascada, efectos del título,
 * cifras que cuentan, efectos al pasar el mouse) y videos de fondo. Lo que se
 * protege: un sitio antiguo se ve igual, nada se mueve sin pedirlo, el
 * movimiento respeta «reducir movimiento» y un video solo entra por las vías
 * seguras (archivo propio o YouTube/Vimeo armado con su ID).
 */

const render = (blocks: WebSiteBlock[], theme: WebSiteTheme = DEFAULT_THEME, extra: { mode?: 'public' | 'preview'; previewMotion?: boolean } = {}) =>
  renderToStaticMarkup(<SiteRenderer name="Mi sitio" logoUrl={null} theme={theme} blocks={blocks} slug="mi-sitio" mode={extra.mode ?? 'public'} previewMotion={extra.previewMotion} />);

/** El HTML sin las hojas de estilo: las clases y atributos también aparecen dentro del CSS. */
const markup = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '');

const withStyle = (block: WebSiteBlock, style: Partial<WebSiteBlock['style']>) => ({ ...block, style: { ...block.style, ...style } }) as WebSiteBlock;

describe('cifras que cuentan (parseCountable / formatCountable)', () => {
  it.each([
    ['+1.200', 1200],
    ['98%', 98],
    ['4,9', 4.9],
    ['1.234,56', 1234.56],
    ['12,500', 12500],
    ['15 años', 15],
    ['US$ 2.5M', 2.5],
  ])('«%s» cuenta hasta %s y el último cuadro es el texto original', (text, target) => {
    const countable = parseCountable(text);
    expect(countable).not.toBeNull();
    expect(countable!.target).toBe(target);
    expect(formatCountable(countable!, countable!.target)).toBe(text);
  });

  it.each(['24/7', '1-2 días', 'Desde 1998', 'Siempre', '0', ''])('«%s» no se anima: se pinta tal cual', (text) => {
    expect(parseCountable(text)).toBeNull();
  });

  it('los cuadros intermedios usan el mismo formato que escribió la persona', () => {
    const countable = parseCountable('+1.200 clientes')!;
    expect(formatCountable(countable, 600)).toBe('+600 clientes');
    expect(formatCountable(countable, 1100)).toBe('+1.100 clientes');
    expect(formatCountable(parseCountable('4,9')!, 2.25)).toBe('2,3');
  });

  it('la curva va de 0 a 1 sin pasarse', () => {
    expect(countEase(-1)).toBe(0);
    expect(countEase(0)).toBe(0);
    expect(countEase(1)).toBe(1);
    expect(countEase(2)).toBe(1);
    expect(countEase(0.5)).toBeGreaterThan(0.5);
  });
});

describe('videos de fondo', () => {
  it('YouTube y Vimeo se arman con el ID, mudos y en bucle', () => {
    const yt = backgroundVideoSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x" onload="1');
    expect(yt?.kind).toBe('youtube');
    expect(yt && 'embedUrl' in yt ? yt.embedUrl : '').toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    expect(yt && 'embedUrl' in yt ? yt.embedUrl : '').toContain('mute=1');
    expect(yt && 'embedUrl' in yt ? yt.embedUrl : '').not.toContain('onload');
    const vimeo = backgroundVideoSource('https://vimeo.com/76979871');
    expect(vimeo?.kind).toBe('vimeo');
    expect(vimeo && 'embedUrl' in vimeo ? vimeo.embedUrl : '').toContain('background=1');
  });

  it('un archivo solo sirve si es MP4/WebM por https', () => {
    expect(backgroundVideoSource('https://x.public.blob.vercel-storage.com/a.mp4')).toMatchObject({ kind: 'file', type: 'video/mp4' });
    expect(backgroundVideoSource('https://x.public.blob.vercel-storage.com/a.WEBM')).toMatchObject({ kind: 'file', type: 'video/webm' });
    expect(backgroundVideoSource('http://x.cl/a.mp4')).toBeNull();
    expect(backgroundVideoSource('javascript:alert(1)//.mp4')).toBeNull();
    expect(backgroundVideoSource('https://x.cl/a.mov')).toBeNull();
    expect(backgroundVideoSource('')).toBeNull();
  });

  it('la firma binaria distingue MP4 y WebM de cualquier otra cosa', () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]);
    expect(sniffVideoType(mp4)).toBe('video/mp4');
    // Un HEIC/QuickTime también es "ftyp", pero su marca no está en la lista.
    const heic = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
    expect(sniffVideoType(heic)).toBeNull();
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);
    expect(sniffVideoType(webm)).toBe('video/webm');
    const mkv = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x88, 0x6d, 0x61, 0x74, 0x72]);
    expect(sniffVideoType(mkv)).toBeNull();
    expect(sniffVideoType(new TextEncoder().encode('<html><script>'))).toBeNull();
  });

  it('el servidor revisa el archivo de video de la sección, y rechaza un valor raro', () => {
    const hero = createBlock('hero');
    expect(blockVideoUrls(withStyle(hero, { background: 'video', backgroundVideo: 'https://x.cl/a.mp4' }))).toEqual(['https://x.cl/a.mp4']);
    expect(blockVideoUrls(withStyle(hero, { background: 'video', backgroundVideo: 'https://youtu.be/dQw4w9WgXcQ' }))).toEqual([]);
    expect(blockVideoUrls(withStyle(hero, { background: 'default', backgroundVideo: 'https://evil.cl/x' }))).toEqual(['https://evil.cl/x']);
    // Un archivo guardado con otro fondo elegido también se revisa (no queda dormido).
    expect(blockVideoUrls(withStyle(hero, { background: 'image', backgroundVideo: 'https://evil.cl/a.mp4' }))).toEqual(['https://evil.cl/a.mp4']);
    expect(blockVideoUrls(hero)).toEqual([]);
  });

  it('«qué le falta» avisa de un fondo de video vacío', () => {
    const base = { kind: 'LANDING' as const, mode: 'GUIDED' as const, seoTitle: 'Título de prueba largo', seoDescription: 'x'.repeat(80), logoUrl: 'https://cdn.cl/logo.png', theme: {} };
    const hero = withStyle({ ...createBlock('hero'), title: 'Paneles solares' } as WebSiteBlock, { background: 'video', backgroundVideo: '' });
    const contact = { ...createBlock('contact'), heading: 'Contacto', email: 'hola@solar.cl', showForm: false } as WebSiteBlock;
    const report = evaluateReadiness({ ...base, blocks: [hero, contact] });
    expect(JSON.stringify(report.items)).toContain('video de fondo');
  });

  it('en el HTML del servidor el video no se pinta (solo la foto de espera): se monta tras cargar, si no se pidió reducir movimiento', () => {
    const hero = withStyle({ ...createBlock('hero'), title: 'Hola' } as WebSiteBlock, {
      background: 'video',
      backgroundVideo: 'https://x.public.blob.vercel-storage.com/a.mp4',
      backgroundImage: 'https://x.public.blob.vercel-storage.com/poster.jpg',
    });
    const html = render([hero]);
    expect(html).not.toContain('<video');
    expect(html).not.toContain('<iframe');
    expect(html).toContain('poster.jpg');
  });
});

describe('tema: movimiento', () => {
  it('un sitio guardado antes se ve igual: sin cascada, sin efectos de título ni transiciones', () => {
    const old = parseTheme({ primary: '#112233', animation: 'fade' });
    expect(old).toMatchObject({ cascade: false, titleEffect: 'none', hoverEffect: 'lift', counters: false, scrollProgress: false, pageTransitions: false });
  });

  it('un valor que no está en la lista se corrige solo, campo por campo', () => {
    const theme = parseTheme({ titleEffect: 'rainbow', hoverEffect: '<x>', cascade: 'si', animation: 'explode', primary: '#112233' });
    expect(theme.titleEffect).toBe('none');
    expect(theme.hoverEffect).toBe('lift');
    expect(theme.cascade).toBe(false);
    expect(theme.animation).toBe(DEFAULT_THEME.animation);
    expect(theme.primary).toBe('#112233');
  });

  it('un sitio nuevo parte con movimiento sutil', () => {
    expect(NEW_SITE_THEME).toMatchObject({ animation: 'rise', cascade: true, titleEffect: 'words', counters: true, pageTransitions: true });
  });

  it.each(THEME_KITS.map((kit) => [kit.id, kit] as const))('el estilo %s trae movimiento válido, pasa themeProblems y se reconoce', (_id, kit) => {
    const theme = parseTheme({ ...DEFAULT_THEME, ...kitTheme(kit) });
    expect(themeProblems(theme)).toEqual([]);
    expect(ANIMATION_OPTIONS).toContain(theme.animation);
    expect(activeKit(theme)?.id).toBe(kit.id);
    // Cambiar solo el movimiento no "despega" el estilo elegido.
    expect(activeKit({ ...theme, cascade: !theme.cascade, titleEffect: 'none' })?.id).toBe(kit.id);
  });
});

describe('renderizado con movimiento', () => {
  const hero = { ...createBlock('hero'), title: 'Paneles solares para tu casa' } as WebSiteBlock;

  it('el sitio público lleva el movimiento; la vista previa queda quieta salvo que se pida', () => {
    const theme = { ...DEFAULT_THEME, animation: 'rise' as const, cascade: true };
    const pub = markup(render([hero], theme));
    expect(pub).toContain('data-anim="rise"');
    expect(pub).toContain('data-motion=""');
    expect(pub).toContain('data-cascade=""');
    const still = markup(render([hero], theme, { mode: 'preview' }));
    expect(still).toContain('data-anim="none"');
    expect(still).not.toContain('data-motion');
    const moving = render([hero], theme, { mode: 'preview', previewMotion: true });
    expect(moving).toContain('data-anim="rise"');
    expect(moving).toContain('data-motion=""');
  });

  it('el título por palabras conserva el texto completo y escapado', () => {
    const html = render([{ ...hero, title: 'Hola <b>mundo</b> feliz' } as WebSiteBlock], { ...DEFAULT_THEME, titleEffect: 'words' });
    expect(html).toContain('class="ws-word"');
    expect(html).toContain('&lt;b&gt;mundo&lt;/b&gt;');
    expect(html.replace(/<[^>]+>/g, '')).toContain('Hola &lt;b&gt;mundo&lt;/b&gt; feliz');
  });

  it('el subrayado marca solo la última palabra', () => {
    const html = render([hero], { ...DEFAULT_THEME, titleEffect: 'marker' });
    expect(html.match(/class="ws-marker"/g)).toHaveLength(1);
    expect(html).toContain('<span class="ws-marker">casa</span>');
  });

  it('las cifras que cuentan dejan el número final para lectores de pantalla', () => {
    const stats = { ...createBlock('stats'), items: [{ value: '+1.200', label: 'Clientes' }] } as WebSiteBlock;
    const html = render([stats], { ...DEFAULT_THEME, counters: true });
    expect(html).toContain('+1.200');
    expect(html).toContain('sr-only');
    const plain = markup(render([stats], { ...DEFAULT_THEME, counters: false }));
    expect(plain).not.toContain('ws-count');
  });

  it('la animación por sección se respeta y no se inventa una que no existe', () => {
    for (const reveal of SECTION_REVEALS) {
      const html = markup(render([withStyle(hero, { reveal })]));
      if (reveal === 'auto') expect(html).not.toContain('data-reveal');
      else expect(html).toContain(`data-reveal="${reveal}"`);
    }
    const [parsed] = parseBlocks([{ ...hero, style: { ...hero.style, reveal: 'explode', bgMotion: 'spin' } }]);
    expect(parsed?.style.reveal).toBe('auto');
    expect(parsed?.style.bgMotion).toBe('none');
  });

  it('barra de avance y transición entre páginas solo en el sitio público', () => {
    const theme = { ...DEFAULT_THEME, scrollProgress: true, pageTransitions: true };
    const pub = render([hero], theme);
    expect(markup(pub)).toContain('ws-scroll-progress');
    expect(pub).toContain('@view-transition');
    const preview = render([hero], theme, { mode: 'preview', previewMotion: true });
    expect(markup(preview)).not.toContain('ws-scroll-progress');
    expect(preview).not.toContain('@view-transition');
  });

  it('aurora y burbujas pintan sus capas decorativas ocultas para lectores de pantalla', () => {
    const html = render([withStyle(hero, { background: 'primary', pattern: 'aurora' }), withStyle({ ...createBlock('cta'), title: 'Ven' } as WebSiteBlock, { pattern: 'orbs' })]);
    expect(html).toMatch(/class="ws-aurora"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*class="ws-aurora"/);
    expect(html).toContain('ws-orb');
  });
});

describe('CSS del movimiento', () => {
  it('no lleva comillas, «>» ni «&» (se pinta igual en servidor y navegador)', () => {
    // El único «>» es el de la cinta, anterior a esta hoja de movimiento.
    for (const css of [SITE_CSS.replace('.ws-marquee-group>*', ''), PAGE_TRANSITION_CSS]) {
      expect(css).not.toMatch(/["'>&]/);
    }
  });

  it('con «reducir movimiento» se detiene lo que se repite y lo que entra solo corre si NO se pidió', () => {
    const reduced = [...SITE_CSS.matchAll(/@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?)\n\}/g)].map((m) => m[1]!).join('\n');
    for (const name of ['ws-aurora-blob', 'ws-orb', 'ws-kenburns']) expect(reduced).toContain(name);
    const allowed = [...SITE_CSS.matchAll(/@media screen and \(prefers-reduced-motion:no-preference\)\{([\s\S]*?)\n\}\n\}?/g)].map((m) => m[1]!).join('\n');
    for (const anim of ['animation:ws-word', 'animation:ws-marker', 'animation:ws-item', 'animation:ws-parallax', 'animation:ws-flip', 'animation:ws-pop']) {
      expect(allowed).toContain(anim);
      expect(SITE_CSS.split(anim)).toHaveLength(2);
    }
  });

  it('las capas grandes solo animan transform u opacidad (sin blur ni mezcla)', () => {
    const keyframes = [...SITE_CSS.matchAll(/@keyframes (ws-(?:aurora|orb|kenburns|parallax)[\w-]*)\{([\s\S]*?\})\}/g)];
    expect(keyframes.length).toBeGreaterThan(0);
    for (const [, , body] of keyframes) {
      const props = [...body!.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
      for (const prop of props) expect(['transform', 'opacity', 'translate', 'scale']).toContain(prop);
    }
    expect(SITE_CSS).not.toMatch(/filter:\s*blur/);
    expect(SITE_CSS).not.toContain('mix-blend-mode');
  });

  it('el efecto al pasar el mouse usa el mismo selector en el CSS y en el navegador', () => {
    expect(HOVER_CARD_SELECTOR).toBe('.ws-card-hover,.grid .ws-card');
    expect(SITE_CSS).toContain(':is(.ws-card-hover,.grid .ws-card):not(:has(form))');
  });
});

describe('editor: controles de movimiento', () => {
  // Los paneles se pintan en el servidor como cualquier componente: aquí solo se comprueba que muestran los controles nuevos.
  const inEditor = (node: ReactNode, upload: boolean) =>
    renderToStaticMarkup(
      <EditorAssetsContext.Provider
        value={{ siteId: 's1', assets: [], videos: [], readOnly: false, addAsset: () => undefined, uploadVideo: upload ? async () => ({ ok: false, error: 'x' }) : undefined }}
      >
        {node}
      </EditorAssetsContext.Provider>,
    );

  it('la pestaña Diseño ofrece título, efectos al pasar el mouse y más efectos', () => {
    const html = renderToStaticMarkup(<ThemePanel theme={NEW_SITE_THEME} onChange={() => undefined} disabled={false} />);
    for (const text of ['Elementos en cascada', 'Título de la portada', 'Palabra por palabra', 'Efectos al pasar el mouse', 'Inclinación 3D', 'Cifras que cuentan', 'Barra de avance al bajar', 'Transición entre páginas', 'Inclinar', 'Rebote']) expect(html).toContain(text);
  });

  it('el estilo de la sección ofrece video, movimiento del fondo y animación propia', () => {
    const hero = createBlock('hero');
    const html = inEditor(<SectionStyleFields style={{ ...hero.style, background: 'video' }} onChange={() => undefined} disabled={false} type="hero" />, true);
    for (const text of ['Fondo, movimiento y espacio', 'Video', 'Subir video MP4 o WebM', 'Imagen mientras carga', 'Oscurecer el fondo', 'Movimiento del fondo', 'Parallax', 'Cómo aparece al bajar']) expect(html).toContain(text);
    // Con un video de fondo no se ofrecen texturas (irían debajo del video).
    expect(html).not.toContain('Textura del fondo');
    const plain = inEditor(<SectionStyleFields style={hero.style} onChange={() => undefined} disabled={false} type="hero" />, true);
    for (const text of ['Aurora en movimiento', 'Burbujas de luz', 'Grano de película']) expect(plain).toContain(text);
    expect(plain).not.toContain('Movimiento del fondo');
  });

  it('en los estudios de certámenes y academia (sin subida de videos) solo se ofrece el enlace de YouTube o Vimeo', () => {
    const hero = createBlock('hero');
    const html = inEditor(<SectionStyleFields style={{ ...hero.style, background: 'video' }} onChange={() => undefined} disabled={false} type="hero" />, false);
    expect(html).not.toContain('Subir video');
    expect(html).toContain('Enlace de YouTube o Vimeo');
  });
});
