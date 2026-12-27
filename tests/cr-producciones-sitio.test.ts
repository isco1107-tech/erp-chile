import { parsePhotoManifest } from '../scripts/lib/cr-producciones-fotos';
import { artUrl, artwork, CR_ART } from '../scripts/lib/cr-producciones-imagenes';
import { buildCrSite, CR_ALTS, CR_CONTACT, CR_PRESS, CR_QUOTE, CR_SITE, CR_THEME, type CrImages } from '../scripts/lib/cr-producciones-sitio';
import { sniffImageType } from '@/lib/security/file-signature';
import { blockImageUrls, blockTexts } from '@/lib/web-sites/blocks';
import { DESTINATION_INFO, formProblems } from '@/lib/web-sites/forms';
import { evaluateReadiness } from '@/lib/web-sites/readiness';
import { allBlocks, findPage, pageAnchors, pageBlockAnchors, parsePageLink } from '@/lib/web-sites/site';
import { siteForms } from '@/lib/web-sites/site-forms';
import { isSampleText } from '@/lib/web-sites/templates';
import { activeKit, themeProblems } from '@/lib/web-sites/theme';
import { isPlatformImage } from '@/lib/web-sites/urls';
import { layoutsOf } from '@/lib/web-sites/variants';

const FOLDER = 'https://ejemplo.public.blob.vercel-storage.com/web-sites/empresa/sitio';
const IMAGES: CrImages = {
  logo: `${FOLDER}/logo.png`,
  logoBadge: `${FOLDER}/logo-circulo.png`,
  director: `${FOLDER}/directora.jpg`,
  directorClose: `${FOLDER}/directora-cerca.jpg`,
  winnerTemuco: `${FOLDER}/miss-temuco.jpg`,
  winnerLoncoche: `${FOLDER}/miss-loncoche.jpg`,
  spring: artUrl('spring'),
  runway: artUrl('runway'),
  runwaySide: artUrl('runwaySide'),
  star: artUrl('star'),
  crown: artUrl('crown'),
  crownStage: artUrl('crownStage'),
  petals: artUrl('petals'),
  photos: [],
};

