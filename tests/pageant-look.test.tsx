import { renderToStaticMarkup } from 'react-dom/server';
import { festivalShareArt } from '@/components/public/pageant/festival-share-image';
import { PageantPage } from '@/components/public/pageant/PageantPage';
import { PAGEANT_FESTIVAL_STYLES } from '@/components/public/pageant/styles-festival';
import { formatCurrency } from '@/lib/chile/tax';
import { FESTIVAL_RIBBONS, FESTIVAL_STAR, FESTIVAL_STAR_BAND, festivalStarVertices } from '@/lib/events/festival-art';
import { applyDraftToSite, pageantEditorDraftSchema } from '@/lib/events/pageant-editor-draft';
import { EMPTY_HOST_EVENT, hostEventDates, hostEventLink, hostEventProblem, hostEventView } from '@/lib/events/pageant-host-event';
import { applyLookToStudioTheme, changePageantLook, FESTIVAL_COLORS } from '@/lib/events/pageant-look';
import { contrastRatio, paletteAfterNewCover, type PageantPalette } from '@/lib/events/pageant-palette';
import { buildPageantView } from '@/lib/events/pageant-site';
import { pageantSiteDesignSchema } from '@/lib/events/pageant-site-design';
import { effectiveFont } from '@/lib/events/pageant-typography';
import { projectPublicSiteSchema } from '@/modules/projects/schema';
import type { PublicPageantSite } from '@/modules/projects/services/public-site.service';
import { baseSite, FIXTURES } from '../scripts/responsive/fixtures';

const NOW = new Date('2026-12-26T12:00:00Z');
const HOST = { name: 'Festival de la Canción', startsOn: '2027-02-05', endsOn: '2027-02-06', venue: 'Estadio Municipal', href: 'https://festival.test', instagram: '' };
const PALETTE: PageantPalette = { base: '#4e2336', accent: '#f7cf6f', highlight: '#db3770', source: 'manual' };

function render(site: PublicPageantSite, now = NOW) {
  return renderToStaticMarkup(<PageantPage site={site} view={buildPageantView(site, now, 'https://ejemplo.cl', formatCurrency)} />);
}
const withDesign = (design: Record<string, unknown>, site: Partial<PublicPageantSite> = {}) => baseSite({ ...site, creative: pageantSiteDesignSchema.parse(design) });

