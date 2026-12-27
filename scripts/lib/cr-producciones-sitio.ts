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
 * inventado), revisados el 6 de diciembre de 2026 (Miss Temuco, el 27):
 * - aetherp.online/certamen/miss-temuco-2027 (micrositio del certamen):
 *   convocatoria abierta a cargo de CR Producciones, requisitos, proceso y
 *   premio; parte del Primer Festival Temuco 2027 (5 y 6 de febrero, Estadio
 *   Germán Becker). La página no publica fecha de cierre: aquí tampoco va.
 * - missuniversotemuco.com (micrositio del certamen, hecho con Aether):
 *   descripción de Miss Universo Temuco/Loncoche/Pucón, requisitos y proceso
 *   de postulación, ganadoras 2026 (Krishna Sandoval, Miss Universo Temuco;
 *   Victoria Jiménez, Miss Universo Loncoche), la directora Carolina Riffo
 *   («CEO-CR Producciones», «Mejor Directora Miss Universe Chile 2026»),
 *   WhatsApp +56 9 8990 1046 e Instagram @missuniversetemuco.
 * - fiestaprimaveraverano.online (micrositio de la fiesta): CR Producciones,
 *   la Ilustre Municipalidad de Temuco y los locales de avenida Alemania
 *   recuperan la Fiesta de la Primavera; Instagram @fiestaprimaveratco. De ahí
 *   sale también su historia (1913 a hoy), resumida en `CR_SPRING_HISTORY`.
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
 * Las imágenes de la pasarela y de las coronas NO son fotos: son ilustraciones
 * 3D hechas para este sitio (`public/branding/sitios/cr-producciones/`), y su
 * texto alternativo lo dice. Las personas aparecen solo en sus fotos
 * publicadas, sin retocar y cada una en la suya.
 *
 * Lo que no está publicado (lugar y horario de las clases, valores, edades,
 * fechas de las próximas galas) NO se escribe: se responde por WhatsApp o al
 * confirmar la inscripción.
 */

export const CR_SITE = {
  name: 'CR Producciones',
  seoTitle: 'CR Producciones · Academia de modelaje y certámenes',
  seoDescription:
    'Academia de modelaje y productora de Miss Temuco, Miss Universo Temuco/Loncoche/Pucón y la Fiesta de Primavera·Verano. Inscríbete en línea.',
} as const;

