import { renderToStaticMarkup } from 'react-dom/server';
import { CandidateApplicationForm, shortFileName } from '@/components/public/pageant/CandidateApplicationForm';
import { PageantPage } from '@/components/public/pageant/PageantPage';
import { PAGEANT_CONVOCATORIA_STYLES } from '@/components/public/pageant/styles-convocatoria';
import { formatCurrency } from '@/lib/chile/tax';
import { buildPageantView } from '@/lib/events/pageant-site';
import type { PublicPageantSite } from '@/modules/projects/services/public-site.service';
import {
  closingLine,
  conditionList,
  contactPhrase,
  convocatoriaFaq,
  convocatoriaQuestion,
  convocatoriaState,
  convocatoriaSteps,
  coverHelp,
  eligibilitySentence,
  isAlreadySaid,
  joinSpanish,
  preparationList,
  requirementSummary,
  storyHeading,
} from '@/lib/events/pageant-convocatoria';
import { CONVOCATORIA_SECTION_ORDER, convocatoriaOrder, PAGEANT_SECTIONS, type LayoutItem } from '@/lib/events/pageant-layout';
import type { RegistrationRequirements } from '@/lib/events/registration-requirements';
import { pageantSiteDesignSchema, resolvePageantDesignLayout } from '@/lib/events/pageant-site-design';
import { baseSite } from '../scripts/responsive/fixtures';

const NOW = new Date('2026-12-26T12:00:00Z');

/** Las condiciones publicadas por Miss Temuco 2027: 18+, chilena, oriunda o residente de Temuco y foto. */
const REQUIREMENTS: RegistrationRequirements = {
  minAge: 18,
  chileanNationality: true,
  originComuna: 'Temuco',
  instagram: false,
  photo: true,
  fullProfile: false,
  minHeightCm: null,
  participationComunas: [],
};
const OPEN: RegistrationRequirements = { ...REQUIREMENTS, chileanNationality: false, originComuna: null, photo: false };

