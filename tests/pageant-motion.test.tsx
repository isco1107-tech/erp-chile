import { renderToStaticMarkup } from 'react-dom/server';
import { PageantPage } from '@/components/public/pageant/PageantPage';
import { PAGEANT_MOTION_STYLES } from '@/components/public/pageant/styles-motion';
import { formatCurrency } from '@/lib/chile/tax';
import { applyMotionToStudioTheme, countPlan, STAR_IRIS_OPEN, starCutFrames, starIris, starReach, titleWords } from '@/lib/events/pageant-motion';
import { festivalStarVertices } from '@/lib/events/festival-art';
import { buildPageantView } from '@/lib/events/pageant-site';
import { pageantSiteDesignSchema } from '@/lib/events/pageant-site-design';
import { SITE_CSS } from '@/components/web-sites/site/site-css';
import { baseSite } from '../scripts/responsive/fixtures';

const NOW = new Date('2026-12-26T12:00:00Z');
const design = (options: Record<string, unknown>) => pageantSiteDesignSchema.parse({ options });

function render(options: Record<string, unknown> | null, editing = false) {
  const site = baseSite(options ? { creative: design(options) } : {});
  return renderToStaticMarkup(<PageantPage site={site} view={buildPageantView(site, NOW, 'https://ejemplo.cl', formatCurrency)} editing={editing ? {} : undefined} />);
}
/** Lo que lee una persona: sin hojas, etiquetas ni adornos ocultos al lector de pantalla. */
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<div class="pgs-kinetic"[\s\S]*?<\/div><\/div>/, '').replace(/<[^>]+>/g, '').replace(/\s+/g, '');

/** Punto dentro de un polígono (regla par-impar). */
function inside(x: number, y: number, polygon: [number, number][]) {
  return polygon.reduce((hit, [x1, y1], i) => {
    const [x2, y2] = polygon[(i + 1) % polygon.length]!;
    return y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !hit : hit;
  }, false);
}

describe('opción de movimiento', () => {
  it('sin dato, o con uno desconocido, es «Suave»', () => {
    for (const options of [{}, { motion: 'explosivo' }, { motion: 3 }]) expect(design(options).options.motion).toBe('suave');
    expect(design({ motion: 'show' }).options.motion).toBe('show');
  });

  it('las secciones del estudio entran en escena sin perder lo elegido a mano', () => {
    const { theme } = pageantSiteDesignSchema.parse({});
    expect(applyMotionToStudioTheme(theme, 'suave')).toBe(theme);
    expect(applyMotionToStudioTheme({ ...theme, animation: 'none', titleEffect: 'none' }, 'show')).toMatchObject({ animation: 'rise', titleEffect: 'words', cascade: true, counters: true });
    expect(applyMotionToStudioTheme({ ...theme, animation: 'zoom' }, 'show').animation).toBe('zoom');
  });
});

describe('telón de estrella', () => {
  it('al abrirse por completo cubre las cuatro esquinas, desde cualquier punto y pantalla', () => {
    for (const [w, h] of [[280, 653], [390, 844], [1440, 900], [2560, 1440]] as const) {
      for (const [x, y] of [[0, 0], [w, 0], [w / 2, h / 2], [w * 0.9, 24]] as const) {
        const star = festivalStarVertices(starReach(x, y, w, h)).map(([dx, dy]): [number, number] => [x + dx, y + dy]);
        for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]] as const) expect(inside(cx, cy, star)).toBe(true);
      }
    }
  });

  it('todos los cuadros tienen las mismas esquinas: si no, el navegador salta en vez de interpolar', () => {
    const { scene, edge } = starCutFrames(100, 50, 1280, 800);
    for (const frames of [scene, edge]) expect(new Set(frames.map((frame) => frame.split(',').length)).size).toBe(1);
    expect(new Set([starIris(0, -60), starIris(46, -18), starIris(STAR_IRIS_OPEN)].map((frame) => frame.split(',').length)).size).toBe(1);
  });

  it('la foto termina entera', () => {
    const open = festivalStarVertices(STAR_IRIS_OPEN).map(([dx, dy]): [number, number] => [50 + dx, 50 + dy]);
    for (const [x, y] of [[0, 0], [100, 0], [0, 100], [100, 100]] as const) expect(inside(x, y, open)).toBe(true);
  });
});