describe('estilo del sitio', () => {
  it('un sitio sin estilo guardado, o con uno desconocido, es «Gala»', () => {
    for (const options of [undefined, {}, { look: 'otro', heroVisual: 'nada' }]) {
      expect(pageantSiteDesignSchema.parse({ options }).options).toMatchObject({ look: 'gala', heroVisual: 'star' });
    }
  });

  it('«Gala» no recibe nada del estilo «Festival»', () => {
    for (const html of [render(baseSite()), render(withDesign({}))]) {
      expect(html).not.toContain('data-look');
      expect(html).not.toContain('pgs-fest-');
      expect(html).toContain('pgs-tiara');
    }
  });

  it('«Festival» lleva su hoja, la estrella con la corona y el mismo contenido', () => {
    const html = render(withDesign({ options: { look: 'festival' } }));
    expect(html).toContain('data-look="festival"');
    expect(html.match(/class="pgs-fest-star"/g)).toHaveLength(1);
    expect(html).toContain('pgs-fest-tiara');
    for (const id of ['certamen', 'candidatas', 'gala', 'postula', 'director', 'preguntas']) expect(html).toContain(`id="${id}"`);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it('la imagen de portada reemplaza a la estrella solo si se pide y existe', () => {
    const cover = 'https://img.test/portada.jpg';
    const star = render(withDesign({ options: { look: 'festival' } }, { coverImageUrl: cover }));
    const photo = render(withDesign({ options: { look: 'festival', heroVisual: 'cover' } }, { coverImageUrl: cover }));
    const missing = render(withDesign({ options: { look: 'festival', heroVisual: 'cover' } }));
    expect(star).not.toContain(`src="${cover}"`);
    expect(photo).toContain(`src="${cover}"`);
    expect(photo).not.toContain('class="pgs-fest-star"');
    expect(missing).toContain('class="pgs-fest-star"');
  });

  it('las secciones del estudio quedan de noche y con la letra del estilo', () => {
    const { theme } = pageantSiteDesignSchema.parse({});
    expect(applyLookToStudioTheme(theme, 'gala', null)).toBe(theme);
    expect(applyLookToStudioTheme(theme, 'festival', null)).toMatchObject({ background: FESTIVAL_COLORS.night, text: FESTIVAL_COLORS.text, font: 'poppins', headingFont: 'same' });
    const painted = applyLookToStudioTheme(theme, 'festival', PALETTE);
    expect(painted.background).not.toBe(FESTIVAL_COLORS.night);
    expect(contrastRatio(painted.text, painted.background)).toBeGreaterThanOrEqual(4.5);
  });

  it('todo texto de fábrica se lee sobre su fondo (WCAG AA)', () => {
    const { night, night2, night3, text, accent, spark, onAccent } = FESTIVAL_COLORS;
    for (const background of [night, night2, night3]) for (const color of [text, accent, spark]) expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(4.5);
    for (const button of [spark, accent]) expect(contrastRatio(onAccent, button)).toBeGreaterThanOrEqual(4.5);
  });

  it('cambiar de estilo parte con sus colores y su letra, y volver recupera los anteriores', () => {
    const gala = { palette: PALETTE, typography: { display: 'montserrat' as const }, motion: 'suave' as const };
    const toFestival = changePageantLook({}, 'gala', 'festival', gala);
    expect(toFestival.paint).toEqual({ palette: null, typography: {}, motion: 'show' });
    expect(changePageantLook(toFestival.kept, 'festival', 'gala', toFestival.paint).paint).toEqual(gala);
  });

  it('subir una portada no cambia los colores del estilo «Festival», salvo que ya usara los de otra portada', () => {
    const detected: PageantPalette = { ...PALETTE, source: 'portada' };
    expect(paletteAfterNewCover(null, detected, true)).toEqual({ palette: null, applied: false });
    expect(paletteAfterNewCover({ ...detected, base: '#111111' }, detected, true)).toEqual({ palette: detected, applied: true });
    expect(paletteAfterNewCover(null, detected)).toEqual({ palette: detected, applied: true });
  });

  it('la letra de fábrica depende del estilo y la elegida manda en los dos', () => {
    expect(effectiveFont({}, 'heroTitle')).toBe('italiana');
    expect(effectiveFont({}, 'heroTitle', 'festival')).toBe('poppins');
    expect(effectiveFont({ display: 'cinzel' }, 'heroTitle', 'festival')).toBe('cinzel');
  });
});

describe('hoja y dibujo del estilo «Festival»', () => {
  it('toda regla queda dentro del estilo: no puede tocar un sitio «Gala»', () => {
    const css = PAGEANT_FESTIVAL_STYLES.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
    const selectors = [...css.matchAll(/(?:^|[{}])\s*([^{}@;]+)\{/g)].flatMap((match) => match[1]!.split(/,(?![^(]*\))/)).map((selector) => selector.trim());
    expect(selectors.length).toBeGreaterThan(150);
    for (const selector of selectors) expect(selector).toMatch(/^\.pgs\[data-look='festival'\]/);
    expect(PAGEANT_FESTIVAL_STYLES).not.toContain('&');
  });

  it('no reintroduce lo que hacía «tiritar» la portada', () => {
    expect(PAGEANT_FESTIVAL_STYLES).not.toMatch(/filter:\s*(?!none)[^;]*(blur|drop-shadow)/);
    expect(PAGEANT_FESTIVAL_STYLES).not.toMatch(/mix-blend-mode:\s*(?!normal)/);
    for (const [, body] of PAGEANT_FESTIVAL_STYLES.matchAll(/@keyframes pgs-fest-[\w-]+\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) {
      for (const [, declarations] of body!.matchAll(/\{([^{}]*)\}/g)) {
        for (const property of declarations!.split(';').map((part) => part.split(':')[0]!.trim()).filter(Boolean)) expect(['transform', 'opacity']).toContain(property);
      }
    }
  });

  it('la estrella tiene ocho puntas y las cintas no traen números rotos', () => {
    const corners = festivalStarVertices(100);
    expect(corners.filter(([x, y]) => Math.abs(Math.max(Math.abs(x), Math.abs(y)) - 100) < 0.01)).toHaveLength(8);
    for (const { strands, body } of FESTIVAL_RIBBONS) for (const d of [...strands, body]) expect(d).not.toMatch(/NaN|undefined/);
  });

  it('todos los bordes de la estrella son rectos o a 45°, y sus dos franjas tienen el mismo grosor', () => {
    const read = (path: string) => path.slice(1, -1).split('L').map((point) => point.split(' ').map(Number) as [number, number]);
    for (const path of [FESTIVAL_STAR.shape, FESTIVAL_STAR.outer, FESTIVAL_STAR.inner, ...FESTIVAL_STAR.edges]) {
      const points = read(path);
      points.forEach(([x, y], i) => {
        const [nextX, nextY] = points[(i + 1) % points.length]!;
        const [dx, dy] = [Math.abs(nextX - x), Math.abs(nextY - y)];
        expect(Math.min(dx, dy, Math.abs(dx - dy))).toBeLessThan(0.03);
      });
    }
    // La esquina recta de cada contorno, de afuera hacia adentro: franja, canal angosto, franja.
    const [a, b, c, d] = FESTIVAL_STAR.edges.map((edge) => read(edge)[2]![0]);
    expect(a! - b!).toBeCloseTo(FESTIVAL_STAR_BAND, 0);
    expect(c! - d!).toBeCloseTo(FESTIVAL_STAR_BAND, 0);
    expect(b! - c!).toBeGreaterThan(2);
    expect(b! - c!).toBeLessThan(FESTIVAL_STAR_BAND);
  });

  it('la imagen para compartir usa los colores propios y no dibuja la estrella sobre una foto', () => {
    expect(festivalShareArt(null, true)).toContain(FESTIVAL_COLORS.spark);
    expect(festivalShareArt(PALETTE, true)).not.toContain(FESTIVAL_COLORS.spark);
    expect(festivalShareArt(null, false)).not.toContain('url(#neon)');
    expect(festivalShareArt(PALETTE, true)).not.toMatch(/undefined|NaN/);
  });
});

describe('evento anfitrión', () => {
  it('escribe las fechas como se dicen', () => {
    expect(hostEventDates('2027-02-05', '')).toBe('5 de febrero de 2027');
    expect(hostEventDates('2027-02-05', '2027-02-06')).toBe('5 y 6 de febrero de 2027');
    expect(hostEventDates('2027-02-05', '2027-02-09')).toBe('5 al 9 de febrero de 2027');
    expect(hostEventDates('2027-01-31', '2027-02-01')).toBe('31 de enero y 1 de febrero de 2027');
    expect(hostEventDates('2026-12-30', '2027-01-02')).toBe('30 de diciembre de 2026 al 2 de enero de 2027');
    expect(hostEventDates('2027-02-30', '')).toBeNull();
  });

  it('cuenta los días con el «hoy» de Santiago y distingue en curso y terminado', () => {
    expect(hostEventView(HOST, NOW)).toMatchObject({ phase: 'upcoming', daysLeft: 41, dates: '5 y 6 de febrero de 2027' });
    // 02:00 UTC del 5 de febrero sigue siendo 4 de febrero en Santiago.
    expect(hostEventView(HOST, new Date('2027-02-05T02:00:00Z'))).toMatchObject({ phase: 'upcoming', daysLeft: 1 });
    expect(hostEventView(HOST, new Date('2027-02-06T23:00:00Z'))).toMatchObject({ phase: 'live', daysLeft: 0 });
    expect(hostEventView(HOST, new Date('2027-02-08T12:00:00Z'))).toMatchObject({ phase: 'past' });
  });

  it('sin nombre no hay franja y sin fecha no se inventa ninguna', () => {
    expect(hostEventView({ ...HOST, name: '  ' }, NOW)).toBeNull();
    expect(hostEventView({ ...EMPTY_HOST_EVENT, name: 'Festival' }, NOW)).toMatchObject({ phase: 'undated', dates: null, startLabel: null, venue: null, href: null });
    expect(render(baseSite())).not.toContain('class="pgs-host"');
  });

  it('la franja sale en los dos estilos y el enlace siempre es https', () => {
    for (const look of ['gala', 'festival']) {
      const html = render(withDesign({ options: { look }, hostEvent: HOST }));
      expect(html).toContain('class="pgs-host"');
      expect(html).toContain('5 y 6 de febrero de 2027');
      expect(html).toContain('href="https://festival.test');
    }
    expect(hostEventView({ ...HOST, href: 'javascript:alert(1)' }, NOW)?.href ?? '').not.toMatch(/^javascript/i);
  });

  it('la portada dice de qué evento es parte, con el artículo que corresponde, y deja de decirlo cuando termina', () => {
    expect(['Primer Festival Temuco 2027', 'Festival de Prueba'].map(hostEventLink)).toEqual(['parte del', 'parte del']);
    expect(hostEventLink('Fiesta de la Vendimia')).toBe('parte de la');
    expect(hostEventLink('Temuco Suena')).toBe('parte de');
    expect(hostEventLink('Festivales del Sur')).toBe('parte de');
    const design = { options: { look: 'festival' }, hostEvent: HOST };
    const html = render(withDesign(design));
    // La línea de la portada y el nombre de la franja abren la página del evento; sin enlace, la portada baja a la franja.
    expect(html).toMatch(/class="pgs-hero-host[^>]*href="https:\/\/festival\.test[^>]*target="_blank" rel="noopener noreferrer"/);
    expect(html).toMatch(/id="pgs-host-name"[^>]*><a href="https:\/\/festival\.test/);
    const unlinked = render(withDesign({ ...design, hostEvent: { ...HOST, href: '' } }));
    expect(unlinked).toMatch(/class="pgs-hero-host[^>]*href="#evento-anfitrion"/);
    expect(unlinked).not.toMatch(/id="pgs-host-name"[^>]*><a/);
    expect(html).toContain('id="evento-anfitrion"');
    expect(render(withDesign({ ...design, hostEvent: EMPTY_HOST_EVENT }))).not.toMatch(/class="pgs-hero-host|evento-anfitrion"/);
    expect(render(withDesign({ ...design, hostEvent: { ...HOST, startsOn: '2020-02-05', endsOn: '2020-02-06' } }))).not.toContain('class="pgs-hero-host');
  });

  it('la franja enlaza el Instagram del evento, escrito como cuenta o como enlace, y nunca uno inválido', () => {
    for (const instagram of ['@temucofestival', 'https://www.instagram.com/temucofestival/']) {
      const html = render(withDesign({ hostEvent: { ...HOST, instagram } }));
      expect(html).toContain('href="https://www.instagram.com/temucofestival/"');
      expect(html).toContain('@temucofestival');
    }
    expect(render(withDesign({ hostEvent: HOST }))).not.toContain('class="pgs-link pgs-host-insta"');
    expect(hostEventView({ ...HOST, instagram: 'dos palabras' }, NOW)?.instagram).toBeNull();
    expect(hostEventProblem({ ...HOST, instagram: 'dos palabras' })).toMatch(/Instagram/);
  });

  it('avisa en palabras simples qué falta, y el servidor lo exige al guardar', () => {
    expect(hostEventProblem(EMPTY_HOST_EVENT)).toBeNull();
    expect(hostEventProblem(HOST)).toBeNull();
    expect(hostEventProblem({ ...HOST, name: '' })).toMatch(/nombre/);
    expect(hostEventProblem({ ...HOST, startsOn: '' })).toMatch(/primer día/);
    expect(hostEventProblem({ ...HOST, endsOn: '2027-02-01' })).toMatch(/anterior/);
    const base = { publicSiteEnabled: false, showCandidatesPublic: true, showSponsorsPublic: true, showVoteRankingPublic: false, showResultsPublic: false, sponsorLeadFormEnabled: false };
    const save = (hostEvent: unknown) => projectPublicSiteSchema.safeParse({ ...base, publicSiteDesign: { hostEvent } });
    expect(save(HOST).success).toBe(true);
    const failed = save({ ...HOST, endsOn: '2027-02-01' });
    expect(failed.success ? '' : failed.error.issues.map((issue) => issue.message).join()).toMatch(/^Evento anfitrión: /);
  });

  it('un dato raro guardado no bota el sitio', () => {
    expect(pageantSiteDesignSchema.parse({ hostEvent: { name: 'Festival', startsOn: 'mañana', endsOn: 5 } }).hostEvent).toEqual({ ...EMPTY_HOST_EVENT, name: 'Festival' });
    expect(pageantSiteDesignSchema.parse({ hostEvent: 'texto' }).hostEvent).toEqual(EMPTY_HOST_EVENT);
  });

  it('el editor visual muestra el borrador del estilo y del evento', () => {
    const draft = pageantEditorDraftSchema.parse({
      tagline: '', description: '', coverImageUrl: '', accent: 'gold', instagram: '', email: '', whatsapp: '', sponsorNote: '',
      design: pageantSiteDesignSchema.parse({ options: { look: 'festival' }, hostEvent: HOST }),
    });
    const html = render(applyDraftToSite(baseSite(), draft));
    expect(html).toContain('data-look="festival"');
    expect(html).toContain('Festival de la Canción');
  });
});

it('los casos incómodos del verificador se dibujan', () => {
  for (const name of ['festival', 'festivalInicio', 'festivalPropio']) expect(render(FIXTURES[name]!)).toContain('data-look="festival"');
});
