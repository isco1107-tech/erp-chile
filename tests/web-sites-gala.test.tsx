import { renderToStaticMarkup } from 'react-dom/server';
import SiteRenderer from '@/components/web-sites/SiteRenderer';
import { crownMesh } from '@/components/web-sites/site/gala/crown-mesh';
import { GALA_CSS } from '@/components/web-sites/site/gala/gala-css';
import { SITE_BASE_CSS, SITE_CSS } from '@/components/web-sites/site/site-css';
import { isGala, isScene, resolveAlign, sectionBleeds, sectionLook, spacingClass, stageColors, toneVariables } from '@/components/web-sites/site/tone';
import { BLOCK_TYPES, createBlock, parseBlocks, type BlockType, type WebSiteBlock } from '@/lib/web-sites/blocks';
import { sampleBlock } from '@/lib/web-sites/section-samples';
import { layoutsOf } from '@/lib/web-sites/variants';
import { activeKit, contrastRatio, DEFAULT_THEME, kitTheme, NIGHT_COLOR, parseTheme, THEME_KITS, themeProblems, type WebSiteTheme } from '@/lib/web-sites/theme';

/**
 * Familia «Gala»: portadas y secciones de escenario. Lo que se protege: el
 * servidor entrega siempre una versión completa que se lee sin JavaScript ni
 * movimiento; lo que se queda fijo o se mueve solo ocurre con `data-motion`,
 * con alto suficiente y sin «reducir movimiento»; y un sitio guardado antes se
 * ve igual que siempre.
 */

const FOLDER = 'https://ejemplo.public.blob.vercel-storage.com/web-sites/empresa/sitio';
const photo = (name: string) => `${FOLDER}/${name}.jpg`;
const GALA = parseTheme({ ...DEFAULT_THEME, ...kitTheme(THEME_KITS.find((kit) => kit.id === 'gala')!) });

/** Una sección con sus valores de fábrica y lo que se le cambie, tal como la lee el servidor. */
function section(type: BlockType, patch: Record<string, unknown>): WebSiteBlock {
  const [block] = parseBlocks([{ ...createBlock(type), id: 'seccion', ...patch }]);
  if (!block) throw new Error(`No se leyó la sección ${type}`);
  return block;
}

const render = (block: WebSiteBlock, theme: WebSiteTheme = GALA) =>
  renderToStaticMarkup(<SiteRenderer name="Mi sitio" logoUrl={null} theme={theme} blocks={[block]} slug="mi-sitio" mode="public" />).replace(/<style>[\s\S]*?<\/style>/g, '');
/** El texto tal como lo oye un lector de pantalla: sin nada de lo que va `aria-hidden`. */
function spoken(html: string): string {
  const open: boolean[] = [];
  let text = '';
  for (const [, tag, chunk] of html.matchAll(/(<[^>]+>)|([^<]+)/g)) {
    if (chunk !== undefined) text += open.includes(true) ? '' : chunk;
    else if (tag!.startsWith('</')) open.pop();
    else if (!/^<(img|br|input|hr|meta|link|source)\b/.test(tag!) && !tag!.endsWith('/>')) open.push(tag!.includes('aria-hidden="true"'));
  }
  return text;
}

describe('tema: franjas oscuras del color de la marca', () => {
  it('un sitio guardado antes conserva el azul noche de siempre', () => {
    const { darkTone: _omitted, ...saved } = DEFAULT_THEME;
    const theme = parseTheme(saved);
    expect(theme.darkTone).toBe('night');
    expect(toneVariables(theme)['--ws-dark']).toBe(NIGHT_COLOR);
    expect(parseTheme({ ...saved, darkTone: 'inventado' }).darkTone).toBe('night');
  });

  it('con «el de tu marca» el fondo, los adornos y los botones se leen en todas las combinaciones de fábrica', () => {
    for (const kit of THEME_KITS) {
      const theme = parseTheme({ ...DEFAULT_THEME, ...kitTheme(kit), darkTone: 'brand' });
      const tone = toneVariables(theme);
      const dark = tone['--ws-dark']!;
      expect({ kit: kit.id, dark: contrastRatio(dark, '#ffffff') >= 9 }).toEqual({ kit: kit.id, dark: true });
      expect({ kit: kit.id, text: contrastRatio(tone['--ws-on-dark']!, dark) >= 7 }).toEqual({ kit: kit.id, text: true });
      expect({ kit: kit.id, mark: contrastRatio(tone['--ws-mark-dark']!, dark) >= 4.5 }).toEqual({ kit: kit.id, mark: true });
      expect({ kit: kit.id, button: contrastRatio(tone['--ws-btn-dark-fg']!, tone['--ws-btn-dark']!) >= 4.5 }).toEqual({ kit: kit.id, button: true });
    }
  });

  it('el estilo «Gala» pasa la revisión de colores y se reconoce como tal', () => {
    expect(themeProblems(GALA)).toEqual([]);
    expect(activeKit(GALA)?.id).toBe('gala');
    expect(GALA.headingFont).toBe('bodoni');
  });
});