describe('Sitio web de CR Producciones (contenido del script)', () => {
  const { document, theme } = buildCrSite(IMAGES);

  it('pasa completa la lista «qué le falta» que el servidor revisa al publicar', () => {
    const report = evaluateReadiness({
      kind: 'CORPORATE',
      mode: 'GUIDED',
      seoTitle: CR_SITE.seoTitle,
      seoDescription: CR_SITE.seoDescription,
      logoUrl: IMAGES.logo,
      theme,
      document,
      features: { hasWebSites: true, hasAcademy: true },
    });
    expect(report.items.filter((item) => !item.ok)).toEqual([]);
    expect(report.canPublish).toBe(true);
    expect(report.score).toBe(100);
  });

  it('estilo «Gala»: Bodoni, negro cálido y oro, con colores legibles', () => {
    expect(theme).toBe(CR_THEME);
    expect(activeKit(theme)?.id).toBe('gala');
    expect(theme.headingFont).toBe('bodoni');
    expect(theme.darkTone).toBe('brand');
    expect(themeProblems(theme)).toEqual([]);
  });

  it('con todo el movimiento del motor: cascada, títulos por palabra, brillo, cifras que cuentan y progreso', () => {
    expect(theme).toMatchObject({ cascade: true, titleEffect: 'words', hoverEffect: 'glow', counters: true, scrollProgress: true, pageTransitions: true });
  });

  it('cada diseño que usa existe en el motor (uno desconocido volvería al de fábrica sin avisar)', () => {
    for (const block of allBlocks(document)) expect(layoutsOf(block.type).map((option) => option.value)).toContain(block.variant);
    expect(document.pages[0]?.blocks.map((block) => `${block.type}/${block.variant}`)).toEqual([
      'hero/gala',
      'marquee/sash',
      'features/acts',
      'team/runway',
      'split/poster',
      'quote/cinema',
      'features/headlines',
      'cta/finale',
    ]);
  });

  it('«Organizan» muestra a la productora y a la municipalidad solo si el logo de esta existe', () => {
    expect(allBlocks(document).some((block) => block.id.endsWith('-organizan'))).toBe(false);
    const municipality = `${FOLDER}/municipalidad-de-temuco.png`;
    const withMunicipality = buildCrSite({ ...IMAGES, municipality });
    const organizan = allBlocks(withMunicipality.document).find((block) => block.id.endsWith('-organizan'));
    expect(organizan?.type === 'logos' && organizan.items.map((item) => [item.imageUrl, item.alt])).toEqual([
      [IMAGES.logoBadge, 'CR Producciones'],
      [municipality, 'Ilustre Municipalidad de Temuco'],
    ]);
    const report = evaluateReadiness({
      kind: 'CORPORATE',
      mode: 'GUIDED',
      seoTitle: CR_SITE.seoTitle,
      seoDescription: CR_SITE.seoDescription,
      logoUrl: IMAGES.logo,
      theme: withMunicipality.theme,
      document: withMunicipality.document,
      features: { hasWebSites: true, hasAcademy: true },
    });
    expect(report.score).toBe(100);
  });

  it('cinco páginas con su dirección y un SEO que Google muestra completo', () => {
    expect(document.pages.map((page) => page.slug)).toEqual(['', 'academia', 'certamenes', 'nosotros', 'contacto']);
    for (const page of document.pages) {
      expect(page.seoTitle.length).toBeLessThanOrEqual(65);
      expect(page.seoDescription.length).toBeGreaterThanOrEqual(50);
      expect(page.seoDescription.length).toBeLessThanOrEqual(160);
    }
  });

  it('la ficha de inscripción va a la Academia con todo lo que esta exige', () => {
    const enrollment = siteForms(document).find((form) => form.destination === 'academy');
    expect(enrollment).toBeDefined();
    if (!enrollment) return;
    expect(enrollment.purpose).toBe('enrollment');
    expect(enrollment.consent).toBe('checkbox');
    for (const role of [...DESTINATION_INFO.academy.requiredRoles, 'emergencyContactName', 'emergencyContactPhone'] as const)
      expect(enrollment.fields.find((field) => field.role === role)?.required).toBe(true);
    expect(formProblems(enrollment, { hasAcademy: true })).toEqual([]);
    // Sin grupos reales en la academia no se pregunta por grupo (nunca uno inventado).
    expect(enrollment.fields.some((field) => field.role === 'group')).toBe(false);
  });

  it('el formulario de contacto queda en la bandeja del sitio', () => {
    const forms = siteForms(document);
    expect(forms.map((form) => form.destination).sort()).toEqual(['academy', 'inbox']);
  });

  it('con grupos activos en la academia, la ficha los ofrece tal cual (sin repetir)', () => {
    const withGroups = buildCrSite(IMAGES, { academyGroups: [' Pasarela inicial ', 'Pasarela avanzada', 'Pasarela inicial', ''] });
    const group = siteForms(withGroups.document)
      .find((form) => form.destination === 'academy')
      ?.fields.find((field) => field.role === 'group');
    expect(group?.kind).toBe('select');
    expect(group?.required).toBe(false);
    expect(group?.options).toEqual(['Aún no lo sé', 'Pasarela inicial', 'Pasarela avanzada']);
  });

  it('cada «Inscríbete» lleva a la ficha, en la página de la academia', () => {
    const academy = findPage(document, 'academia');
    const anchors = new Set(academy ? pageAnchors(academy).map((entry) => entry.anchor) : []);
    const homeHero = document.pages[0]?.blocks.find((block) => block.type === 'hero');
    const hrefs = [
      document.header.ctaHref,
      homeHero?.type === 'hero' ? homeHero.ctaHref : '',
      document.footer.columns.flatMap((column) => column.links).find((link) => link.label === 'Ficha de inscripción')?.href ?? '',
    ];
    for (const href of hrefs) {
      const target = parsePageLink(href);
      expect(target?.pageId).toBe('academia');
      expect(target?.anchor && anchors.has(target.anchor)).toBe(true);
    }
  });

  it('la convocatoria de Miss Temuco 2027 está a la vista y lleva a postular, sin inventar una fecha de cierre', () => {
    const pageants = findPage(document, 'certamenes');
    const [cover, call, steps] = pageants?.blocks ?? [];
    expect(cover?.type === 'hero' && cover.ctaHref).toBe(CR_CONTACT.missTemucoSite);
    expect(call).toMatchObject({ type: 'split', variant: 'poster', heading: 'Miss Temuco 2027', buttonHref: CR_CONTACT.missTemucoSite, imageUrl: IMAGES.star });
    expect(steps?.type === 'steps' && steps.intro).toContain('Miss Temuco 2027');

    // Desde Inicio, la portada y su acto llevan a esa sección, donde están los requisitos.
    const anchor = pageants && call && pageBlockAnchors(pageants).get(call.id);
    expect(anchor).toBeTruthy();
    const home = document.pages[0]?.blocks ?? [];
    const hero = home.find((block) => block.type === 'hero');
    const acts = home.find((block) => block.type === 'features' && block.variant === 'acts');
    for (const href of [
      hero?.type === 'hero' ? hero.secondaryHref : '',
      acts?.type === 'features' ? (acts.items.find((item) => item.title === 'Miss Temuco 2027')?.href ?? '') : '',
    ])
      expect(parsePageLink(href)).toMatchObject({ pageId: 'certamenes', anchor });

    // La convocatoria no publica su cierre: las únicas fechas son las del festival.
    expect(JSON.stringify(document)).not.toMatch(/hasta el \d|\bplazo\b|cierra el/i);
  });

  it('usa solo las imágenes subidas al sitio, cada una con su descripción', () => {
    const own = new Set(Object.values(IMAGES).filter((value) => typeof value === 'string'));
    const used = allBlocks(document).flatMap(blockImageUrls).filter(Boolean);
    expect(used.length).toBeGreaterThan(0);
    for (const url of used) expect(own.has(url)).toBe(true);
    for (const block of allBlocks(document))
      if (block.type === 'split') expect(Object.values(CR_ALTS)).toContain(block.alt);
  });

  it('las ilustraciones 3D se presentan como ilustraciones, nunca como fotos', () => {
    for (const slot of ['runway', 'runwaySide', 'star', 'crown', 'crownStage', 'petals'] as const) expect(CR_ALTS[slot]).toMatch(/^Ilustración /);
    for (const slot of ['director', 'directorClose', 'winnerTemuco', 'winnerLoncoche'] as const) expect(CR_ALTS[slot]).not.toMatch(/ilustración/i);
  });

  it('cada persona aparece solo en su foto: la de una reina nunca ilustra a otra', () => {
    const people = [
      ['Krishna Sandoval', IMAGES.winnerTemuco],
      ['Victoria Jiménez', IMAGES.winnerLoncoche],
      ['Carolina Riffo', IMAGES.director],
    ] as const;
    const pairs = allBlocks(document).flatMap((block): Array<[string, string]> => {
      if (block.type === 'team') return block.items.map((member) => [member.name, member.photoUrl]);
      if (block.type === 'quote') return [[block.author, block.photoUrl]];
      if (block.type === 'hero') return block.images.map((image) => [image.caption, image.url]);
      return [];
    });
    expect(pairs.length).toBeGreaterThanOrEqual(6);
    for (const pair of pairs) expect(people).toContainEqual(pair);
  });

  it('no habla de auspicios: ni secciones, ni botones, ni textos', () => {
    expect(JSON.stringify(document).toLowerCase()).not.toMatch(/auspic/);
  });

  it('«En la prensa» enlaza cada nota publicada, con su medio y fecha', () => {
    const press = allBlocks(document).find((block) => block.id === 'inicio-prensa');
    expect(press?.type).toBe('features');
    if (press?.type !== 'features') return;
    expect(press.items.map((item) => item.href)).toEqual(CR_PRESS.map((note) => note.href));
    for (const item of press.items) {
      expect(new URL(item.href).protocol).toBe('https:');
      expect(item.text).toMatch(/ · \d{1,2} de [a-z]+ de 20\d\d/);
    }
  });

  it('la portada «Gala» dice quién es y qué hace en su primer texto', () => {
    const hero = document.pages[0]?.blocks.find((block) => block.type === 'hero');
    expect(hero?.type).toBe('hero');
    if (hero?.type !== 'hero') return;
    expect(hero.variant).toBe('gala');
    expect(hero.eyebrow).toContain('CR Producciones');
    expect(hero.subtitle).toMatch(/^CR Producciones es academia de modelaje y productora de /);
  });

  it('cada página abre con su propia portada, con un solo título principal', () => {
    const heroes = document.pages.map((page) => page.blocks[0]);
    expect(heroes.every((block) => block?.type === 'hero')).toBe(true);
    const titles = heroes.map((block) => (block?.type === 'hero' ? block.title : ''));
    expect(new Set(titles).size).toBe(document.pages.length);
  });

  it('la historia de la fiesta va en orden y termina hoy, con quienes la organizan', () => {
    const history = allBlocks(document).find((block) => block.id === 'certamenes-historia');
    expect(history?.type).toBe('timeline');
    if (history?.type !== 'timeline') return;
    const years = history.items.map((item) => Number(/\d{4}/.exec(item.date)?.[0] ?? (item.date === 'Años 50' ? 1950 : 2026)));
    expect(years).toEqual([...years].sort((a, b) => a - b));
    expect(history.items.at(-1)?.date).toBe('Hoy');
    expect(history.items.at(-1)?.text).toContain('Ilustre Municipalidad de Temuco');
  });

  it('la cinta de titulares solo cuenta hechos publicados, cada uno corto para leerse al pasar', () => {
    const ticker = allBlocks(document).find((block) => block.id === 'inicio-titulares');
    expect(ticker?.type).toBe('marquee');
    if (ticker?.type !== 'marquee') return;
    expect(ticker.items.length).toBeGreaterThanOrEqual(4);
    for (const item of ticker.items) expect(item.text.length).toBeLessThanOrEqual(60);
    expect(ticker.items.map((item) => item.text).join(' ')).toContain('Mejor Directora');
  });

  it('la cita de prensa va palabra por palabra, con quién la dijo y dónde', () => {
    const quotes = allBlocks(document).filter((block) => block.type === 'quote');
    expect(quotes).toHaveLength(2);
    for (const quote of quotes) expect(quote).toMatchObject({ ...CR_QUOTE, photoUrl: IMAGES.winnerTemuco });
    expect(CR_PRESS[0]?.source).toContain('10 de mayo de 2026');
  });

  it('las fotos propias forman su galería, con su descripción; sin fotos no hay galería', () => {
    expect(allBlocks(document).some((block) => block.type === 'gallery' && block.id === 'inicio-momentos')).toBe(false);
    const photos = [
      { url: `${FOLDER}/momento-1.jpg`, alt: 'Alumnas en una clase de pasarela de la academia', caption: 'Academia 2026' },
      { url: `${FOLDER}/momento-2.jpg`, alt: 'Candidatas en la gala final', caption: '' },
    ];
    const withPhotos = buildCrSite({ ...IMAGES, photos });
    const gallery = allBlocks(withPhotos.document).find((block) => block.id === 'inicio-momentos');
    expect(gallery?.type === 'gallery' && gallery.images).toEqual(photos);
    const report = evaluateReadiness({
      kind: 'CORPORATE',
      mode: 'GUIDED',
      seoTitle: CR_SITE.seoTitle,
      seoDescription: CR_SITE.seoDescription,
      logoUrl: IMAGES.logo,
      theme: withPhotos.theme,
      document: withPhotos.document,
      features: { hasWebSites: true, hasAcademy: true },
    });
    expect(report.score).toBe(100);
  });

  it('fotos.json: cada foto con su descripción, solo nombres de archivo y sin repetir', () => {
    expect(parsePhotoManifest([{ archivo: 'clase.jpg', descripcion: 'Alumnas en una clase de pasarela' }])).toEqual([
      { archivo: 'clase.jpg', descripcion: 'Alumnas en una clase de pasarela', pie: '' },
    ]);
    expect(() => parsePhotoManifest([{ archivo: 'clase.jpg', descripcion: '' }])).toThrow(/describe qué muestra/);
    expect(() => parsePhotoManifest([{ archivo: '../.env', descripcion: 'Alumnas en una clase de pasarela' }])).toThrow(/solo el nombre/);
    expect(() => parsePhotoManifest([{ archivo: 'sub/clase.jpg', descripcion: 'Alumnas en una clase de pasarela' }])).toThrow(/solo el nombre/);
    expect(() =>
      parsePhotoManifest([
        { archivo: 'A.jpg', descripcion: 'Alumnas en una clase de pasarela' },
        { archivo: 'a.jpg', descripcion: 'Otra foto de la misma clase' },
      ]),
    ).toThrow(/repetido/);
    expect(() => parsePhotoManifest([])).toThrow(/ninguna foto/);
  });

  it('las ilustraciones y el afiche viajan con el código, livianos y con una ruta que el sitio acepta', async () => {
    for (const name of Object.keys(CR_ART) as Array<keyof typeof CR_ART>) {
      const image = await artwork(name);
      expect(isPlatformImage(image.url ?? '')).toBe(true);
      expect(sniffImageType(new Uint8Array(image.bytes))).toBe('image/jpeg');
      expect(image.bytes.byteLength).toBeLessThan(330 * 1024);
      if (name === 'share') expect([image.width, image.height]).toEqual([1200, 630]);
      else expect(image.width).toBeGreaterThanOrEqual(1200);
    }
  });

  it('sin textos de ejemplo', () => {
    expect(allBlocks(document).flatMap(blockTexts).filter(isSampleText)).toEqual([]);
  });
});
