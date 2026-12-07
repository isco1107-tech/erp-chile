import { formFieldSchema, normalizeFormFields, type FormField } from '../../src/lib/web-sites/forms';
import { pageBlockAnchors, pageLink, pageSchema, siteDocumentSchema, type SiteDocument } from '../../src/lib/web-sites/site';
import { themeSchema, type WebSiteTheme } from '../../src/lib/web-sites/theme';
import { whatsappHref } from '../../src/lib/web-sites/urls';

/**
 * Sitio web de CR Producciones (academia de modelaje y productora de
 * certámenes y eventos), armado con el módulo «Sitios web» de Aether. Lo crea
 * `scripts/crear-sitio-cr-producciones.ts`. Puro: sin base de datos ni
 * almacenamiento, así la prueba lo valida con los mismos esquemas y la misma
 * lista «qué le falta» que usa el panel al publicar.
 *
 * Solo cuenta hechos publicados por la propia productora (nunca un dato
 * inventado), revisados el 6 de diciembre de 2026:
 * - missuniversotemuco.com (micrositio del certamen, hecho con Aether):
 *   descripción de Miss Universo Temuco/Loncoche/Pucón, requisitos y proceso
 *   de postulación, ganadoras 2026 (Krishna Sandoval, Miss Universo Temuco;
 *   Victoria Jiménez, Miss Universo Loncoche), la directora Carolina Riffo
 *   («CEO-CR Producciones», «Mejor Directora Miss Universe Chile 2026»),
 *   WhatsApp +56 9 8990 1046 e Instagram @missuniversetemuco.
 * - fiestaprimaveraverano.online (micrositio de la fiesta): CR Producciones,
 *   la Ilustre Municipalidad de Temuco y los locales de avenida Alemania
 *   recuperan la Fiesta de la Primavera; Instagram @fiestaprimaveratco.
 * - crproducciones.online (sitio de la academia): clases de pasarela,
 *   WhatsApp +56 9 6593 1533.
 * - Instagram @cr.producciones.modelaje.
 * - Prensa (`CR_PRESS`, leída el 6 de diciembre de 2026): Araucanía Diario y
 *   El diario de la Araucanía (26 de abril de 2025) presentan a Carolina Riffo
 *   como directora de Miss Universe Temuco, con su gala final el 28 de abril
 *   de 2025 en el Teatro Municipal; El Austral (10 de mayo de 2026) entrevista
 *   a Krishna Sandoval, que dice «Carolina Riffo nos ha ayudado mucho»
 *   (`CR_QUOTE`); Mega y Tiempo21 cubren las coronaciones 2026 y las 13
 *   finalistas nacionales. Ninguna nota nombra a «CR Producciones».
 *
 * Lo que no está publicado (lugar y horario de las clases, valores, edades,
 * fechas de las próximas galas) NO se escribe: se responde por WhatsApp o al
 * confirmar la inscripción.
 */

export const CR_SITE = {
  name: 'CR Producciones',
  seoTitle: 'CR Producciones · Academia de modelaje y certámenes',
  seoDescription:
    'Academia de modelaje y productora de Miss Universo Temuco/Loncoche/Pucón y la Fiesta de Primavera·Verano Temuco. Inscríbete en línea.',
} as const;

/** Contactos publicados por la productora. */
export const CR_CONTACT = {
  /** WhatsApp de la academia y de CR Producciones (crproducciones.online). */
  academyPhone: '+56 9 6593 1533',
  /** WhatsApp de Miss Universo Temuco/Loncoche/Pucón (missuniversotemuco.com). */
  pageantPhone: '+56 9 8990 1046',
  instagram: 'https://www.instagram.com/cr.producciones.modelaje/',
  missUniverseSite: 'https://missuniversotemuco.com/',
  missUniverseInstagram: 'https://www.instagram.com/missuniversetemuco/',
  springSite: 'https://fiestaprimaveraverano.online/',
  springInstagram: 'https://www.instagram.com/fiestaprimaveratco/',
} as const;

/** Notas de prensa sobre la productora, su directora y sus reinas, con su titular, medio y fecha tal como se publicaron. */
export const CR_PRESS = [
  {
    title: '«Llegar hoy al Miss Universo Chile es cumplir un sueño»',
    source: 'El Austral de La Araucanía · 10 de mayo de 2026 · Entrevista a Krishna Sandoval',
    href: 'https://www.litoralpress.cl/SimbiuPDF/2026/05/10/6643596.pdf',
  },
  {
    title: 'Últimas entradas a la venta para la gran final de Miss Universe Temuco',
    source: 'Araucanía Diario · 26 de abril de 2025 · Habla Carolina Riffo, directora del certamen',
    href: 'https://araucaniadiario.cl/contenido/28531/ultimas-entradas-a-la-venta-para-la-gran-final-de-miss-universe-temuco',
  },
  {
    title: 'De Perquenco al mundo: Krishna Sandoval, la nueva Miss Universo Temuco 2026',
    source: 'Mega · 3 de mayo de 2026',
    href: 'https://www.mega.cl/programas/miss-universo-chile/noticias/214649-miss-krishna-sandoval-temuco-miss-universo-chile-2026.html',
  },
  {
    title: 'Krishna Sandoval es coronada Miss Universo Temuco 2026',
    source: 'Tiempo21 · 4 de mayo de 2026',
    href: 'https://www.tiempo21.cl/krishna-sandoval-es-coronada-miss-universo-temuco-2026/',
  },
  {
    title: 'Bailarina de ballet clásico: Victoria Jiménez es la nueva Miss Universo Loncoche',
    source: 'Mega · 3 de mayo de 2026',
    href: 'https://www.mega.cl/programas/miss-universo-chile/noticias/214646-miss-temuco-victoria-jimenez-fotos-instagram-miss-universo-chile-2026.html',
  },
  {
    title: 'Conoce a las 13 candidatas del Miss Universo Chile 2026',
    source: 'Mega · 2 de agosto de 2026 · Krishna Sandoval y Victoria Jiménez, entre las 13 finalistas',
    href: 'https://www.mega.cl/programas/miss-universo-chile/noticias/218372-miss-universo-chile-2026-finalistas-todas-las-candidatas.html',
  },
] as const;