describe('portadas', () => {
  const hero = (patch: Record<string, unknown>) => section('hero', { eyebrow: 'Temuco', title: 'Donde nacen las reinas', subtitle: 'Academia y certámenes', ctaLabel: 'Inscríbete', ctaHref: '#ficha', ...patch });

  it('«Gala»: el servidor trae el escenario dibujado y el texto; ni el 3D ni la pausa existen hasta que el navegador los pide', () => {
    const html = render(hero({ variant: 'gala' }));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(spoken(html)).toContain('Donde nacen las reinas');
    expect(html).toContain('ws-gala-drape');
    expect(html).toContain('class="ws-tiara"');
    expect(html).not.toContain('data-scene');
    expect(html).not.toContain('Pausar la portada');
    expect(html).toMatch(/<canvas aria-hidden="true"/);
  });

  it('«Gala» siempre va sobre su escenario oscuro, aunque la sección tenga otro fondo elegido', () => {
    for (const background of ['default', 'accent', 'gradient', 'image'] as const)
      expect(sectionLook(hero({ variant: 'gala', style: { background, backgroundImage: photo('fondo') } }))).toMatchObject({ tone: 'dark', image: null, fx: null });
    const colors = stageColors(GALA);
    expect(contrastRatio(colors.accent, colors.background)).toBeGreaterThanOrEqual(4.5);
  });

  it('«Arcos»: la foto principal queda al centro, flanqueada por las otras dos; un enlace peligroso no se pinta', () => {
    const html = render(
      hero({
        variant: 'arches',
        imageUrl: photo('directora'),
        images: [
          { url: photo('reina-1'), alt: 'Reina uno', caption: 'Krishna', href: 'https://missuniversotemuco.com/' },
          { url: photo('reina-2'), alt: 'Reina dos', caption: 'Victoria', href: 'javascript:alert(1)' },
        ],
      }),
    );
    expect(['reina-1', 'directora', 'reina-2'].map((name) => html.indexOf(photo(name)))).toEqual([...['reina-1', 'directora', 'reina-2'].map((name) => html.indexOf(photo(name)))].sort((a, b) => a - b));
    expect(html).toContain('data-n="n3"');
    expect(html).toContain('href="https://missuniversotemuco.com/"');
    expect(html).not.toContain('javascript:');
  });

  it('«Afiche»: con foto se funde con el fondo; sin foto queda solo el texto, sin un hueco', () => {
    expect(render(hero({ variant: 'poster', imageUrl: photo('pasarela') }))).toContain('ws-poster-media');
    const empty = render(hero({ variant: 'poster', imageUrl: '' }));
    expect(empty).not.toContain('ws-poster-media');
    expect(empty).not.toContain('data-photo');
    expect(spoken(empty)).toContain('Donde nacen las reinas');
  });

  it('la portada de fábrica sigue siendo la de siempre', () => {
    expect(isScene(createBlock('hero'))).toBe(false);
    expect(sectionBleeds(section('hero', { variant: 'center' }))).toBe(false);
  });
});