describe('textos de la convocatoria', () => {
  it('nombra cada condición publicada y ninguna que no exista', () => {
    expect(requirementSummary(REQUIREMENTS)).toEqual(['Desde los 18 años', 'Chilena', 'Oriunda o residente de Temuco']);
    expect(eligibilitySentence(REQUIREMENTS)).toBe('Puedes postular si eres chilena, tienes 18 años o más y eres oriunda o residente de Temuco.');
    expect(requirementSummary(OPEN)).toEqual(['Desde los 18 años']);
    expect(eligibilitySentence(OPEN)).toBe('Puedes postular si tienes 18 años o más.');
  });

  it('«oriunda o residente» es una sola condición: basta con una de las dos', () => {
    const conditions = conditionList(REQUIREMENTS);
    expect(conditions.map((c) => c.title)).toEqual(['Ser chilena', 'Tener 18 años o más', 'Ser oriunda o residente de Temuco']);
    expect(conditions[2].detail).toBe('Basta con una de las dos.');
  });

  it('pide tener a mano solo lo que el formulario pide', () => {
    expect(preparationList(REQUIREMENTS)[0]).toEqual({ title: 'Una foto tuya de frente', detail: 'Clara y con buena luz. JPG, PNG o WebP, de hasta 5 MB.' });
    expect(preparationList(OPEN).map((i) => i.title)).not.toContain('Una foto tuya de frente');
    expect(coverHelp(REQUIREMENTS)).toBe('Ten a mano una foto de frente y tu RUT.');
    expect(coverHelp(OPEN)).toBe('Ten a mano tu RUT.');
  });

  it('los pasos no prometen fechas ni confunden recibir con preseleccionar', () => {
    const steps = convocatoriaSteps(REQUIREMENTS);
    expect(steps.map((s) => s.title)).toEqual(['Envía tu postulación', 'Guarda tu folio', 'Espera el resultado']);
    expect(steps[0].detail).toBe('Tus datos, una foto de frente y por qué quieres representar a Temuco.');
    expect(steps[2].detail).toContain('no significa quedar preseleccionada');
    expect(JSON.stringify(steps)).not.toMatch(/\d{4}|días|correo de confirmación/i);
  });

  it('las preguntas salen de los requisitos y del contacto publicado', () => {
    const faq = convocatoriaFaq(REQUIREMENTS, { whatsapp: true, email: 'hola@ejemplo.cl' });
    expect(faq.map((f) => f.q)).toEqual([
      '¿Puedo postular si soy oriunda de Temuco y vivo fuera?',
      '¿Qué foto sirve?',
      '¿Puedo postular sin Instagram?',
      '¿Qué pasa después de enviar?',
      '¿Cómo me avisarán el resultado?',
    ]);
    expect(faq[2].a).toContain('Sí');
    expect(faq[3].a).toContain('escríbenos por WhatsApp o a hola@ejemplo.cl');
    expect(faq[3].a).toContain('sin mandar tu RUT ni tus fotos');
    const open = convocatoriaFaq({ ...OPEN, instagram: true }, { whatsapp: false, email: null });
    expect(open.map((f) => f.q)).not.toContain('¿Qué foto sirve?');
    expect(open.find((f) => f.q.includes('Instagram'))?.a).toContain('No:');
    expect(open[open.length - 2].a).toContain('contacta a la organización');
  });

  it('dice la pregunta, el título y el cierre con la comuna del certamen, o sin ella', () => {
    expect(convocatoriaQuestion('Temuco')).toBe('¿Te imaginas representando a Temuco?');
    expect(convocatoriaQuestion(null)).toBe('¿Te imaginas siendo candidata?');
    expect(storyHeading('Temuco', 'Miss Temuco')).toEqual({ lead: 'Tu historia', accent: 'representa a Temuco' });
    expect(closingLine('open', null, 'Miss Sur')).toBe('Postula a Miss Sur.');
    expect(closingLine('open', 'Temuco', 'Miss Temuco')).toBe('Tu historia representa a Temuco.');
    // Cerradas o por abrir: el cierre no invita a postular.
    expect(closingLine('closed', null, 'Miss Sur')).toBe('Gracias por tu interés en Miss Sur.');
    expect(closingLine('finished', 'Temuco', 'Miss Temuco')).toBe('Gracias por tu interés en Miss Temuco.');
    expect(closingLine('soon', null, 'Miss Sur')).toBe('Miss Sur abre pronto sus postulaciones.');
    expect(contactPhrase({ whatsapp: false, email: 'a@b.cl' })).toBe('escríbenos a a@b.cl');
    expect(joinSpanish(['a'])).toBe('a');
    expect(joinSpanish(['a', 'b', 'c'])).toBe('a, b y c');
  });

  it('detecta lo que ya se dijo, sin importar tildes ni mayúsculas', () => {
    const bio = 'Directora de Miss Temuco y CEO de CR Producciones, reconocida como Mejor Directora.';
    expect(isAlreadySaid('CEO-CR Producciones', bio)).toBe(true);
    expect(isAlreadySaid('Mejor directora', bio)).toBe(true);
    expect(isAlreadySaid('Coreógrafa', bio)).toBe(false);
    expect(isAlreadySaid('', bio)).toBe(false);
  });
});

describe('estado de la convocatoria', () => {
  const base = { registrationOpen: false, notice: null, hasResults: false, galaDate: null } as const;

  it('abierta manda; si no, finalizado, próximamente o cerrada', () => {
    expect(convocatoriaState({ ...base, registrationOpen: true, galaDate: '2020-01-01T00:00:00Z' }, NOW)).toBe('open');
    expect(convocatoriaState({ ...base, notice: 'soon' }, NOW)).toBe('soon');
    expect(convocatoriaState({ ...base, notice: 'closed' }, NOW)).toBe('closed');
    expect(convocatoriaState({ ...base, hasResults: true }, NOW)).toBe('finished');
    expect(convocatoriaState({ ...base, galaDate: '2026-12-01T00:00:00Z', notice: 'closed' }, NOW)).toBe('finished');
    expect(convocatoriaState(base, NOW)).toBe('closed');
  });
});

describe('opción «Convocatoria»', () => {
  it('un sitio sin la opción, o con una desconocida, sigue mostrando el certamen', () => {
    for (const options of [undefined, {}, { focus: 'otra', coverFocus: 'abajo' }]) {
      expect(pageantSiteDesignSchema.parse({ options }).options).toMatchObject({ focus: 'certamen', coverFocus: 'top' });
    }
    expect(pageantSiteDesignSchema.parse({ options: { focus: 'convocatoria', coverFocus: 'left' } }).options).toMatchObject({ focus: 'convocatoria', coverFocus: 'left' });
  });
});

