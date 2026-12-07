import { parsePhotoManifest } from '../scripts/lib/cr-producciones-fotos';
import { buildCrSite, CR_ALTS, CR_PRESS, CR_QUOTE, CR_SITE, CR_THEME, type CrImages } from '../scripts/lib/cr-producciones-sitio';
import { blockImageUrls, blockTexts } from '@/lib/web-sites/blocks';
import { DESTINATION_INFO, formProblems } from '@/lib/web-sites/forms';
import { evaluateReadiness } from '@/lib/web-sites/readiness';
import { allBlocks, findPage, pageAnchors, parsePageLink } from '@/lib/web-sites/site';
import { siteForms } from '@/lib/web-sites/site-forms';
import { isSampleText } from '@/lib/web-sites/templates';
import { themeProblems } from '@/lib/web-sites/theme';

const FOLDER = 'https://ejemplo.public.blob.vercel-storage.com/web-sites/empresa/sitio';
const IMAGES: CrImages = {
  logo: `${FOLDER}/logo.png`,
  logoBadge: `${FOLDER}/logo-circulo.png`,
  director: `${FOLDER}/directora.jpg`,
  directorClose: `${FOLDER}/directora-cerca.jpg`,
  winnerTemuco: `${FOLDER}/miss-temuco.jpg`,
  winnerLoncoche: `${FOLDER}/miss-loncoche.jpg`,
  missUniverse: `${FOLDER}/miss-universe-temuco.jpg`,
  spring: `${FOLDER}/fiesta-primavera.jpg`,
  logoTile: `${FOLDER}/logo-cuadrado.jpg`,
  springWide: `${FOLDER}/fiesta-primavera-ancho.jpg`,
  photos: [],
  sponsors: [
    { url: `${FOLDER}/auspiciador-1.png`, name: 'Infame Restobar' },
    { url: `${FOLDER}/auspiciador-2.png`, name: 'Deja Vu' },
  ],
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

  it('negro cálido y oro, con colores legibles', () => {
    expect(theme).toBe(CR_THEME);
    expect(theme.primary).toBe('#17130d');
    expect(themeProblems(theme)).toEqual([]);
  });

  it('con todo el movimiento del motor: cascada, títulos por palabra, brillo, cifras que cuentan y progreso', () => {
    expect(theme).toMatchObject({ cascade: true, titleEffect: 'words', hoverEffect: 'glow', counters: true, scrollProgress: true, pageTransitions: true });
    const reveals = allBlocks(document).map((block) => block.style?.reveal).filter(Boolean);
    expect(new Set(reveals).size).toBeGreaterThanOrEqual(3);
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

  it('usa solo las imágenes subidas al sitio, cada una con su descripción', () => {
    const own = new Set([...Object.values(IMAGES).filter((value) => typeof value === 'string'), ...IMAGES.sponsors.map((sponsor) => sponsor.url)]);
    const used = allBlocks(document).flatMap(blockImageUrls).filter(Boolean);
    expect(used.length).toBeGreaterThan(0);
    for (const url of used) expect(own.has(url)).toBe(true);
    for (const block of allBlocks(document))
      if (block.type === 'split') expect(Object.values(CR_ALTS)).toContain(block.alt);
  });

  it('los auspiciadores van con su nombre; sin logos no hay sección vacía', () => {
    const logos = allBlocks(document).find((block) => block.id.endsWith('-auspiciadores'));
    expect(logos?.type === 'logos' && logos.items.map((item) => item.alt)).toEqual(['Infame Restobar', 'Deja Vu']);
    const withoutSponsors = buildCrSite({ ...IMAGES, sponsors: [] });
    expect(allBlocks(withoutSponsors.document).some((block) => block.type === 'logos')).toBe(false);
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

  it('la portada es una vitrina de canal: dice quién es y cada diapositiva lleva foto, descripción, titular y destino', () => {
    const hero = document.pages[0]?.blocks.find((block) => block.type === 'hero');
    expect(hero?.type).toBe('hero');
    if (hero?.type !== 'hero') return;
    expect(hero.variant).toBe('showcase');
    expect(hero.eyebrow).toContain('CR Producciones');
    expect(hero.subtitle).toMatch(/^CR Producciones /);
    expect(hero.imageUrl).toBe(IMAGES.director);
    expect(hero.images.map((image) => image.url)).toEqual([IMAGES.winnerTemuco, IMAGES.winnerLoncoche, IMAGES.springWide]);
    for (const slide of hero.images) {
      expect(Object.values(CR_ALTS)).toContain(slide.alt);
      expect(slide.caption.length).toBeGreaterThan(10);
      expect(slide.buttonLabel && slide.href).toBeTruthy();
    }
    // Ninguna sección de la portada anima su entrada sobre las diapositivas (ya se funden solas).
    expect(hero.style.reveal).toBe('none');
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
    const quote = allBlocks(document).find((block) => block.type === 'testimonials');
    expect(quote?.type === 'testimonials' && quote.items).toEqual([{ ...CR_QUOTE, photoUrl: IMAGES.winnerTemuco, rating: 0 }]);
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

  it('sin textos de ejemplo', () => {
    expect(allBlocks(document).flatMap(blockTexts).filter(isSampleText)).toEqual([]);
  });
});