/** Las imágenes del sitio, ya subidas a la biblioteca del sitio (`web-sites/{companyId}/{siteId}/…`). */
export interface CrImages {
  /** Logo dorado sin fondo (encabezado y pie oscuros). */
  logo: string;
  /** Logo dorado sobre un círculo negro: se lee sobre fondos claros (y es el ícono de la pestaña). */
  logoBadge: string;
  /** Carolina Riffo con el reconocimiento a la Mejor Directora, en 4:3 (portada). */
  director: string;
  /** La misma foto, un plano más cerca (página «Nosotros»). */
  directorClose: string;
  /** Krishna Sandoval, Miss Universo Temuco 2026. */
  winnerTemuco: string;
  /** Victoria Jiménez, Miss Universo Loncoche 2026. */
  winnerLoncoche: string;
  /** Logo de Miss Universe Temuco sobre negro, en 4:3. */
  missUniverse: string;
  /** Afiche de la Fiesta de Primavera·Verano Temuco, en 4:3. */
  spring: string;
  /** El logo de CR Producciones centrado sobre negro cálido, cuadrado (logo en un cuadro). */
  logoTile: string;
  /** El afiche de la Fiesta de Primavera·Verano en 16:9, con el resto relleno de la misma imagen desenfocada (diapositiva de la «Vitrina»). */
  springWide: string;
  /**
   * Logo de la Ilustre Municipalidad de Temuco, que organiza la Fiesta de
   * Primavera·Verano junto a CR Producciones (así aparece en el pie de
   * fiestaprimaveraverano.online). Sin él, la sección «Organizan» no aparece.
   */
  municipality?: string;
  /** Auspiciadores de la Fiesta de la Primavera, con el nombre que publicó la productora. Sin logos no hay sección. */
  sponsors: Array<{ url: string; name: string }>;
  /**
   * Fotos propias de la productora (de su Instagram, por ejemplo) que se suman
   * con `--fotos`, cada una con la descripción que escribió quien las eligió.
   * Sin fotos no hay galería.
   */
  photos: ReadonlyArray<{ url: string; alt: string; caption: string }>;
}

/** Krishna Sandoval en El Austral de La Araucanía (10 de mayo de 2026, p. 7), palabra por palabra. */
export const CR_QUOTE = {
  quote: 'Sigo con clases de pasarela, por ejemplo. Carolina Riffo nos ha ayudado mucho.',
  author: 'Krishna Sandoval',
  role: 'Miss Universo Temuco 2026 · El Austral, 10 de mayo de 2026',
} as const;

export const CR_ALTS: Record<Exclude<keyof CrImages, 'sponsors' | 'photos' | 'municipality'>, string> = {
  logo: 'CR Producciones',
  logoBadge: 'CR Producciones',
  director: 'Carolina Riffo, directora de CR Producciones, con el reconocimiento a la Mejor Directora en el escenario de Miss Universe Chile 2026',
  directorClose: 'Carolina Riffo sostiene el reconocimiento a la Mejor Directora de Miss Universe Chile 2026',
  winnerTemuco: 'Krishna Sandoval, Miss Universo Temuco 2026',
  winnerLoncoche: 'Victoria Jiménez, Miss Universo Loncoche 2026',
  missUniverse: 'Logo de Miss Universe Temuco',
  spring: 'Logo de la Fiesta de Primavera·Verano Temuco',
  logoTile: 'Logo de CR Producciones',
  springWide: 'Logo de la Fiesta de Primavera·Verano Temuco',
};

/** Negro cálido y oro del logo de CR Producciones. El fondo «oscuro» de fábrica es azul marino: las franjas oscuras usan el principal. */
export const CR_THEME: WebSiteTheme = themeSchema.parse({
  primary: '#17130d',
  accent: '#9a7424',
  background: '#fdfbf6',
  text: '#1d1810',
  font: 'raleway',
  headingFont: 'playfair',
  radius: 'none',
  buttonStyle: 'solid',
  headingCase: 'normal',
  spacing: 'airy',
  width: 'normal',
  animation: 'rise',
  cardStyle: 'bordered',
  headingWeight: 'regular',
  // Movimiento de gala: el título de cada portada entra palabra por palabra, las tarjetas aparecen
  // una tras otra y se iluminan de oro al pasar el mouse, las cifras cuentan y las páginas se funden.
  // Todo queda quieto para quien pidió «reducir movimiento».
  cascade: true,
  titleEffect: 'words',
  hoverEffect: 'glow',
  counters: true,
  scrollProgress: true,
  pageTransitions: true,
});