describe('cifras y títulos', () => {
  it.each(['74', '$1.250', '12 cupos', '1.250.000'])('«%s» termina exactamente igual', (value) => {
    const plan = countPlan(value)!;
    expect(plan.at(1)).toBe(value);
    expect(plan.at(0)).toMatch(/0/);
  });

  it.each(['2027', '18:30', '5 y 6 de febrero', 'Temuco', '1', ''])('«%s» no se cuenta', (value) => expect(countPlan(value)).toBeNull());

  it('separa las palabras sin inventar vacíos', () => expect(titleWords('  Conoce a  las candidatas ')).toEqual(['Conoce', 'a', 'las', 'candidatas']));
});

describe('micrositio', () => {
  it('«Suave» se dibuja igual que un sitio sin la opción guardada', () => {
    expect(render({ motion: 'suave' })).toBe(render({}));
    for (const html of [render(null), render({}), render({ look: 'festival' })]) {
      expect(html).not.toContain('data-show');
      expect(html).not.toMatch(/pgs-(stardust|word|letter|kinetic|thread|lights)/);
    }
  });

  it.each(['gala', 'festival'])('«Espectáculo» en %s dice exactamente lo mismo', (look) => {
    const show = render({ look, motion: 'show' });
    expect(show).toContain('data-show=""');
    expect(show).toContain('class="pgs-stardust"');
    expect(show).toContain('class="pgs-word"');
    expect(text(show)).toBe(text(render({ look })));
    expect(show.match(/<h1/g)).toHaveLength(1);
  });

  it('el nombre partido en letras se anuncia completo', () => {
    const html = render({ look: 'festival', motion: 'show' });
    const h1 = /<h1[^>]*>/.exec(html)![0];
    expect(html).toContain('class="pgs-letter"');
    expect(h1).toContain('aria-label="Miss');
  });

  it('dentro de los editores el sitio está quieto', () => {
    const html = render({ look: 'festival', motion: 'show' }, true);
    expect(html).not.toContain('data-show');
    expect(html).not.toMatch(/class="pgs-(stardust|word|letter|kinetic)/);
  });
});

describe('hoja del movimiento', () => {
  const css = PAGEANT_MOTION_STYLES.replace(/\/\*[\s\S]*?\*\//g, '');

  it('no usa lo que antes hizo tiritar el sitio', () => {
    expect(css).not.toMatch(/filter\s*:/);
    expect(css).not.toMatch(/mix-blend-mode\s*:\s*(?!\s|normal)/);
  });

  it('solo anima transformaciones y opacidad; el recorte, una vez y sobre fotos', () => {
    const allowed = new Set(['opacity', 'transform', 'translate', 'rotate', 'scale']);
    const keyframes = [...css.matchAll(/@keyframes ([\w-]+) \{((?:[^{}]*\{[^{}]*\})*)/g)];
    expect(keyframes.length).toBeGreaterThan(10);
    for (const [, name, body] of keyframes) {
      const props = [...body!.matchAll(/(?:^|[{;])\s*([a-z-]+)\s*:/g)].map((m) => m[1]!);
      expect(props.length).toBeGreaterThan(0);
      if (name === 'pgs-show-iris') expect(new Set(props)).toEqual(new Set(['clip-path']));
      else for (const prop of props) expect(allowed).toContain(prop);
    }
    expect(css).not.toMatch(/pgs-show-iris[^;]*infinite/);
  });

  it('nada se mueve con «reducir movimiento» ni se oculta sin el detector de aparición', () => {
    const start = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const end = css.indexOf('.pgs-cut-edge {');
    expect(css.slice(0, start)).not.toMatch(/animation\s*:/);
    // El telón queda fuera: `canCut()` no lo inicia con «reducir movimiento».
    for (const rule of css.slice(start, end).matchAll(/([^{}]*:not\(\[data-in\]\)[^{}]*)\{/g)) expect(rule[1]).toContain("[data-motion='on']");
  });

  it('una captura (`data-still`) muestra también los bloques del estudio que aparecen con el scroll', () => {
    // Las reglas de aparición son más específicas: sin `!important`, el bloque quedaba invisible en la captura.
    expect(SITE_CSS).toContain('.ws-root[data-still] .ws-reveal{animation:none!important}');
  });

  it('el año no queda con las cifras separadas con «reducir movimiento»', () => {
    expect(css.slice(0, css.indexOf('@media (prefers-reduced-motion'))).toMatch(/\.pgs-title-edition:has\(\.pgs-letter\) \{ display: block; \}/);
  });
});
