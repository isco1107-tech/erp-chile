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
 *   Victoria Jimenez, Miss Universo Loncoche), la directora Carolina Riffo
 *   («CEO-CR Producciones», «Mejor Directora Miss Universe Chile 2026»),
 *   WhatsApp +56 9 8990 1046 e Instagram @missuniversetemuco.
 * - fiestaprimaveraverano.online (micrositio de la fiesta): CR Producciones,
 *   la Ilustre Municipalidad de Temuco y los locales de avenida Alemania
 *   recuperan la Fiesta de la Primavera; Instagram @fiestaprimaveratco.
 * - crproducciones.online (sitio de la academia): clases de pasarela,
 *   WhatsApp +56 9 6593 1533.
 * - Instagram @cr.producciones.modelaje.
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
  /** Victoria Jimenez, Miss Universo Loncoche 2026. */
  winnerLoncoche: string;
  /** Logo de Miss Universe Temuco sobre negro, en 4:3. */
  missUniverse: string;
  /** Afiche de la Fiesta de Primavera·Verano Temuco, en 4:3. */
  spring: string;
  /** Auspiciadores de la Fiesta de la Primavera, con el nombre que publicó la productora. Sin logos no hay sección. */
  sponsors: Array<{ url: string; name: string }>;
}

export const CR_ALTS: Record<Exclude<keyof CrImages, 'sponsors'>, string> = {
  logo: 'CR Producciones',
  logoBadge: 'CR Producciones',
  director: 'Carolina Riffo, directora de CR Producciones, con el reconocimiento a la Mejor Directora en el escenario de Miss Universe Chile 2026',
  directorClose: 'Carolina Riffo sostiene el reconocimiento a la Mejor Directora de Miss Universe Chile 2026',
  winnerTemuco: 'Krishna Sandoval, Miss Universo Temuco 2026',
  winnerLoncoche: 'Victoria Jimenez, Miss Universo Loncoche 2026',
  missUniverse: 'Logo de Miss Universe Temuco',
  spring: 'Logo de la Fiesta de Primavera·Verano Temuco',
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
  animation: 'fade',
  cardStyle: 'bordered',
  headingWeight: 'regular',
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

  const academyBlocks: Array<Record<string, unknown>> = [
    {
      id: 'portada',
      type: 'hero',
      variant: 'minimal',
      eyebrow: 'Academia de modelaje',
      title: 'Aprende pasarela con CR Producciones',
      subtitle:
        'Clases de pasarela con el equipo que produce Miss Universo Temuco/Loncoche/Pucón. Completa la ficha y te contactamos para confirmar tu grupo y horario.',
      ctaLabel: 'Completar la ficha',
      ctaHref: '', // se completa abajo con el ancla de la ficha
      secondaryLabel: 'Escríbenos por WhatsApp',
      secondaryHref: wsAcademy,
      style: { background: 'primary', spacing: 'lg' },
    },
    {
      id: 'pasos',
      type: 'steps',
      variant: 'cards',
      heading: 'Así te inscribes',
      intro: 'En tres pasos, desde tu celular.',
      items: [
        { title: 'Completa tu ficha', text: 'Llena el formulario de esta página con tus datos y los de tu contacto de emergencia.' },
        { title: 'Te contactamos', text: 'Revisamos tu inscripción y te llamamos o escribimos para confirmar tu grupo y horario.' },
        { title: 'Comienzas tus clases', text: 'Te sumas a las clases de pasarela de la academia de CR Producciones.' },
      ],
    },
    { ...enrollForm, style: { background: 'muted' } },
    {
      id: 'dudas',
      type: 'faq',
      variant: 'accordion',
      heading: 'Preguntas frecuentes',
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

  const raw = {
    pages: [
      page(PAGE.home, 'Inicio', '', CR_SITE.seoTitle, CR_SITE.seoDescription, [
        {
          id: 'portada',
          type: 'hero',
          variant: 'split',
          eyebrow: 'Academia de modelaje · Certámenes · Eventos',
          title: 'Tu camino a la pasarela empieza aquí',
          subtitle:
            'En CR Producciones enseñamos pasarela y producimos certámenes de belleza y eventos. Nos dirige Carolina Riffo, Mejor Directora de Miss Universe Chile 2026.',
          imageUrl: images.director,
          ctaLabel: 'Inscríbete en la academia',
          ctaHref: enrollHref,
          secondaryLabel: 'Conoce los certámenes',
          secondaryHref: pageLink(PAGE.pageants),
          style: { background: 'primary', spacing: 'lg' },
        },
        {
          id: 'cinta',
          type: 'marquee',
          variant: 'scroll',
          speed: 'slow',
          items: [
            { text: 'Academia de modelaje' },
            { text: 'Clases de pasarela' },
            { text: 'Miss Universo Temuco/Loncoche/Pucón' },
            { text: 'Fiesta de Primavera·Verano Temuco' },
            { text: 'Producción de certámenes y eventos' },
          ],
          style: { background: 'accent', spacing: 'sm' },
        },
        {
          id: 'servicios',
          type: 'features',
          variant: 'cards',
          columns: '3',
          heading: 'Lo que hacemos',
          intro: 'Una academia y una productora: preparamos a quienes suben a la pasarela y producimos los escenarios donde brillan.',
          items: [
            {
              icon: 'graduation-cap',
              title: 'Academia de modelaje',
              text: 'Clases de pasarela para desfilar con seguridad y presencia. La inscripción es en línea y te contactamos para confirmar tu grupo.',
              href: pageLink(PAGE.academy),
            },
            {
              icon: 'award',
              title: 'Certámenes de belleza',
              text: 'Producimos Miss Universo Temuco/Loncoche/Pucón, la plataforma para representar a la ciudad en el certamen nacional.',
              href: pageLink(PAGE.pageants),
            },
            {
              icon: 'sparkles',
              title: 'Eventos para la ciudad',
              text: 'Junto a la Ilustre Municipalidad de Temuco recuperamos la Fiesta de Primavera·Verano: su reina, los carros alegóricos y la fiesta de toda la ciudad.',
              href: pageLink(PAGE.pageants),
            },
          ],
        },
        {
          id: 'reinas',
          type: 'team',
          variant: 'portrait',
          heading: 'Nuestras reinas 2026',
          intro: 'Coronadas en Miss Universo Temuco/Loncoche/Pucón, una producción de CR Producciones.',
          items: [
            { name: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026', photoUrl: images.winnerTemuco, bio: '' },
            { name: 'Victoria Jimenez', role: 'Miss Universo Loncoche 2026', photoUrl: images.winnerLoncoche, bio: '' },
          ],
        },
        {
          id: 'invitacion',
          type: 'cta',
          variant: 'band',
          title: '¿Lista para subirte a la pasarela?',
          text: 'Completa la ficha de inscripción en línea y te contactamos para confirmar tu grupo y horario.',
          buttonLabel: 'Quiero inscribirme',
          buttonHref: enrollHref,
          secondaryLabel: 'Escríbenos por WhatsApp',
          secondaryHref: wsAcademy,
          style: { background: 'primary' },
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
            variant: 'minimal',
            eyebrow: 'Certámenes y eventos',
            title: 'Escenarios para brillar en La Araucanía',
            subtitle:
              'Producimos Miss Universo Temuco/Loncoche/Pucón y, junto a la Ilustre Municipalidad de Temuco, la Fiesta de Primavera·Verano. Cada certamen recibe sus postulaciones en su propio sitio.',
            style: { background: 'primary', spacing: 'lg' },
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
            type: 'team',
            variant: 'portrait',
            heading: 'Ganadoras 2026',
            items: [
              { name: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026', photoUrl: images.winnerTemuco, bio: '' },
              { name: 'Victoria Jimenez', role: 'Miss Universo Loncoche 2026', photoUrl: images.winnerLoncoche, bio: '' },
            ],
            style: { background: 'muted' },
          },
          {
            id: 'proceso',
            type: 'steps',
            variant: 'horizontal',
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
            variant: 'standard',
            imageSide: 'right',
            eyebrow: 'Una tradición que vuelve',
            heading: 'Fiesta de Primavera·Verano Temuco',
            body:
              'Temuco vuelve a florecer: la Reina de la Primavera, los carros alegóricos y la fiesta de toda la ciudad.\n\nCR Producciones, la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperan esta celebración con el mismo espíritu de siempre, para que una nueva generación de familias, candidatas y vecinos vuelva a vivirla.',
            imageUrl: images.spring,
            alt: CR_ALTS.spring,
            buttonLabel: 'Ver la fiesta y su convocatoria',
            buttonHref: CR_CONTACT.springSite,
            style: { background: 'muted' },
          },
          ...(images.sponsors.length > 0
            ? [
                {
                  id: 'auspiciadores',
                  type: 'logos',
                  variant: 'carousel',
                  backdrop: 'dark',
                  heading: 'Auspiciadores de la Fiesta de Primavera·Verano',
                  items: images.sponsors.map((sponsor) => ({ imageUrl: sponsor.url, alt: sponsor.name, href: '' })),
                },
              ]
            : []),
          {
            id: 'auspicios',
            type: 'cta',
            variant: 'banner',
            title: '¿Tu marca quiere ser parte?',
            text: 'Nuestros certámenes abren espacios de promoción para marcas, empresas y emprendedores. Conversemos sobre cómo auspiciar.',
            buttonLabel: 'Quiero auspiciar',
            buttonHref: wsSponsor,
            secondaryLabel: 'Ir a contacto',
            secondaryHref: pageLink(PAGE.contact),
            style: { background: 'primary' },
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
            variant: 'minimal',
            eyebrow: 'Nosotros',
            title: 'Somos CR Producciones',
            subtitle: 'Academia de modelaje y productora de certámenes de belleza y eventos, dirigida por Carolina Riffo.',
            style: { background: 'primary', spacing: 'lg' },
          },
          {
            id: 'quienes-somos',
            type: 'text',
            variant: 'sidebar',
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
          },
          {
            id: 'hitos',
            type: 'timeline',
            variant: 'vertical',
            heading: 'Hitos',
            items: [
              { date: '2026', title: 'Mejor Directora de Miss Universe Chile', text: 'Carolina Riffo recibe el reconocimiento a la Mejor Directora de Miss Universe Chile 2026.' },
              { date: '2026', title: 'Nuestras reinas', text: 'Krishna Sandoval es Miss Universo Temuco 2026 y Victoria Jimenez, Miss Universo Loncoche 2026.' },
              {
                date: 'Hoy',
                title: 'La Fiesta de Primavera·Verano vuelve a Temuco',
                text: 'Junto a la Ilustre Municipalidad de Temuco y los locales de avenida Alemania recuperamos la fiesta para una nueva generación.',
              },
            ],
            style: { background: 'muted' },
          },
          {
            id: 'invitacion',
            type: 'cta',
            variant: 'card',
            title: 'Súmate a la academia',
            text: 'Aprende pasarela con el equipo que produce Miss Universo Temuco/Loncoche/Pucón.',
            buttonLabel: 'Completar la ficha',
            buttonHref: enrollHref,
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
            variant: 'minimal',
            eyebrow: 'Contacto',
            title: 'Hablemos',
            subtitle: 'Escríbenos por WhatsApp, síguenos en Instagram o déjanos un mensaje y te respondemos.',
            style: { background: 'primary', spacing: 'lg' },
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
            style: { background: 'muted' },
          },
        ],
      ),
    ],
    header: {
      layout: 'classic',
      style: 'primary',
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