const PAGE = { home: 'inicio', academy: 'academia', pageants: 'certamenes', about: 'nosotros', contact: 'contacto' } as const;

/** Un teléfono dentro de un texto no se corta entre dos líneas. */
const nb = (phone: string) => phone.replace(/ /g, '\u00a0');

/** Preguntas de la ficha: las que pide la academia de Aether (nombre, RUT, nacimiento, teléfono y contacto de emergencia, obligatorias). */
function enrollmentFields(academyGroups: string[]): FormField[] {
  const groups = [...new Set(academyGroups.map((name) => name.trim()).filter(Boolean))].slice(0, 11);
  const raw: Array<Partial<FormField> & Pick<FormField, 'id' | 'kind' | 'label'>> = [
    { id: 'nombre', kind: 'text', label: 'Nombre completo', required: true, role: 'name' },
    { id: 'rut', kind: 'rut', label: 'RUT', required: true, role: 'rut' },
    { id: 'nacimiento', kind: 'date', label: 'Fecha de nacimiento', required: true, role: 'birthDate' },
    { id: 'telefono', kind: 'phone', label: 'Teléfono o WhatsApp', required: true, role: 'phone' },
    { id: 'correo', kind: 'email', label: 'Correo', role: 'email' },
    { id: 'comuna', kind: 'text', label: 'Comuna o dirección', role: 'address' },
    // Solo grupos reales de la academia (el servidor asigna el grupo si el nombre coincide); sin grupos no se pregunta.
    ...(groups.length > 0 ? [{ id: 'grupo', kind: 'select' as const, label: 'Grupo que te interesa', role: 'group' as const, options: ['Aún no lo sé', ...groups] }] : []),
    { id: 'emergencia-nombre', kind: 'text', label: 'Nombre del contacto de emergencia', required: true, role: 'emergencyContactName' },
    { id: 'emergencia-telefono', kind: 'phone', label: 'Teléfono de emergencia', required: true, role: 'emergencyContactPhone' },
    { id: 'apoderado-nombre', kind: 'text', label: 'Nombre del apoderado', help: 'Solo si eres menor de edad.', role: 'guardianName' },
    { id: 'apoderado-telefono', kind: 'phone', label: 'Teléfono del apoderado', help: 'Solo si eres menor de edad.', role: 'guardianPhone' },
    { id: 'apoderado-correo', kind: 'email', label: 'Correo del apoderado', help: 'Solo si eres menor de edad.', role: 'guardianEmail' },
    { id: 'imagen', kind: 'checkbox', label: 'Autorizo el uso de mi imagen en fotos y videos de la academia', role: 'photoConsent' },
    { id: 'comentarios', kind: 'longtext', label: '¿Algo que debamos saber? (salud, experiencia, dudas)', role: 'message' },
  ];
  return normalizeFormFields(raw.map((field) => formFieldSchema.parse(field)));
}

/** Página con sus secciones: el id de cada sección lleva el de su página para que no se repitan entre páginas. */
function page(id: string, title: string, slug: string, seoTitle: string, seoDescription: string, blocks: Array<Record<string, unknown>>) {
  return { id, title, slug, seoTitle, seoDescription, blocks: blocks.map((block) => ({ ...block, id: `${id}-${String(block.id)}` })) };
}

/**
 * Arma el documento del sitio y su tema. `academyGroups` son los grupos
 * activos de la academia de la empresa (para la pregunta «Grupo que te
 * interesa»); vacío = la ficha no pregunta por grupo.
 */