describe('orden de la convocatoria', () => {
  const factory: LayoutItem[] = PAGEANT_SECTIONS.map((id) => ({ kind: 'section', id }));
  const keys = (items: LayoutItem[]) => items.map((item) => item.id);

  it('ordena las secciones de fábrica sin perder ninguna y cada bloque sigue a la suya', () => {
    expect([...CONVOCATORIA_SECTION_ORDER].sort()).toEqual([...PAGEANT_SECTIONS].sort());
    const withBlocks: LayoutItem[] = [{ kind: 'block', id: 'antes' }, ...factory.slice(0, 3), { kind: 'block', id: 'relato' }, ...factory.slice(3)];
    const ordered = keys(convocatoriaOrder(withBlocks));
    expect(ordered).toHaveLength(PAGEANT_SECTIONS.length + 2);
    expect(ordered.slice(0, 6)).toEqual(['antes', 'inicio', 'resultados', 'certamen', 'relato', 'camino']);
    expect(ordered.indexOf('postula')).toBeLessThan(ordered.indexOf('preguntas'));
    expect(ordered.indexOf('director')).toBeLessThan(ordered.indexOf('postula'));
  });

  it('respeta el orden que la persona ya cambió', () => {
    const moved: LayoutItem[] = [factory[0]!, factory[5]!, factory[2]!];
    expect(keys(convocatoriaOrder(moved))).toEqual(['inicio', 'postula', 'certamen']);
  });

  it('solo se aplica con la prioridad «Convocatoria»', () => {
    const design = pageantSiteDesignSchema.parse({ options: { focus: 'convocatoria' } });
    expect(keys(resolvePageantDesignLayout(design).items).slice(0, 3)).toEqual(['inicio', 'resultados', 'certamen']);
    expect(keys(resolvePageantDesignLayout(pageantSiteDesignSchema.parse({})).items)).toEqual([...PAGEANT_SECTIONS]);
  });
});

const TOKEN = 'a'.repeat(32);

/** Miss Temuco 2027 en la página de convocatoria, con el estilo «Festival» y su evento anfitrión. */
function missTemuco(overrides: Partial<PublicPageantSite> = {}): PublicPageantSite {
  const registration = baseSite().registration!;
  return baseSite({
    name: 'Miss Temuco 2027',
    slug: 'miss-temuco-2027',
    organizer: 'CR Producciones',
    galaDate: null,
    venueName: null,
    venueAddress: null,
    tickets: null,
    voting: null,
    candidates: [],
    sponsorsByTier: [],
    packages: [],
    pastWinners: [],
    voteRanking: [],
    sponsorLeadForm: false,
    creative: pageantSiteDesignSchema.parse({
      options: { focus: 'convocatoria', look: 'festival', motion: 'show', whatsappFloat: true, ribbon: true },
      hostEvent: { name: 'Primer Festival Temuco 2027', startsOn: '2027-02-05', endsOn: '2027-02-06', venue: 'Estadio Germán Becker', href: 'https://festival.test', instagram: '' },
    }),
    registration: { ...registration, token: TOKEN, href: `/register/candidate/${TOKEN}`, closesAt: null, maxCandidates: null, benefits: [], classesNote: null, requirements: REQUIREMENTS },
    ...overrides,
  });
}

function render(site: PublicPageantSite): string {
  return renderToStaticMarkup(<PageantPage site={site} view={buildPageantView(site, NOW, 'https://ejemplo.cl', formatCurrency)} />);
}