/** Contactos publicados por la productora. */
export const CR_CONTACT = {
  /** WhatsApp de la academia y de CR Producciones (crproducciones.online). */
  academyPhone: '+56 9 6593 1533',
  /** WhatsApp de los certámenes (lo publican missuniversotemuco.com y la convocatoria de Miss Temuco 2027). */
  pageantPhone: '+56 9 8990 1046',
  instagram: 'https://www.instagram.com/cr.producciones.modelaje/',
  /** La convocatoria de Miss Temuco 2027, en el micrositio del certamen. */
  missTemucoSite: 'https://aetherp.online/certamen/miss-temuco-2027',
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

/** Las direcciones de las imágenes: las de la biblioteca del sitio (`web-sites/{companyId}/{siteId}/…`) y las que viajan con el código (`isPlatformImage`). */
export interface CrImages {
  /** Logo dorado sin fondo (encabezado y pie oscuros). */
  logo: string;
  /** Logo dorado sobre un círculo negro: se lee sobre fondos claros (y es el ícono de la pestaña). */
  logoBadge: string;
  /** Carolina Riffo de cuerpo entero con el reconocimiento a la Mejor Directora (la foto completa, vertical). */
  director: string;
  /** La misma foto, un plano más cerca en 4:3. */
  directorClose: string;
  /** Krishna Sandoval, Miss Universo Temuco 2026. */
  winnerTemuco: string;
  /** Victoria Jiménez, Miss Universo Loncoche 2026. */
  winnerLoncoche: string;
  /** Afiche de la Fiesta de Primavera·Verano Temuco, completo. */
  spring: string;
  /** Ilustración 3D: una pasarela con marcos de luz dorada, de frente. */
  runway: string;
  /** Ilustración 3D: la misma pasarela, desde un costado. */
  runwaySide: string;
  /** Ilustración 3D: una pasarela con marcos de luz plateada en forma de la estrella de Miss Temuco. */
  star: string;
  /** Ilustración 3D: una corona de oro y brillantes, de cerca. */
  crown: string;
  /** Ilustración 3D: la corona de frente sobre un piso negro, con espacio abajo para el texto. */
  crownStage: string;
  /** Ilustración 3D: una corona de oro entre pétalos, con los colores del afiche de la fiesta. */
  petals: string;
  /**
   * Logo de la Ilustre Municipalidad de Temuco, que organiza la Fiesta de
   * Primavera·Verano junto a CR Producciones (así aparece en el pie de
   * fiestaprimaveraverano.online). Sin él, la sección «Organizan» no aparece.
   */
  municipality?: string;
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

/** La historia de la Fiesta de la Primavera que publica fiestaprimaveraverano.online («Más de un siglo de primaveras»), resumida. */
export const CR_SPRING_HISTORY = [
  { date: '1913', title: 'Nace una idea', text: 'Un congreso de estudiantes en Lima adopta la primavera como símbolo y la Federación de Estudiantes de Chile la convierte en una fiesta de cada año.' },
  { date: '1914', title: 'Poesía en la fiesta', text: 'Gabriela Mistral gana los primeros Juegos Florales con «Los sonetos de la muerte».' },
  { date: '1917–1919', title: 'Los afiches', text: 'Isaías Cabezón gana tres años seguidos el concurso de afiches de la primavera.' },
  { date: '1928', title: 'Temuco queda en el cine', text: 'Un corto mudo de Hans Frey y Cía. registra los disfraces, los carruajes y el baile de la fiesta en Temuco. Hoy lo conserva la Cineteca de la Universidad de Chile.' },
  { date: 'Años 50', title: 'La época dorada', text: 'La elección de la reina, los carros alegóricos, las comparsas y las murgas convocan a ciudades enteras.' },
  { date: '2011–2012', title: 'Temuco la retoma', text: 'Tras muchos años sin realizarse, la ciudad vuelve a celebrarla con su desfile de carros y su reina.' },
] as const;

export const CR_ALTS: Record<Exclude<keyof CrImages, 'photos' | 'municipality'>, string> = {
  logo: 'CR Producciones',
  logoBadge: 'CR Producciones',
  director: 'Carolina Riffo, directora de CR Producciones, con el reconocimiento a la Mejor Directora en el escenario de Miss Universe Chile 2026',
  directorClose: 'Carolina Riffo sostiene el reconocimiento a la Mejor Directora de Miss Universe Chile 2026',
  winnerTemuco: 'Krishna Sandoval, Miss Universo Temuco 2026',
  winnerLoncoche: 'Victoria Jiménez, Miss Universo Loncoche 2026',
  spring: 'Logo de la Fiesta de Primavera·Verano Temuco',
  runway: 'Ilustración de una pasarela iluminada con marcos de luz dorada',
  runwaySide: 'Ilustración de una pasarela con marcos de luz dorada, vista desde un costado',
  star: 'Ilustración de una pasarela con marcos de luz plateada en forma de la estrella de ocho puntas de Miss Temuco',
  crown: 'Ilustración de una corona de oro con brillantes, de cerca',
  crownStage: 'Ilustración de una corona de oro sobre un piso negro brillante',
  petals: 'Ilustración de una corona de oro entre pétalos de flores rosadas',
};

/**
 * El estilo «Gala» del módulo: Bodoni de revista de moda, marfil, negro cálido
 * y el oro del logo. Las franjas oscuras usan el negro de la marca
 * (`darkTone: 'brand'`), no el azul noche de fábrica.
 */
export const CR_THEME: WebSiteTheme = themeSchema.parse({
  primary: '#120d08',
  accent: '#8a611a',
  background: '#fbf6ec',
  text: '#1d1810',
  darkTone: 'brand',
  font: 'figtree',
  headingFont: 'bodoni',
  radius: 'none',
  buttonStyle: 'solid',
  headingCase: 'normal',
  headingWeight: 'light',
  spacing: 'airy',
  width: 'wide',
  cardStyle: 'bordered',
  // Movimiento de gala: los títulos entran palabra por palabra, las tarjetas aparecen una tras otra
  // y las páginas se funden. Todo queda quieto para quien pidió «reducir movimiento».
  animation: 'rise',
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
  const wsPageants = whatsappHref(CR_CONTACT.pageantPhone, 'Hola, quiero información sobre los certámenes de CR Producciones') ?? '';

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

  /** Página de Certámenes, a la altura de una de sus secciones. */
  const pageantLink = (section: string) => pageLink(PAGE.pageants, section);

  const academyBlocks: Array<Record<string, unknown>> = [
    {
      id: 'portada',
      type: 'hero',
      variant: 'poster',
      eyebrow: 'Academia de modelaje · Temuco',
      title: 'La pasarela se aprende aquí',
      subtitle: 'Clases con el equipo que produce Miss Universo Temuco/Loncoche/Pucón. Llena la ficha desde tu celular y te llamamos para confirmar tu grupo y tu horario.',
      imageUrl: images.runway,
      ctaLabel: 'Llenar la ficha',
      ctaHref: '', // se completa abajo con el ancla de la ficha
      secondaryLabel: 'Preguntar por WhatsApp',
      secondaryHref: wsAcademy,
    },
    {
      id: 'pasos',
      type: 'steps',
      variant: 'stairs',
      heading: 'De la ficha a la pasarela',
      intro: 'Tres pasos, sin trámites en papel.',
      items: [
        { title: 'Llenas tu ficha', text: 'Tus datos y los de tu contacto de emergencia, en el formulario de esta página.' },
        { title: 'Te llamamos', text: 'Revisamos tu inscripción y te contactamos por teléfono o WhatsApp para confirmar tu grupo y tu horario.' },
        { title: 'Empiezas tus clases', text: 'Te sumas a las clases de pasarela de la academia de CR Producciones.' },
      ],
    },
    {
      // La reina cuenta, en la prensa, que sigue con clases de pasarela con Carolina Riffo.
      id: 'cita',
      type: 'quote',
      variant: 'photo',
      ...CR_QUOTE,
      photoUrl: images.winnerTemuco,
      style: { background: 'dark', spacing: 'lg' },
    },
    { ...enrollForm, style: { spacing: 'lg' } },
    {
      id: 'dudas',
      type: 'faq',
      variant: 'split',
      heading: 'Antes de inscribirte',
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
            'Cada certamen recibe sus postulaciones en su propio sitio. En la página «Certámenes» está el enlace de cada uno: Miss Temuco 2027, Miss Universo Temuco/Loncoche/Pucón y la Fiesta de Primavera·Verano.',
        },
      ],
      style: { background: 'muted' },
    },
  ];

  const academyPage = page(
    PAGE.academy,
    'Academia',
    'academia',
    'Academia de modelaje en Temuco · CR Producciones',
    'Clases de pasarela con CR Producciones. Completa la ficha de inscripción en línea y te contactamos para confirmar tu grupo y horario.',
    academyBlocks,
  );
  const formAnchor = pageBlockAnchors(pageSchema.parse(academyPage)).get(`${PAGE.academy}-${enrollForm.id}`) ?? '';
  if (!formAnchor) throw new Error('No se encontró el ancla de la ficha de inscripción');
  const enrollHref = pageLink(PAGE.academy, formAnchor);
  (academyPage.blocks[0] as Record<string, unknown>).ctaHref = enrollHref;

  const pageantsPage = page(
    PAGE.pageants,
    'Certámenes',
    'certamenes',
    'Miss Temuco 2027 y certámenes · CR Producciones',
    'Postula a Miss Temuco 2027 y conoce Miss Universo Temuco/Loncoche/Pucón y la Fiesta de Primavera·Verano, los certámenes y eventos de CR Producciones.',
    [
      {
        // Tres arcos: la directora al centro y las dos reinas a sus costados.
        id: 'portada',
        type: 'hero',
        variant: 'arches',
        eyebrow: 'Certámenes y eventos',
        title: 'Escenarios para brillar',
        subtitle:
          'Producimos Miss Temuco, Miss Universo Temuco/Loncoche/Pucón y, junto a la Ilustre Municipalidad de Temuco, la Fiesta de Primavera·Verano.',
        images: [
          { url: images.winnerTemuco, alt: CR_ALTS.winnerTemuco, caption: 'Krishna Sandoval', eyebrow: 'Miss Universo Temuco 2026' },
          { url: images.director, alt: CR_ALTS.director, caption: 'Carolina Riffo', eyebrow: 'Mejor Directora 2026' },
          { url: images.winnerLoncoche, alt: CR_ALTS.winnerLoncoche, caption: 'Victoria Jiménez', eyebrow: 'Miss Universo Loncoche 2026' },
        ],
        ctaLabel: 'Postular a Miss Temuco 2027',
        ctaHref: CR_CONTACT.missTemucoSite,
        secondaryLabel: 'Ver la Fiesta de Primavera',
        secondaryHref: '', // se completa abajo con el ancla de la fiesta
      },
      {
        // La convocatoria abierta, con lo que publica su propia página: requisitos, festival y proceso.
        id: 'miss-temuco',
        type: 'split',
        variant: 'poster',
        imageSide: 'left',
        eyebrow: 'Postulaciones abiertas',
        heading: 'Miss Temuco 2027',
        body:
          'Temuco busca a su reina: quien gane la corona representará a la ciudad en Miss Universo Chile.\n\nEs parte del **Primer Festival Temuco 2027**, que se vive el 5 y 6 de febrero en el Estadio Germán Becker.\n\n**Para postular:** ser chilena, tener al menos 18 años, ser oriunda o residente de Temuco y subir una foto tuya al inscribirte.',
        imageUrl: images.star,
        alt: CR_ALTS.star,
        buttonLabel: 'Postular a Miss Temuco',
        buttonHref: CR_CONTACT.missTemucoSite,
        style: { background: 'dark' },
      },
      {
        id: 'proceso',
        type: 'steps',
        variant: 'stairs',
        heading: 'Tu camino a la corona',
        intro: 'Así se postula a Miss Temuco 2027.',
        items: [
          { title: 'Completa tu inscripción', text: 'Llena el formulario del certamen con tus datos y cuéntanos por qué quieres participar. Recibes tu folio al instante.' },
          { title: 'Espera tu preselección', text: 'La organización revisa las postulaciones y te avisa por llamado, correo o WhatsApp si quedaste preseleccionada.' },
          { title: 'Vive el certamen', text: 'Forma parte de Miss Temuco 2027, desde adentro.' },
        ],
      },
      {
        id: 'miss-universo',
        type: 'split',
        variant: 'poster',
        imageSide: 'right',
        eyebrow: 'Certamen regional',
        heading: 'Miss Universo Temuco/Loncoche/Pucón',
        body:
          'Un certamen regional de alto impacto que destaca la belleza, la inteligencia y el empoderamiento de las mujeres, y que les da una plataforma para representar a su ciudad en el certamen nacional.\n\n**Para postular:** tener al menos 18 años, ser chilena y subir una foto tuya en el formulario del certamen.',
        imageUrl: images.crown,
        alt: CR_ALTS.crown,
        buttonLabel: 'Postular en missuniversotemuco.com',
        buttonHref: CR_CONTACT.missUniverseSite,
        style: { background: 'dark' },
      },
      {
        id: 'primavera',
        type: 'split',
        variant: 'poster',
        imageSide: 'left',
        eyebrow: 'Una tradición que vuelve',
        heading: 'Fiesta de Primavera·Verano Temuco',
        body:
          'Temuco vuelve a florecer: la Reina de la Primavera, los carros alegóricos y la fiesta de toda la ciudad.\n\nCR Producciones, la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperan esta celebración con el mismo espíritu de siempre, para que una nueva generación de familias, candidatas y vecinos vuelva a vivirla.',
        imageUrl: images.petals,
        alt: CR_ALTS.petals,
        buttonLabel: 'Ver la fiesta y su convocatoria',
        buttonHref: CR_CONTACT.springSite,
        style: { background: 'dark' },
      },
      {
        // La historia que publica el sitio de la fiesta, en un recorrido horizontal.
        id: 'historia',
        type: 'timeline',
        variant: 'reel',
        heading: 'Más de un siglo de primaveras',
        items: [
          ...CR_SPRING_HISTORY,
          {
            date: 'Hoy',
            title: 'La fiesta vuelve',
            text: 'CR Producciones, la Ilustre Municipalidad de Temuco y los locales de avenida Alemania la recuperan para una nueva generación.',
            imageUrl: images.spring,
          },
        ],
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
              style: { background: 'muted', align: 'center' },
            },
          ]
        : []),
      {
        id: 'cierre',
        type: 'cta',
        variant: 'finale',
        title: 'Sé la próxima reina',
        text: 'La convocatoria de Miss Temuco 2027 está abierta. Ten a mano tu RUT y una foto tuya de frente.',
        buttonLabel: 'Postular a Miss Temuco',
        buttonHref: CR_CONTACT.missTemucoSite,
        secondaryLabel: 'Preguntar por WhatsApp',
        secondaryHref: wsPageants,
      },
    ],
  );
  const pageantAnchors = pageBlockAnchors(pageSchema.parse(pageantsPage));
  const springHref = pageantLink(pageantAnchors.get(`${PAGE.pageants}-primavera`) ?? '');
  const missTemucoHref = pageantLink(pageantAnchors.get(`${PAGE.pageants}-miss-temuco`) ?? '');
  const missUniverseHref = pageantLink(pageantAnchors.get(`${PAGE.pageants}-miss-universo`) ?? '');
  (pageantsPage.blocks[0] as Record<string, unknown>).secondaryHref = springHref;

  const raw = {
    pages: [
      page(PAGE.home, 'Inicio', '', CR_SITE.seoTitle, CR_SITE.seoDescription, [
        {
          // La corona 3D se teje sola en el escenario, entre telones y marcos de luz.
          id: 'portada',
          type: 'hero',
          variant: 'gala',
          eyebrow: 'CR Producciones · Temuco',
          title: 'Donde nacen las reinas',
          subtitle: 'CR Producciones es academia de modelaje y productora de Miss\u00a0Temuco, Miss\u00a0Universo Temuco/Loncoche/Pucón y la Fiesta de Primavera·Verano.',
          ctaLabel: 'Inscríbete en la academia',
          ctaHref: enrollHref,
          secondaryLabel: 'Postula a Miss Temuco 2027',
          secondaryHref: missTemucoHref,
        },
        {
          // Banda de reina, con los titulares: solo hechos publicados.
          id: 'titulares',
          type: 'marquee',
          variant: 'sash',
          speed: 'normal',
          items: [
            'Miss Temuco 2027 · Postulaciones abiertas',
            'Krishna Sandoval · Miss Universo Temuco 2026',
            'Victoria Jiménez · Miss Universo Loncoche 2026',
            'Carolina Riffo · Mejor Directora Miss Universe Chile 2026',
            'Dos finalistas en Miss Universo Chile 2026',
            'Vuelve la Fiesta de Primavera·Verano Temuco',
            'Academia de modelaje · Inscripción en línea',
            // Si la frase se parte en dos líneas, el punto medio cierra la primera (nunca abre la segunda).
          ].map((text) => ({ text: text.replace(' · ', '\u00a0· ') })),
        },
        {
          // Lo que hace la productora, cada cosa en su afiche a pantalla completa y con su propia luz.
          id: 'actos',
          type: 'features',
          variant: 'acts',
          heading: 'Una función en cuatro actos',
          intro: 'Preparamos a quienes suben a la pasarela y producimos los escenarios donde brillan.',
          items: [
            {
              imageUrl: images.runway,
              title: 'Academia',
              text: 'Clases de pasarela con el equipo de Carolina Riffo. Te inscribes en línea y te llamamos para confirmar tu grupo.',
              href: pageLink(PAGE.academy),
            },
            {
              imageUrl: images.star,
              title: 'Miss Temuco 2027',
              text: 'Postulaciones abiertas. La ganadora representará a Temuco en Miss Universo Chile.',
              href: missTemucoHref,
            },
            {
              imageUrl: images.winnerLoncoche,
              title: 'Miss Universo',
              text: 'Producimos el certamen regional de Temuco, Loncoche y Pucón, que lleva a sus reinas a representar a su ciudad en el certamen nacional.',
              href: missUniverseHref,
            },
            {
              imageUrl: images.petals,
              title: 'Fiesta de Primavera',
              text: 'Con la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperamos la fiesta de la ciudad: su reina y los carros alegóricos en la calle.',
              href: springHref,
            },
          ],
        },
        {
          id: 'reinas',
          type: 'team',
          variant: 'runway',
          heading: 'Reinas 2026',
          intro: 'Coronadas en Miss Universo Temuco/Loncoche/Pucón y finalistas de Miss Universo Chile.',
          items: [
            { name: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026', photoUrl: images.winnerTemuco, bio: 'De Perquenco a la final de Miss Universo Chile.' },
            { name: 'Victoria Jiménez', role: 'Miss Universo Loncoche 2026', photoUrl: images.winnerLoncoche, bio: 'Bailarina de ballet clásico y finalista de Miss Universo Chile.' },
          ],
        },
        {
          id: 'directora',
          type: 'split',
          variant: 'poster',
          imageSide: 'right',
          eyebrow: 'Quién dirige',
          heading: 'Carolina Riffo',
          body: 'CEO de CR Producciones y directora de Miss Universo Temuco/Loncoche/Pucón.\n\nEn 2026 recibió el reconocimiento a la **Mejor Directora de Miss Universe Chile**.',
          imageUrl: images.director,
          alt: CR_ALTS.director,
          buttonLabel: 'Conoce nuestra historia',
          buttonHref: pageLink(PAGE.about),
          style: { background: 'dark' },
        },
        {
          id: 'cita',
          type: 'quote',
          variant: 'cinema',
          ...CR_QUOTE,
          photoUrl: images.winnerTemuco,
        },
        {
          id: 'prensa',
          type: 'features',
          variant: 'headlines',
          heading: 'En la prensa',
          intro: 'Lo que han publicado los medios sobre nuestros certámenes, nuestra directora y nuestras reinas.',
          items: CR_PRESS.map((note) => ({ title: note.title, text: note.source, href: note.href })),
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
                style: { background: 'muted' },
              },
            ]
          : []),
        {
          // El cierre: la corona de la portada, ahora de oro de verdad, y el llamado a inscribirse.
          id: 'cierre',
          type: 'cta',
          variant: 'finale',
          title: 'La pasarela es tuya',
          text: 'Llena la ficha de inscripción en un par de minutos y te contactamos para confirmar tu grupo y horario.',
          buttonLabel: 'Quiero inscribirme',
          buttonHref: enrollHref,
          secondaryLabel: 'Escribir por WhatsApp',
          secondaryHref: wsAcademy,
          style: { background: 'image', backgroundImage: images.crownStage, overlay: 0, bgMotion: 'zoom' },
        },
      ]),
      academyPage,
      pageantsPage,
      page(
        PAGE.about,
        'Nosotros',
        'nosotros',
        'Carolina Riffo y CR Producciones · Quiénes somos',
        'CR Producciones es una academia de modelaje y productora de certámenes y eventos dirigida por Carolina Riffo, Mejor Directora de Miss Universe Chile 2026.',
        [
          {
            id: 'portada',
            type: 'hero',
            variant: 'poster',
            eyebrow: 'Nosotros',
            title: 'Somos CR Producciones',
            subtitle: 'Academia de modelaje y productora de certámenes de belleza y eventos en Temuco, dirigida por Carolina Riffo.',
            imageUrl: images.director,
          },
          {
            id: 'quienes-somos',
            type: 'text',
            variant: 'manifesto',
            heading: 'Quiénes somos',
            body:
              'En la academia enseñamos **pasarela**. Como productora, hacemos **Miss Temuco**, **Miss Universo Temuco/Loncoche/Pucón** y, junto a la Ilustre Municipalidad de Temuco y los locales de avenida Alemania, recuperamos la **Fiesta de Primavera·Verano**.',
            style: { spacing: 'lg' },
          },
          {
            id: 'hitos',
            type: 'timeline',
            variant: 'reel',
            heading: 'Nuestro recorrido',
            items: [
              {
                date: 'Abril 2025',
                title: 'La primera gala de Miss Universe Temuco',
                text: 'Bajo la dirección de Carolina Riffo, la gala final se celebra el 28 de abril en el Teatro Municipal de Temuco.',
              },
              {
                date: '2026',
                title: 'Mejor Directora',
                text: 'Carolina Riffo recibe el reconocimiento a la Mejor Directora de Miss Universe Chile 2026.',
                imageUrl: images.directorClose,
              },
              {
                date: 'Mayo 2026',
                title: 'Nuestras reinas',
                text: 'Krishna Sandoval es coronada Miss Universo Temuco 2026 y Victoria Jiménez, Miss Universo Loncoche 2026.',
                imageUrl: images.winnerTemuco,
              },
              {
                date: 'Agosto 2026',
                title: 'Dos finalistas nacionales',
                text: 'Krishna Sandoval y Victoria Jiménez quedan entre las 13 finalistas de Miss Universo Chile 2026.',
                imageUrl: images.winnerLoncoche,
              },
              {
                date: 'Hoy',
                title: 'La fiesta vuelve a Temuco',
                text: 'Junto a la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperamos la Fiesta de Primavera·Verano.',
                imageUrl: images.spring,
              },
              {
                date: '2027',
                title: 'Miss Temuco 2027',
                text: 'La convocatoria está abierta. El certamen es parte del Primer Festival Temuco 2027, el 5 y 6 de febrero en el Estadio Germán Becker.',
                imageUrl: images.star,
              },
            ],
            style: { background: 'muted' },
          },
          {
            id: 'cierre',
            type: 'cta',
            variant: 'finale',
            title: 'Súmate a la academia',
            text: 'Aprende pasarela con el equipo que produce Miss Universo Temuco/Loncoche/Pucón.',
            buttonLabel: 'Llenar la ficha',
            buttonHref: enrollHref,
            secondaryLabel: 'Escríbenos',
            secondaryHref: pageLink(PAGE.contact),
          },
        ],
      ),
      page(
        PAGE.contact,
        'Contacto',
        'contacto',
        'Contacto y WhatsApp · CR Producciones, Temuco',
        'Escríbele a CR Producciones por WhatsApp, síguenos en Instagram o déjanos un mensaje: academia de modelaje y certámenes.',
        [
          {
            id: 'portada',
            type: 'hero',
            variant: 'poster',
            eyebrow: 'Contacto',
            title: 'Hablemos',
            subtitle: 'Escríbenos por WhatsApp, síguenos en Instagram o déjanos un mensaje y te respondemos.',
            imageUrl: images.runwaySide,
            ctaLabel: 'Escribir por WhatsApp',
            ctaHref: wsAcademy,
          },
          {
            id: 'contacto',
            type: 'contact',
            variant: 'split',
            heading: 'Escríbenos',
            text: `Academia e información general: WhatsApp ${nb(CR_CONTACT.academyPhone)}. Certámenes: WhatsApp ${nb(CR_CONTACT.pageantPhone)}.`,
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
              { label: 'Convocatoria de Miss Temuco 2027', href: CR_CONTACT.missTemucoSite, icon: 'globe' },
              { label: 'Instagram de CR Producciones', href: CR_CONTACT.instagram, icon: 'camera' },
              { label: 'Instagram de Miss Universo Temuco', href: CR_CONTACT.missUniverseInstagram, icon: 'camera' },
              { label: 'Instagram de la Fiesta de Primavera', href: CR_CONTACT.springInstagram, icon: 'camera' },
              { label: 'Sitio de Miss Universo Temuco', href: CR_CONTACT.missUniverseSite, icon: 'globe' },
              { label: 'Sitio de la Fiesta de Primavera·Verano', href: CR_CONTACT.springSite, icon: 'globe' },
              // Sin el número: el bloque de contacto de arriba ya lo muestra, y en 280 px no cabe en una línea.
              { label: 'WhatsApp de la academia', href: wsAcademy, icon: 'phone' },
              { label: 'WhatsApp de certámenes', href: wsPageants, icon: 'phone' },
            ],
            style: { background: 'muted' },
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
      tagline: '',
      ctaLabel: 'Inscríbete',
      ctaHref: enrollHref,
      menuMode: 'auto',
      showSocial: false,
    },
    footer: {
      layout: 'big',
      style: 'primary',
      about: 'Academia de modelaje y productora de certámenes de belleza y eventos, dirigida por Carolina Riffo, Mejor Directora de Miss Universe Chile 2026.',
      columns: [
        {
          id: 'certamenes',
          title: 'Certámenes',
          links: [
            { id: 'miss-temuco', label: 'Miss Temuco 2027', href: CR_CONTACT.missTemucoSite, newTab: true },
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
    // Solo el ícono: con texto al lado tapaba los botones de la portada en el celular.
    whatsapp: { enabled: true, number: CR_CONTACT.academyPhone, message: 'Hola, quiero información sobre CR Producciones', label: '' },
  };

  return { document: siteDocumentSchema.parse(raw), theme: CR_THEME };
}