export function buildCrSite(images: CrImages, options: { academyGroups?: string[] } = {}): { document: SiteDocument; theme: WebSiteTheme } {
  const wsAcademy = whatsappHref(CR_CONTACT.academyPhone, 'Hola, quiero información sobre la academia de CR Producciones') ?? '';
  const wsSponsor = whatsappHref(CR_CONTACT.pageantPhone, 'Hola, quiero auspiciar un certamen de CR Producciones') ?? '';

  // El enlace a la ficha usa el ancla real de su sección (la misma regla del renderizador).
  const enrollForm = {
    id: 'ficha',
    type: 'form',
    variant: 'split',
    heading: 'Ficha de inscripción',
    intro: 'Completa tus datos y los de tu contacto de emergencia. Si eres menor de edad, agrega también los de tu apoderado.',
    purpose: 'enrollment',
    destination: 'academy',
    inboxTag: 'academia',
    consent: 'checkbox',
    fields: enrollmentFields(options.academyGroups ?? []),
    submitLabel: 'Enviar inscripción',
    successTitle: '¡Recibimos tu inscripción!',
    successText: 'La revisaremos y te contactaremos para confirmar tu grupo, el horario y los pasos siguientes.',
    highlights: ['Inscripción en línea, en pocos minutos', 'Te contactamos para confirmar tu grupo y horario', `¿Dudas? WhatsApp ${nb(CR_CONTACT.academyPhone)}`],
  } as const;

  // Franjas oscuras de escenario: destellos dorados que caen (`petals`), luces de gala que flotan (`orbs`)
  // o un resplandor que se desplaza (`aurora`). Se detienen fuera de pantalla y con «reducir movimiento».
  const stage = (shape: string, spacing = 'lg', pattern: 'petals' | 'orbs' | 'aurora' = 'petals') => ({ background: 'primary', pattern, shape, spacing });
  const winners = [
    { name: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026', photoUrl: images.winnerTemuco, bio: '' },
    { name: 'Victoria Jiménez', role: 'Miss Universo Loncoche 2026', photoUrl: images.winnerLoncoche, bio: '' },
  ];

  const academyBlocks: Array<Record<string, unknown>> = [
    {
      id: 'portada',
      type: 'hero',
      variant: 'gradient',
      eyebrow: 'Academia de modelaje',
      title: 'Clases de pasarela con quienes producen Miss Universo',
      subtitle:
        'La academia de CR Producciones, en Temuco. Llena la ficha desde tu celular y te llamamos para confirmar tu grupo y tu horario.',
      ctaLabel: 'Llenar la ficha',
      ctaHref: '', // se completa abajo con el ancla de la ficha
      secondaryLabel: 'Preguntar por WhatsApp',
      secondaryHref: wsAcademy,
      style: stage('wave'),
    },
    {
      id: 'pasos',
      type: 'steps',
      variant: 'timeline',
      heading: 'De la ficha a la pasarela',
      intro: 'Tres pasos, sin trámites en papel.',
      items: [
        { title: 'Llenas tu ficha', text: 'Tus datos y los de tu contacto de emergencia, en el formulario de esta página.' },
        { title: 'Te llamamos', text: 'Revisamos tu inscripción y te contactamos por teléfono o WhatsApp para confirmar tu grupo y horario.' },
        { title: 'Empiezas tus clases', text: 'Te sumas a las clases de pasarela de la academia de CR Producciones.' },
      ],
    },
    {
      // La reina cuenta, en la prensa, que sigue con clases de pasarela con Carolina Riffo.
      id: 'testimonio',
      type: 'testimonials',
      variant: 'spotlight',
      heading: 'En palabras de nuestra reina',
      items: [{ ...CR_QUOTE, photoUrl: images.winnerTemuco, rating: 0 }],
      style: { background: 'soft', pattern: 'petals', reveal: 'zoom' },
    },
    { ...enrollForm, style: { background: 'muted', pattern: 'dots', shape: 'curve' } },
    {
      id: 'dudas',
      type: 'faq',
      variant: 'split',
      heading: 'Lo que más nos preguntan',
      items: [
        {
          question: '¿Qué pasa después de enviar mi ficha?',
          answer: 'Tu inscripción queda en revisión. El equipo de CR Producciones te contactará para confirmar tu grupo, el horario y los pasos siguientes.',
        },
        {
          question: '¿Dónde y cuándo son las clases?',
          answer: `Te contamos el lugar y los horarios al confirmar tu inscripción. Si quieres saberlo antes, escríbenos por WhatsApp al ${nb(CR_CONTACT.academyPhone)}.`,
        },
        {
          question: '¿Cómo postulo a un certamen?',
          answer:
            'Cada certamen recibe sus postulaciones en su propio sitio: missuniversotemuco.com para Miss Universo Temuco/Loncoche/Pucón y fiestaprimaveraverano.online para la Fiesta de Primavera·Verano. Encuentras ambos en la página «Certámenes».',
        },
      ],
    },
  ];

  const academyPage = page(
    PAGE.academy,
    'Academia',
    'academia',
    'Academia de modelaje · CR Producciones',
    'Clases de pasarela con CR Producciones. Completa la ficha de inscripción en línea y te contactamos para confirmar tu grupo y horario.',
    academyBlocks,
  );
  const formAnchor = pageBlockAnchors(pageSchema.parse(academyPage)).get(`${PAGE.academy}-${enrollForm.id}`) ?? '';
  if (!formAnchor) throw new Error('No se encontró el ancla de la ficha de inscripción');
  const enrollHref = pageLink(PAGE.academy, formAnchor);
  (academyPage.blocks[0] as Record<string, unknown>).ctaHref = enrollHref;

  // Cifras: solo hechos publicados por la productora (nunca una cifra estimada).
  const facts = [
    { value: '2026', label: 'Carolina Riffo, Mejor Directora de Miss Universe Chile' },
    { value: '3', label: 'comunas en Miss Universo: Temuco, Loncoche y Pucón' },
    { value: '2', label: 'finalistas en Miss Universo Chile 2026: Krishna Sandoval y Victoria Jiménez' },
    ...(images.sponsors.length > 1 ? [{ value: String(images.sponsors.length), label: 'locales auspician la Fiesta de Primavera·Verano' }] : []),
  ];
  const sponsorLogos = images.sponsors.map((sponsor) => ({ imageUrl: sponsor.url, alt: sponsor.name, href: '' }));

  const raw = {
    pages: [
      page(PAGE.home, 'Inicio', '', CR_SITE.seoTitle, CR_SITE.seoDescription, [
        {
          // Portada de canal de TV: cuatro diapositivas a pantalla completa que pasan solas (con pausa).
          id: 'portada',
          type: 'hero',
          variant: 'showcase',
          eyebrow: 'CR Producciones · Temuco',
          title: 'Pasarela, coronas y escenario',
          subtitle:
            'CR Producciones es la academia de modelaje y la productora de Miss Universo Temuco/Loncoche/Pucón y de la Fiesta de Primavera·Verano. La dirige Carolina Riffo, Mejor Directora de Miss Universe Chile 2026.',
          imageUrl: images.director,
          images: [
            {
              url: images.winnerTemuco,
              alt: CR_ALTS.winnerTemuco,
              eyebrow: 'Miss Universo Temuco 2026',
              caption: 'Krishna Sandoval: de Perquenco a la final de Miss Universo Chile',
              buttonLabel: 'Ver los certámenes',
              href: pageLink(PAGE.pageants),
            },
            {
              url: images.winnerLoncoche,
              alt: CR_ALTS.winnerLoncoche,
              eyebrow: 'Miss Universo Loncoche 2026',
              caption: 'Victoria Jiménez, bailarina de ballet clásico y finalista nacional',
              buttonLabel: 'Ver los certámenes',
              href: pageLink(PAGE.pageants),
            },
            {
              url: images.springWide,
              alt: CR_ALTS.springWide,
              eyebrow: 'Una tradición que vuelve',
              caption: 'La Fiesta de Primavera·Verano vuelve a Temuco',
              buttonLabel: 'Ver la fiesta',
              href: CR_CONTACT.springSite,
            },
          ],
          ctaLabel: 'Inscríbete en la academia',
          ctaHref: enrollHref,
          secondaryLabel: 'Ver los certámenes',
          secondaryHref: pageLink(PAGE.pageants),
          style: { reveal: 'none' },
        },
        {
          // Cinta de titulares, como el «último minuto» de un canal: solo hechos publicados.
          id: 'titulares',
          type: 'marquee',
          variant: 'scroll',
          speed: 'normal',
          items: [
            { text: 'Krishna Sandoval · Miss Universo Temuco 2026' },
            { text: 'Victoria Jiménez · Miss Universo Loncoche 2026' },
            { text: 'Carolina Riffo · Mejor Directora Miss Universe Chile 2026' },
            { text: 'Dos finalistas en Miss Universo Chile 2026' },
            { text: 'Vuelve la Fiesta de Primavera·Verano Temuco' },
            { text: 'Academia de modelaje · Inscripción en línea' },
          ],
          style: { background: 'accent' },
        },
        {
          // Foto y texto alternados: los logos del certamen y de la fiesta se ven enteros, sin texto encima.
          id: 'servicios',
          type: 'features',
          variant: 'zigzag',
          columns: '3',
          heading: 'Academia, certámenes y la fiesta de la ciudad',
          intro: 'Preparamos a quienes suben a la pasarela y producimos los escenarios donde brillan.',
          items: [
            {
              imageUrl: images.directorClose,
              title: 'Academia de modelaje',
              text: 'Clases de pasarela con el equipo de Carolina Riffo. Te inscribes en línea y te llamamos para confirmar tu grupo.',
              href: pageLink(PAGE.academy),
            },
            {
              imageUrl: images.missUniverse,
              title: 'Miss Universo Temuco/Loncoche/Pucón',
              text: 'El certamen regional que lleva a sus reinas a representar a su ciudad en el certamen nacional.',
              href: pageLink(PAGE.pageants),
            },
            {
              imageUrl: images.spring,
              title: 'Fiesta de Primavera·Verano',
              text: 'Con la Ilustre Municipalidad de Temuco recuperamos la fiesta: su reina, los carros alegóricos y la ciudad en la calle.',
              href: pageLink(PAGE.pageants),
            },
          ],
          style: { shape: 'slant', reveal: 'flip' },
        },
        {
          id: 'reinas',
          type: 'team',
          variant: 'portrait',
          heading: 'Reinas 2026',
          intro: 'Coronadas en Miss Universo Temuco/Loncoche/Pucón, una producción de CR Producciones.',
          items: winners,
          style: stage('slant', 'lg', 'orbs'),
        },
        ...(images.photos.length > 0
          ? [
              {
                id: 'momentos',
                type: 'gallery',
                variant: 'masonry',
                columns: '3',
                heading: 'Momentos CR Producciones',
                images: images.photos.map((photo) => ({ url: photo.url, alt: photo.alt, caption: photo.caption })),
                style: { background: 'default', shape: 'curve' },
              },
            ]
          : []),
        {
          // Fila deslizable de notas, como las filas de un canal (con flechas y con el dedo).
          id: 'prensa',
          type: 'features',
          variant: 'carousel',
          columns: '3',
          heading: 'En la prensa',
          intro: 'Lo que han publicado los medios sobre nuestros certámenes, nuestra directora y nuestras reinas.',
          items: CR_PRESS.map((note) => ({ title: note.title, text: note.source, href: note.href, icon: 'award' })),
          style: { background: 'muted', pattern: 'grain', reveal: 'slide' },
        },
        {
          // Las cifras cuentan desde cero al aparecer (el año 2026 se muestra tal cual: no se cuenta).
          id: 'cifras',
          type: 'stats',
          variant: 'divided',
          heading: '',
          intro: '',
          items: facts,
          style: { ...stage('none', 'md', 'aurora'), reveal: 'pop' },
        },
        ...(sponsorLogos.length > 0
          ? [{ id: 'auspiciadores', type: 'logos', variant: 'carousel', backdrop: 'dark', heading: 'Nos acompañan en la Fiesta de Primavera·Verano', items: sponsorLogos, style: { background: 'muted', pattern: 'dots' } }]
          : []),
        {
          id: 'invitacion',
          type: 'cta',
          variant: 'band',
          title: 'La pasarela te está esperando',
          text: 'Llena la ficha de inscripción en un par de minutos y te contactamos para confirmar tu grupo y horario.',
          buttonLabel: 'Quiero inscribirme',
          buttonHref: enrollHref,
          secondaryLabel: 'Escribir por WhatsApp',
          secondaryHref: wsAcademy,
          // La foto de la directora se acerca muy despacio detrás del llamado (como en un documental).
          style: { background: 'image', backgroundImage: images.director, overlay: 72, bgMotion: 'zoom' },
        },
      ]),
      academyPage,
      page(
        PAGE.pageants,
        'Certámenes',
        'certamenes',
        'Certámenes y eventos · CR Producciones',
        'Miss Universo Temuco/Loncoche/Pucón y la Fiesta de Primavera·Verano Temuco: los certámenes y eventos que produce CR Producciones.',
        [
          {
            id: 'portada',
            type: 'hero',
            variant: 'showcase',
            eyebrow: 'Certámenes y eventos',
            title: 'Escenarios para brillar en La Araucanía',
            subtitle:
              'Producimos Miss Universo Temuco/Loncoche/Pucón y, junto a la Ilustre Municipalidad de Temuco, la Fiesta de Primavera·Verano. Cada certamen recibe sus postulaciones en su propio sitio.',
            imageUrl: images.winnerTemuco,
            images: [
              {
                // La directora del certamen (el logo se ve entero justo abajo, en «Certamen regional»).
                url: images.director,
                alt: CR_ALTS.director,
                eyebrow: 'Certamen regional',
                caption: 'Miss Universo Temuco, Loncoche y Pucón, dirigido por Carolina Riffo',
                buttonLabel: 'Postular en missuniversotemuco.com',
                href: CR_CONTACT.missUniverseSite,
              },
              {
                url: images.winnerLoncoche,
                alt: CR_ALTS.winnerLoncoche,
                eyebrow: 'Finalista nacional 2026',
                caption: 'Victoria Jiménez, Miss Universo Loncoche 2026',
                buttonLabel: '',
                href: '',
              },
              {
                url: images.springWide,
                alt: CR_ALTS.springWide,
                eyebrow: 'Una tradición que vuelve',
                caption: 'Fiesta de Primavera·Verano Temuco',
                buttonLabel: 'Ver la fiesta',
                href: CR_CONTACT.springSite,
              },
            ],
            ctaLabel: 'Postular a Miss Universo',
            ctaHref: CR_CONTACT.missUniverseSite,
            secondaryLabel: 'Quiero auspiciar',
            secondaryHref: wsSponsor,
            style: { reveal: 'none' },
          },
          {
            id: 'miss-universo',
            type: 'split',
            variant: 'framed',
            imageSide: 'left',
            eyebrow: 'Certamen regional',
            heading: 'Miss Universo Temuco/Loncoche/Pucón',
            body:
              'Un certamen regional de alto impacto que busca destacar la belleza, la inteligencia y el empoderamiento de las mujeres, y que les da una plataforma única para representar a la ciudad en el certamen nacional.\n\nTambién abre oportunidades de promoción y posicionamiento para marcas, empresas y emprendedores.\n\n**Para postular:** tener al menos 18 años, ser chilena y subir una foto tuya en el formulario del certamen.',
            imageUrl: images.missUniverse,
            alt: CR_ALTS.missUniverse,
            buttonLabel: 'Postular en missuniversotemuco.com',
            buttonHref: CR_CONTACT.missUniverseSite,
          },
          {
            id: 'ganadoras',
            type: 'gallery',
            variant: 'polaroid',
            columns: '3',
            heading: 'Momentos 2026',
            images: [
              { url: images.winnerTemuco, alt: CR_ALTS.winnerTemuco, caption: 'Krishna Sandoval · Miss Universo Temuco 2026 · Finalista nacional' },
              { url: images.director, alt: CR_ALTS.director, caption: 'Carolina Riffo · Mejor Directora 2026' },
              { url: images.winnerLoncoche, alt: CR_ALTS.winnerLoncoche, caption: 'Victoria Jiménez · Miss Universo Loncoche 2026 · Finalista nacional' },
            ],
            style: { background: 'muted', pattern: 'rings', shape: 'wave', reveal: 'pop' },
          },
          {
            id: 'proceso',
            type: 'steps',
            variant: 'timeline',
            heading: 'Tu camino a la corona',
            intro: 'Así se postula a Miss Universo Temuco/Loncoche/Pucón.',
            items: [
              { title: 'Completa tu inscripción', text: 'Llena el formulario en missuniversotemuco.com con tus datos y cuéntanos por qué quieres participar.' },
              { title: 'Espera tu preselección', text: 'La organización revisa las postulaciones y te avisa por llamado, correo o WhatsApp si quedaste preseleccionada.' },
              { title: 'Vive el certamen', text: 'Forma parte del camino a la corona de Miss Universo Temuco/Loncoche/Pucón.' },
            ],
          },
          {
            id: 'primavera',
            type: 'split',
            variant: 'wide',
            imageSide: 'right',
            eyebrow: 'Una tradición que vuelve',
            heading: 'Fiesta de Primavera·Verano Temuco',
            body:
              'Temuco vuelve a florecer: la Reina de la Primavera, los carros alegóricos y la fiesta de toda la ciudad.\n\nCR Producciones, la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperan esta celebración con el mismo espíritu de siempre, para que una nueva generación de familias, candidatas y vecinos vuelva a vivirla.',
            imageUrl: images.spring,
            alt: CR_ALTS.spring,
            buttonLabel: 'Ver la fiesta y su convocatoria',
            buttonHref: CR_CONTACT.springSite,
            style: { background: 'soft', pattern: 'petals', shape: 'curve' },
          },
          ...(images.municipality
            ? [
                {
                  // Los dos organizadores que firman la fiesta en su propio sitio.
                  id: 'organizan',
                  type: 'logos',
                  variant: 'cards',
                  backdrop: 'card',
                  heading: 'Organizan la Fiesta de Primavera·Verano',
                  items: [
                    { imageUrl: images.logoBadge, alt: 'CR Producciones', href: '' },
                    { imageUrl: images.municipality, alt: 'Ilustre Municipalidad de Temuco', href: '' },
                  ],
                  style: { spacing: 'md' },
                },
              ]
            : []),
          ...(sponsorLogos.length > 0
            ? [{ id: 'auspiciadores', type: 'logos', variant: 'cards', backdrop: 'dark', heading: 'Auspiciadores de la Fiesta de Primavera·Verano', items: sponsorLogos }]
            : []),
          {
            id: 'auspicios',
            type: 'cta',
            variant: 'gradient',
            title: '¿Tu marca quiere ser parte?',
            text: 'Nuestros certámenes abren espacios de promoción para marcas, empresas y emprendedores. Conversemos sobre cómo auspiciar.',
            buttonLabel: 'Quiero auspiciar',
            buttonHref: wsSponsor,
            secondaryLabel: 'Ir a contacto',
            secondaryHref: pageLink(PAGE.contact),
            style: { pattern: 'aurora' },
          },
        ],
      ),
      page(
        PAGE.about,
        'Nosotros',
        'nosotros',
        'Nosotros · CR Producciones',
        'CR Producciones es una academia de modelaje y productora de certámenes y eventos dirigida por Carolina Riffo, Mejor Directora de Miss Universe Chile 2026.',
        [
          {
            id: 'portada',
            type: 'hero',
            variant: 'split-left',
            eyebrow: 'Nosotros',
            title: 'Somos CR Producciones',
            subtitle: 'Academia de modelaje y productora de certámenes de belleza y eventos en Temuco, dirigida por Carolina Riffo.',
            imageUrl: images.director,
            style: stage('curve'),
          },
          {
            id: 'quienes-somos',
            type: 'text',
            variant: 'lead',
            heading: 'Quiénes somos',
            body:
              '**CR Producciones** es una academia de modelaje y una productora de certámenes de belleza y eventos.\n\nEn la academia enseñamos pasarela. Como productora, hacemos Miss Universo Temuco/Loncoche/Pucón y, junto a la Ilustre Municipalidad de Temuco y los locales de avenida Alemania, recuperamos la Fiesta de Primavera·Verano Temuco.',
          },
          {
            id: 'directora',
            type: 'split',
            variant: 'overlap',
            imageSide: 'left',
            eyebrow: 'CEO y directora',
            heading: 'Carolina Riffo',
            body:
              'Carolina Riffo es la CEO de CR Producciones y la directora de Miss Universo Temuco/Loncoche/Pucón.\n\nEn 2026 recibió el reconocimiento a la **Mejor Directora de Miss Universe Chile**.\n\nDesde CR Producciones dirige la academia de modelaje y la producción de los certámenes y eventos de la productora.',
            imageUrl: images.directorClose,
            alt: CR_ALTS.directorClose,
            buttonLabel: 'Escríbenos',
            buttonHref: pageLink(PAGE.contact),
            style: { background: 'muted', pattern: 'rings', shape: 'wave' },
          },
          {
            id: 'hitos',
            type: 'timeline',
            variant: 'alternating',
            style: { reveal: 'slide' },
            heading: 'Hitos',
            items: [
              {
                date: 'Abril 2025',
                title: 'La primera gala de Miss Universe Temuco',
                text: 'Bajo la dirección de Carolina Riffo, la gala final se celebra el 28 de abril en el Teatro Municipal de Temuco.',
              },
              { date: '2026', title: 'Mejor Directora de Miss Universe Chile', text: 'Carolina Riffo recibe el reconocimiento a la Mejor Directora de Miss Universe Chile 2026.' },
              { date: 'Mayo 2026', title: 'Nuestras reinas', text: 'Krishna Sandoval es coronada Miss Universo Temuco 2026 y Victoria Jiménez, Miss Universo Loncoche 2026.' },
              { date: 'Agosto 2026', title: 'Dos finalistas nacionales', text: 'Krishna Sandoval y Victoria Jiménez quedan entre las 13 finalistas de Miss Universo Chile 2026.' },
              {
                date: 'Hoy',
                title: 'La Fiesta de Primavera·Verano vuelve a Temuco',
                text: 'Junto a la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperamos la fiesta para una nueva generación.',
              },
            ],
          },
          {
            id: 'invitacion',
            type: 'cta',
            variant: 'band',
            title: 'Súmate a la academia',
            text: 'Aprende pasarela con el equipo que produce Miss Universo Temuco/Loncoche/Pucón.',
            buttonLabel: 'Llenar la ficha',
            buttonHref: enrollHref,
            style: stage('none', 'auto', 'orbs'),
          },
        ],
      ),
      page(
        PAGE.contact,
        'Contacto',
        'contacto',
        'Contacto · CR Producciones',
        'Escríbele a CR Producciones por WhatsApp, síguenos en Instagram o déjanos un mensaje: academia de modelaje, certámenes y auspicios.',
        [
          {
            id: 'portada',
            type: 'hero',
            variant: 'gradient',
            eyebrow: 'Contacto',
            title: 'Hablemos',
            subtitle: 'Escríbenos por WhatsApp, síguenos en Instagram o déjanos un mensaje y te respondemos.',
            style: stage('wave', 'lg', 'aurora'),
          },
          {
            id: 'contacto',
            type: 'contact',
            variant: 'split',
            heading: 'Escríbenos',
            text: `Academia e información general: WhatsApp ${nb(CR_CONTACT.academyPhone)}. Miss Universo Temuco/Loncoche/Pucón y auspicios: WhatsApp ${nb(CR_CONTACT.pageantPhone)}.`,
            phone: CR_CONTACT.academyPhone,
            whatsapp: CR_CONTACT.academyPhone,
            showForm: true,
            destination: 'inbox',
            inboxTag: 'contacto',
          },
          {
            id: 'redes',
            type: 'links',
            variant: 'grid',
            imageUrl: images.logoBadge,
            title: 'Síguenos',
            text: 'Las novedades de la academia y de cada certamen, en sus cuentas y sitios.',
            showSocial: false,
            items: [
              { label: 'Instagram de CR Producciones', href: CR_CONTACT.instagram, icon: 'camera' },
              { label: 'Instagram de Miss Universo Temuco', href: CR_CONTACT.missUniverseInstagram, icon: 'camera' },
              { label: 'Instagram de la Fiesta de Primavera', href: CR_CONTACT.springInstagram, icon: 'camera' },
              { label: 'Sitio de Miss Universo Temuco', href: CR_CONTACT.missUniverseSite, icon: 'globe' },
              { label: 'Sitio de la Fiesta de Primavera·Verano', href: CR_CONTACT.springSite, icon: 'globe' },
              // Sin el número: el bloque de contacto de arriba ya lo muestra, y en 280 px no cabe en una línea.
              { label: 'WhatsApp de certámenes y auspicios', href: whatsappHref(CR_CONTACT.pageantPhone) ?? '', icon: 'phone' },
            ],
            style: { background: 'muted', pattern: 'dots' },
          },
        ],
      ),
    ],
    header: {
      layout: 'classic',
      style: 'transparent',
      sticky: true,
      showLogo: true,
      showName: true,
      tagline: 'Academia de modelaje · Certámenes',
      ctaLabel: 'Inscríbete',
      ctaHref: enrollHref,
      menuMode: 'auto',
      showSocial: false,
    },
    footer: {
      layout: 'columns',
      style: 'primary',
      about: 'Academia de modelaje y productora de certámenes de belleza y eventos, dirigida por Carolina Riffo, Mejor Directora de Miss Universe Chile 2026.',
      columns: [
        {
          id: 'certamenes',
          title: 'Certámenes',
          links: [
            { id: 'miss-universo', label: 'Miss Universo Temuco', href: CR_CONTACT.missUniverseSite, newTab: true },
            { id: 'primavera', label: 'Fiesta de Primavera·Verano', href: CR_CONTACT.springSite, newTab: true },
          ],
        },
        {
          id: 'academia',
          title: 'Academia',
          links: [
            { id: 'ficha', label: 'Ficha de inscripción', href: enrollHref, newTab: false },
            { id: 'whatsapp', label: 'WhatsApp de la academia', href: wsAcademy, newTab: true },
          ],
        },
      ],
      showSocial: true,
      showMenu: true,
    },
    social: { instagram: CR_CONTACT.instagram },
    whatsapp: { enabled: true, number: CR_CONTACT.academyPhone, message: 'Hola, quiero información sobre CR Producciones', label: 'WhatsApp' },
  };

  return { document: siteDocumentSchema.parse(raw), theme: CR_THEME };
}