describe('secciones', () => {
  it('«Actos»: los numera en romanos, cada uno con su propio enlace descrito y su panel fijo', () => {
    const html = render(
      section('features', {
        variant: 'acts',
        items: [
          { title: 'Academia', text: 'Clases de pasarela.', imageUrl: photo('pasarela'), href: 'https://ejemplo.cl/academia' },
          { title: 'Certámenes', text: 'Finales regionales.', imageUrl: '', href: '' },
          { title: '', text: '', imageUrl: '', href: '' },
        ],
      }),
    );
    expect(html.match(/class="ws-act"/g)).toHaveLength(2);
    expect(html).toContain('Acto I<');
    expect(html).toContain('Acto II<');
    expect(spoken(html)).toContain('Ver más sobre Academia');
    expect(html.match(/data-pin=""/g)).toHaveLength(2);
    // Sin JavaScript nada queda fijo: `data-ready` lo pone el navegador.
    expect(html).not.toContain('data-ready');
  });

  it('«Pasarela»: todas las personas están en el HTML (se turnan solo en pantalla) y sin foto van sus iniciales', () => {
    const html = render(
      section('team', {
        variant: 'runway',
        items: [
          { name: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026', photoUrl: photo('krishna'), bio: 'Finalista.' },
          { name: 'Victoria Jiménez', role: 'Miss Universo Loncoche 2026', photoUrl: '', bio: '' },
        ],
      }),
    );
    expect(html).toContain('data-takes-turns=""');
    expect(spoken(html)).toMatch(/Krishna Sandoval.*Miss Universo Temuco 2026.*Victoria Jiménez.*Miss Universo Loncoche 2026/);
    expect(html).toMatch(/aria-hidden="true"[^>]*>VJ</);
  });

  it('en «Actos» y «Pasarela» el título queda fuera de lo que se fija: en una pantalla baja se cortaría', () => {
    const people = [{ name: 'Krishna Sandoval', role: '', photoUrl: '', bio: '' }, { name: 'Victoria Jiménez', role: '', photoUrl: '', bio: '' }];
    for (const block of [
      section('team', { variant: 'runway', heading: 'Reinas 2026', intro: 'Coronadas en Temuco.', items: people }),
      section('features', { variant: 'acts', heading: 'Reinas 2026', intro: 'Coronadas en Temuco.', items: [{ title: 'Academia', text: '', imageUrl: '', href: '' }] }),
    ]) {
      const html = render(block);
      const pinned = html.indexOf('data-pin=""');
      expect(pinned).toBeGreaterThan(0);
      for (const text of ['Reinas 2026', 'Coronadas en Temuco.']) {
        expect(html.indexOf(text)).toBeGreaterThan(0);
        expect({ type: block.type, text, before: html.lastIndexOf(text) < pinned }).toEqual({ type: block.type, text, before: true });
      }
    }
  });

  it('«De cine»: repartida en palabras, la frase se lee completa y con sus comillas', () => {
    const quote = 'Sigo con clases de pasarela, por ejemplo.';
    const html = render(section('quote', { variant: 'cinema', quote, author: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026' }));
    expect(spoken(html)).toContain(`“${quote}”`);
    expect(html.match(/ws-cine-word/g)).toHaveLength(7);
  });

  it('«Manifiesto»: el párrafo se lee completo, con su negrita y sus enlaces; uno peligroso queda como texto', () => {
    const block = section('text', {
      variant: 'manifesto',
      heading: 'Quiénes somos',
      body: 'Enseñamos **pasarela en Temuco**.\n- Mira [la academia](https://ejemplo.cl/academia) o [esto](javascript:alert)',
    });
    const html = render(block);
    expect(spoken(html)).toContain('Enseñamos pasarela en Temuco.');
    expect(spoken(html)).toContain('Mira la academia (se abre en otra pestaña) o esto');
    expect(html).toMatch(/<strong><span class="ws-ink-word"[^>]*>pasarela<\/span> <span/);
    expect(html).toContain('href="https://ejemplo.cl/academia"');
    expect(html).not.toContain('javascript:');
    // Cada palabra tiene su turno: tantos turnos como palabras, sin repetir.
    const turns = [...html.matchAll(/ws-ink-word" style="--i:(\d+)"/g)].map((match) => Number(match[1]));
    expect(turns).toEqual(turns.map((_, position) => position));
    expect(html).toContain(`--n:${turns.length}`);
    // La dirección de un enlace no cuenta para el tamaño de la letra: solo lo que se lee.
    expect(html).toContain('--ws-word:17.8');
  });

  it('«Titulares»: cada nota es un solo enlace con su medio y su título', () => {
    const html = render(section('features', { variant: 'headlines', items: [{ title: 'La nueva Miss Universo Temuco', text: 'Mega · 3 de mayo de 2026', href: 'https://www.mega.cl/nota' }] }));
    expect(html).toMatch(/<a [^>]*href="https:\/\/www\.mega\.cl\/nota"[^>]*class="ws-headline"|<a [^>]*class="ws-headline"[^>]*href="https:\/\/www\.mega\.cl\/nota"/);
    expect(html.match(/<a [^>]*ws-headline/g)).toHaveLength(1);
    expect(html).toMatch(/<h3 class="ws-h">La nueva Miss Universo Temuco<\/h3>/);
  });

  it('«Recorrido»: una lista ordenada; una foto que no existe no deja hueco', () => {
    const html = render(section('timeline', { variant: 'reel', items: [{ date: '2020', title: 'La academia', text: 'Parte la academia.', imageUrl: '' }, { date: '2026', title: 'Mejor Directora', text: '', imageUrl: photo('directora') }] }));
    expect(html).toMatch(/<ol class="ws-reel-track">/);
    expect(html.match(/ws-reel-photo/g)).toHaveLength(1);
    expect(spoken(html)).toMatch(/2020.*La academia.*2026.*Mejor Directora/);
  });

  it('«Escalera»: sube en tramos que caben en la pantalla y los números gigantes son un adorno', () => {
    const steps = (count: number) => render(section('steps', { variant: 'stairs', items: Array.from({ length: count }, (_, index) => ({ title: `Paso ${index + 1}`, text: 'Qué pasa.' })) }));
    const flight = (count: number) => /class="ws-stairs grid" style="--n:(\d)"/.exec(steps(count))?.[1];
    expect([2, 3, 4, 5, 6, 7, 8].map(flight)).toEqual(['2', '3', '4', '3', '3', '4', '4']);
    expect(steps(5).match(/<span aria-hidden="true" class="ws-h ws-stair-num">/g)).toHaveLength(5);
    expect(steps(5).match(/--i:0"/g)).toHaveLength(2);
    expect(resolveAlign(section('steps', { variant: 'stairs' }))).toBe('left');
  });

  it('«Bandas cruzadas»: la banda de atrás es un adorno que no se lee ni se enfoca', () => {
    const html = render(section('marquee', { variant: 'sash', items: [{ text: 'Miss Universo Temuco' }, { text: 'Academia de modelaje' }] }));
    expect(html).toContain('<div aria-hidden="true" inert="" class="ws-sash-back">');
    expect(spoken(html).match(/Academia de modelaje/g)).toHaveLength(1);
  });

  it('«Gran final»: dibuja la corona, salvo que la sección tenga una foto o un video de fondo', () => {
    const finale = (style: Record<string, unknown>) => render(section('cta', { variant: 'finale', title: 'La pasarela es tuya', style }));
    expect(finale({})).toContain('ws-finale-crown');
    expect(finale({})).not.toContain('data-filmed');
    const filmed = finale({ background: 'image', backgroundImage: photo('corona') });
    expect(filmed).toContain('data-filmed=""');
    expect(filmed).not.toContain('ws-finale-crown');
    expect(filmed).toContain(photo('corona'));
  });

  it('las escenas de borde a borde traen su propio espaciado y no usan la aparición del tema', () => {
    const scenes = [
      section('features', { variant: 'acts' }),
      section('team', { variant: 'runway' }),
      section('timeline', { variant: 'reel' }),
      section('cta', { variant: 'finale' }),
      section('marquee', { variant: 'sash' }),
      section('split', { variant: 'poster' }),
    ];
    for (const block of scenes) expect([block.type, isScene(block), sectionBleeds(block), spacingClass(block)]).toEqual([block.type, true, true, 'ws-sp-none']);
    // Un fondo elegido a mano manda; sin elegir, van sobre oscuro.
    expect(sectionLook(section('cta', { variant: 'finale' })).tone).toBe('dark');
    expect(sectionLook(section('cta', { variant: 'finale', style: { background: 'accent' } })).tone).toBe('accent');
  });
});

describe('movimiento de la «Gala» (CSS)', () => {
  const motionStart = GALA_CSS.indexOf('@media screen and (prefers-reduced-motion:no-preference){');
  const still = GALA_CSS.slice(0, motionStart);
  const moving = GALA_CSS.slice(motionStart);

  it('viaja dentro de los estilos del sitio, sin nada que obligue a escaparlo', () => {
    expect(SITE_CSS).toContain(GALA_CSS.trim().slice(0, 200));
    expect(GALA_CSS).not.toMatch(/["'&>]/);
  });

  it('una página sin diseños «Gala» no descarga su hoja, y una que los usa siempre la trae', () => {
    const names = (css: string) => new Set([...css.matchAll(/\.(ws-[a-z0-9-]+)/g)].map((match) => match[1]!));
    const base = names(SITE_BASE_CSS);
    const own = new Set([...names(GALA_CSS)].filter((name) => !base.has(name)));
    for (const type of BLOCK_TYPES) {
      for (const { value: variant } of layoutsOf(type)) {
        const block = sampleBlock(type, variant);
        const page = renderToStaticMarkup(<SiteRenderer name="Mi sitio" logoUrl={null} theme={GALA} blocks={[block]} slug="mi-sitio" mode="public" />);
        const uses = [...page.replace(/<style>[\s\S]*?<\/style>/g, '').matchAll(/class="([^"]*)"/g)].some((match) => match[1]!.split(' ').some((name) => own.has(name)));
        expect({ type, variant, sheet: page.includes('@keyframes ws-gala-open') }).toEqual({ type, variant, sheet: isGala(block) });
        expect({ type, variant, uses: uses && !isGala(block) }).toEqual({ type, variant, uses: false });
      }
    }
  });

  it('en una pantalla chica la etiqueta de la plataforma deja de flotar: tapaba los botones de la portada', () => {
    const small = still.slice(still.indexOf('@media (max-width:899px){'));
    expect(small).toMatch(/\.ws-root ~ \.aether-platform-badge\{position:relative;[^}]*margin:/);
    expect(still.slice(0, still.indexOf('@media (max-width:899px){'))).not.toMatch(/aether-platform-badge\{[^}]*position/);
  });

  it('fuera de «sin reducir movimiento» no hay ninguna animación ni nada fijo', () => {
    expect(still).not.toMatch(/animation:(?!none)/);
    expect(still).not.toContain('position:sticky');
  });

  it('todo lo que se mueve exige data-motion y nunca corre con data-still', () => {
    const rules = moving.split('\n').filter((line) => !line.startsWith('@') && /animation(-timeline)?:|position:sticky/.test(line));
    expect(rules.length).toBeGreaterThan(10);
    for (const rule of rules) expect(rule.startsWith('.ws-root[data-motion]:not([data-still]) ')).toBe(true);
  });

  it('las escenas solo se fijan con alto suficiente y cuando el navegador ya midió su contenido', () => {
    const pinned = moving.slice(moving.indexOf('@media (min-height:34rem){'));
    const sticky = GALA_CSS.split('\n').filter((line) => line.includes('position:sticky'));
    expect(sticky).toHaveLength(1);
    expect(pinned).toContain(sticky[0]!);
    expect(sticky[0]).toContain('[data-ready]');
  });

  it('anima solo transform y opacity (y el trazo de la corona), sin desenfoques ni mezclas', () => {
    const keyframes = GALA_CSS.match(/@keyframes [\w-]+\{.*\}/g) ?? [];
    expect(keyframes.length).toBeGreaterThanOrEqual(10);
    for (const frame of keyframes) {
      const properties = [...frame.matchAll(/[{;]([a-z-]+):/g)].map((match) => match[1]);
      for (const property of properties) expect(['transform', 'opacity', 'stroke-dashoffset']).toContain(property);
    }
    expect(GALA_CSS).not.toMatch(/filter:|mix-blend-mode|clip-path|mask/);
  });

  it('lo que se repite sin fin se detiene fuera de pantalla', () => {
    const loops = moving.split('\n').filter((line) => line.includes('infinite'));
    expect(loops).toHaveLength(1);
    expect(loops[0]).toContain('.ws-finale-beam');
    expect(moving).toMatch(/\[data-offscreen\] :is\(\.ws-confetti-bit,\.ws-finale-beam\)\{animation-play-state:paused\}/);
  });
});

describe('la corona', () => {
  it('sale igual siempre (sin azar) y es liviana para un celular', () => {
    const first = crownMesh(7, 7);
    const second = crownMesh(7, 7);
    expect(Array.from(first.vertices.slice(0, 400))).toEqual(Array.from(second.vertices.slice(0, 400)));
    expect(first.vertices.length).toBe(second.vertices.length);
    expect(Array.from(first.vertices).every(Number.isFinite)).toBe(true);
    expect(first.vertices.byteLength).toBeLessThan(2 * 1024 * 1024);
  });
});