describe('página de convocatoria', () => {
  const html = render(missTemuco());

  it('sigue el recorrido pedido y tiene un solo título', () => {
    expect(html).toContain('data-focus="convocatoria"');
    const order = ['inicio', 'requisitos', 'certamen', 'proceso', 'director', 'postula', 'preguntas', 'gala'].map((id) => html.indexOf(`id="${id}"`));
    expect(order.every((position) => position >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it('dice qué se necesita y lleva al formulario en un toque, sin piezas que lo tapen', () => {
    expect(html).toContain('Puedes postular si eres chilena, tienes 18 años o más y eres oriunda o residente de Temuco.');
    expect(html).toMatch(/href="#postula"[^>]*>(<span>)?Quiero postular/);
    expect(html).not.toContain('data-show');
    expect(html).not.toContain('class="pgs-wa-float"');
    expect(html).not.toContain('class="pgs-ribbon');
    expect(html).toContain(`href="/politica-privacidad?certamen=${TOKEN}"`);
    expect(html).toContain('Son las fechas del festival, no el cierre de las postulaciones.');
  });

  it('el enfoque «El certamen» no cambia', () => {
    const classic = render(baseSite());
    expect(classic).not.toContain('data-focus=');
    expect(classic).not.toContain('pgs-conv-');
  });

  it('el estado de las postulaciones no lo tapa un encabezado propio', () => {
    const base = missTemuco();
    const custom = render({ ...base, creative: pageantSiteDesignSchema.parse({ ...base.creative, sections: { inicio: { kicker: 'Temporada de estreno', title: 'Ven a brillar' } } }) });
    expect(custom).toContain('Postulaciones abiertas');
    expect(custom).toContain('Temporada de estreno');
    expect(custom).toContain('Ven a brillar');
    expect(html).not.toContain('data-pageant-item="inicio.kicker"');
  });

  it('el pie no repite el nombre que ya dice el logo', () => {
    const base = missTemuco();
    const footer = (title: string) => render({ ...base, creative: pageantSiteDesignSchema.parse({ ...base.creative, footer: { title } }) });
    expect(footer('Miss Temuco 2027')).toContain('class="pgs-conv-closing-line">Tu historia representa a Temuco.');
    expect(footer('Nos vemos en la gala')).toContain('class="pgs-conv-closing-line">Nos vemos en la gala');
  });

  it('cerrada, lo dice y no muestra el formulario', () => {
    const closed = render(missTemuco({ registration: null, registrationNotice: { state: 'closed', opensAtLabel: null } }));
    expect(closed).toContain('Las postulaciones ya cerraron');
    expect(closed).not.toContain('insc-fullName');
    expect(closed).toContain('Gracias por tu interés en Miss Temuco 2027.');
    expect(closed).not.toContain('Postula a Miss Temuco');
  });

  it('su hoja no usa efectos que hagan tiritar la página ni letra menor a 11 px', () => {
    expect(PAGEANT_CONVOCATORIA_STYLES).not.toMatch(/blur\(|drop-shadow|mix-blend-mode|animation:(?! none)/);
    for (const [, rem] of PAGEANT_CONVOCATORIA_STYLES.matchAll(/font-size:\s*([\d.]+)rem/g)) expect(Number(rem) * 16).toBeGreaterThanOrEqual(11);
  });
});

describe('formulario de la convocatoria', () => {
  const html = renderToStaticMarkup(<CandidateApplicationForm variant="convocatoria" token={TOKEN} requirements={REQUIREMENTS} privacyHref="/politica-privacidad" />);

  it('agrupa en tres pasos y pide solo lo publicado', () => {
    for (const legend of ['Tus datos', 'Tu presentación', 'Revisa y envía']) expect(html).toContain(`<legend>${legend}</legend>`);
    expect(html).toContain('Instagram (opcional)');
    expect(html).toContain('Desde los 18 años.');
    expect(html).toMatch(/id="insc-age"[^>]*min="18"|min="18"[^>]*id="insc-age"/);
    expect(html).toContain('Elegir foto');
    expect(html).toContain('De frente y con buena luz. JPG, PNG o WebP, hasta 5 MB.');
    expect(html).toContain('Cuéntanos qué te une a Temuco y por qué te gustaría representarla.');
    expect(html).toContain('Enviar mi postulación');
    expect(html).not.toContain('Requisitos para postular');
    expect(html).not.toContain('checked=""');
  });

  it('acorta un nombre de archivo largo sin perder la extensión', () => {
    expect(shortFileName('foto.jpg')).toBe('foto.jpg');
    const short = shortFileName('IMG_2026_12_24_fotografia_de_postulacion_final.jpeg');
    expect(short.length).toBeLessThanOrEqual(28);
    expect(short).toMatch(/^IMG_2026.*….*\.jpeg$/);
  });
});
