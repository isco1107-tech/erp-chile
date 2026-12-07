import { blockAnchors } from '@/lib/web-sites/blocks';
import { pageLink, siteDocumentSchema, type SiteDocument } from '@/lib/web-sites/site';
import { parseTheme, type WebSiteTheme } from '@/lib/web-sites/theme';
import { whatsappHref } from '@/lib/web-sites/urls';

/**
 * Sitio web de CR Producciones (Temuco): academia de modelaje y productora de
 * certámenes, eventos y sesiones de fotos. Contenido puro que usa
 * `scripts/crear-sitio-cr-producciones.ts` para armarlo en el módulo «Sitios
 * web» de la propia empresa (modo guiado), con la ficha de inscripción
 * conectada a «Academia → Inscripciones».
 *
 * Nunca un dato inventado. Todo sale de lo que la empresa ya publicó (revisado
 * el 2026-12-06):
 * - Instagram @cr.producciones.modelaje: logo, nombramiento de la directora y
 *   de la academia como directorio de Teen Universe Chile en La Araucanía
 *   (28-11-2026), convocatoria a Miss Universo Temuco 2027 (26-11-2026),
 *   ChocolateAmargo como Official Fashion Partner (25-11-2026), editorial con
 *   el fotógrafo Victor Cid bajo su dirección (20-11-2026) y la sesión WILD
 *   FORMS en el Lago Colico (21-11-2026).
 * - missuniversotemuco.com (micrositio de la misma empresa en Aether):
 *   descripción del certamen, «Carolina Riffo · CEO-CR Producciones · Mejor
 *   Directora Miss Universe Chile 2026», ganadoras 2026 (Krishna Sandoval,
 *   Temuco; Victoria Jimenez, Loncoche), requisitos, recorrido a la corona,
 *   nota para auspiciadores, WhatsApp de contacto y el logo de la edición 2027.
 * - Instagram @carolina.riffo_ (sus reinas en Dreams Temuco, la gala nacional
 *   y la frase sobre el trabajo detrás de cada candidata), @universe_temuco_pucon_loncoche
 *   («¿Te atreves a brillar?», 06-10-2026) y @missearthtemuco (sesión
 *   producida por CR en el Pullman Vitacura, 30-08-2026).
 *
 * Lo que no se sabe NO se publica: horarios ni valores de la academia. El
 * correo y el teléfono salen de la ficha de la empresa (si están); la
 * dirección, solo si quien corre el script la pide (la de la ficha puede ser
 * la tributaria y no la de la academia). No se usan fotos de candidatas de
 * Teen Universe: son menores de edad.
 */

export const CR_SITE = {
  name: 'CR Producciones',
  slug: 'cr-producciones',
  seoTitle: 'CR Producciones · Academia de modelaje y certámenes en Temuco',
  seoDescription:
    'Academia de modelaje y productora de certámenes y eventos en Temuco. Dirigida por Carolina Riffo, a cargo de Miss Universo Temuco, Loncoche y Pucón.',
  /** WhatsApp publicado en missuniversotemuco.com, el micrositio de la empresa. */
  whatsapp: '+56989901046',
  instagram: 'https://www.instagram.com/cr.producciones.modelaje/',
  directorInstagram: 'https://www.instagram.com/carolina.riffo_/',
  pageantSite: 'https://missuniversotemuco.com/',
  teenInstagram: 'https://www.instagram.com/missteenuniverse.araucania/',
  pageantInstagram: 'https://www.instagram.com/universe_temuco_pucon_loncoche/',
} as const;

// ---------------------------------------------------------------------------
// Fotos: cada una con su archivo esperado en la carpeta `--fotos`, su texto
// alternativo y su crédito (va en el README de la carpeta de fotos; los textos
// del sitio nombran a fotógrafos y marcas donde corresponde).
// ---------------------------------------------------------------------------

export const CR_PHOTO_SLOTS = [
  'logo',
  'directora',
  'directora-retrato',
  'reinas',
  'reinas-panoramica',
  'reina-temuco',
  'reina-loncoche',
  'reinas-duo',
  'miss-universe-2027',
  'moda',
  'lago',
  'lago-b',
  'pullman',
  'teen-universe',
  'chocolateamargo',
  'compartir',
] as const;
export type CrPhotoSlot = (typeof CR_PHOTO_SLOTS)[number];

export interface CrPhoto {
  slot: CrPhotoSlot;
  /** Nombre del archivo en la carpeta de fotos (se compara sin la extensión). */
  file: string;
  alt: string;
  /** Crédito de la foto; vacío = no hace falta. */
  credit: string;
  /** De dónde salió, para quien revisa el script. */
  source: string;
}

export const CR_PHOTOS: readonly CrPhoto[] = [
  { slot: 'logo', file: 'logo.png', alt: 'Logo de CR Producciones', credit: '', source: 'Instagram @cr.producciones.modelaje (foto de perfil)' },
  {
    slot: 'directora',
    file: 'directora.jpg',
    alt: 'Carolina Riffo sostiene un trofeo en el escenario de Miss Universe 2026',
    credit: '',
    source: 'missuniversotemuco.com («Conoce a la directora»), recortada en 4:3 para que no se corte el rostro',
  },
  {
    slot: 'directora-retrato',
    file: 'directora-retrato.jpg',
    alt: 'Retrato de Carolina Riffo',
    credit: 'Vestuario: ChocolateAmargo',
    source: 'Instagram @carolina.riffo_ (30-11-2026, Bogotá), recortada al rostro para el círculo de la cita',
  },
  {
    slot: 'reinas',
    file: 'reinas-2026.jpg',
    alt: 'Reinas de belleza con vestuario de ChocolateAmargo',
    credit: 'Vestuario: ChocolateAmargo',
    source: 'Instagram @cr.producciones.modelaje (25-11-2026, publicación de ChocolateAmargo como Official Fashion Partner)',
  },
  {
    slot: 'reinas-panoramica',
    file: 'reinas-2026-panoramica.jpg',
    alt: 'Reinas de belleza con vestuario de ChocolateAmargo',
    credit: 'Vestuario: ChocolateAmargo',
    source: 'La misma foto de «reinas», recortada en 21:9 para que la portada no corte coronas ni rostros',
  },
  { slot: 'reina-temuco', file: 'reina-temuco-2026.jpg', alt: 'Krishna Sandoval, Miss Universo Temuco 2026', credit: '', source: 'missuniversotemuco.com (ganadoras 2026)' },
  { slot: 'reina-loncoche', file: 'reina-loncoche-2026.jpg', alt: 'Victoria Jimenez, Miss Universo Loncoche 2026', credit: '', source: 'missuniversotemuco.com (ganadoras 2026)' },
  {
    slot: 'reinas-duo',
    file: 'reinas-2026-duo.jpg',
    alt: 'Krishna Sandoval y Victoria Jimenez, Miss Universo Temuco y Miss Universo Loncoche 2026',
    credit: '',
    source: 'Los dos retratos de las ganadoras 2026 (missuniversotemuco.com), lado a lado en 16:10',
  },
  {
    slot: 'miss-universe-2027',
    file: 'miss-universe-temuco-2027.jpg',
    alt: 'Logo de Miss Universe Temuco 2027',
    credit: '',
    source: 'missuniversotemuco.com (portada), centrado sobre el negro de la marca',
  },
  {
    slot: 'moda',
    file: 'moda-chocolateamargo.jpg',
    alt: 'Editorial de moda para ChocolateAmargo en Temuco',
    credit: 'Fotografía: Victor Cid · Dirección: CR Producciones',
    source: 'Instagram @cr.producciones.modelaje (20-11-2026)',
  },
  {
    slot: 'lago',
    file: 'lago-colico.jpg',
    alt: 'Sesión WILD FORMS en el Lago Colico con vestuario de ChocolateAmargo',
    credit: 'Fotografía: @luz.camarayclic · WILD FORMS x @tezz.films',
    source: 'Instagram @cr.producciones.modelaje (21-11-2026)',
  },
  {
    slot: 'lago-b',
    file: 'lago-colico-b.jpg',
    alt: 'Retrato de la sesión WILD FORMS en el Lago Colico',
    credit: 'Fotografía: @luz.camarayclic · WILD FORMS x @tezz.films',
    source: 'Instagram @cr.producciones.modelaje (21-11-2026)',
  },
  {
    slot: 'pullman',
    file: 'pullman-vitacura.jpg',
    alt: 'Sesión de Miss Earth Temuco 2026 en el Pullman Vitacura',
    credit: 'Producción audiovisual: CR Producciones · Maquillaje: @leidypro.makeup',
    source: 'Instagram @missearthtemuco (30-08-2026)',
  },
  {
    slot: 'teen-universe',
    file: 'teen-universe.jpg',
    alt: 'Certificado de nombramiento de Carolina Riffo como directora oficial de franquicia de Teen Universe Chile en La Araucanía',
    credit: '',
    source: 'Instagram @cr.producciones.modelaje (28-11-2026), entero sobre un fondo 4:3',
  },
  {
    slot: 'chocolateamargo',
    file: 'chocolateamargo.jpg',
    alt: 'ChocolateAmargo, Official Fashion Partner de Miss Universo Temuco',
    credit: '',
    source: 'Instagram @cr.producciones.modelaje (25-11-2026)',
  },
  {
    slot: 'compartir',
    file: 'compartir.jpg',
    alt: 'Reinas de belleza con vestuario de ChocolateAmargo',
    credit: 'Vestuario: ChocolateAmargo',
    source: 'La misma foto de «reinas» en 1200×630: es la imagen que muestran WhatsApp y Facebook al compartir el enlace del sitio',
  },
];

/** Casilla de una foto según el nombre del archivo (sin importar mayúsculas ni extensión). */
export function crSlotFromFile(fileName: string): CrPhotoSlot | null {
  const base = (name: string) =>
    name
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/, '')
      .trim();
  const wanted = base(fileName.split(/[\\/]/).pop() ?? '');
  return CR_PHOTOS.find((photo) => base(photo.file) === wanted)?.slot ?? null;
}

// ---------------------------------------------------------------------------
// Estilo: negro y oro, como el logo.
// ---------------------------------------------------------------------------

export const CR_THEME: WebSiteTheme = parseTheme({
  primary: '#120e0a',
  accent: '#a98530',
  background: '#fbf7f0',
  text: '#1f1b16',
  font: 'raleway',
  headingFont: 'playfair',
  // Glamour: formas redondeadas, botones con brillo, tarjetas con sombra y
  // secciones que entran con un acercamiento al bajar.
  radius: 'round',
  buttonStyle: 'glow',
  headingCase: 'normal',
  spacing: 'airy',
  width: 'wide',
  animation: 'zoom',
  cardStyle: 'shadow',
  headingWeight: 'regular',
});

// ---------------------------------------------------------------------------
// Armado del sitio
// ---------------------------------------------------------------------------

export interface CrSiteInput {
  /** URL de cada foto ya subida a la biblioteca del sitio; la que falte se omite. */
  photos: Partial<Record<CrPhotoSlot, string>>;
  /** Nombres exactos de los grupos activos de la academia: si hay, son las opciones de la ficha. */
  academyGroups?: string[];
  /** Datos de la ficha de la empresa: se publican solo los que vienen (la dirección, solo si se pidió). */
  contact?: { email?: string | null; phone?: string | null; address?: string | null };
  /** El formulario de cotización abre una oportunidad en el CRM (si la empresa tiene el embudo). */
  quotesToCrm?: boolean;
  /** WhatsApp de contacto (por omisión, el del micrositio). */
  whatsapp?: string;
}

/** Enlace a una página del sitio (y a una de sus secciones), resuelto al final con las anclas reales. */
const to = (pageId: string, blockId?: string) => `@@${pageId}${blockId ? `#${blockId}` : ''}`;
const LINK_TOKEN = /^@@([a-z0-9-]+)(?:#([a-z0-9-]+))?$/;

function mapStrings<T>(value: T, fn: (text: string) => string): T {
  if (typeof value === 'string') return fn(value) as T;
  if (Array.isArray(value)) return value.map((item: unknown) => mapStrings(item, fn)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, fn)])) as T;
  return value;
}

const FIELD = (field: { id: string; kind: string; label: string; role?: string; required?: boolean; help?: string; options?: string[] }) => ({
  role: '',
  required: false,
  help: '',
  options: [],
  ...field,
});

export function buildCrSite(input: CrSiteInput): { document: SiteDocument; theme: WebSiteTheme } {
  const photo = (slot: CrPhotoSlot) => input.photos[slot] ?? '';
  const info = (slot: CrPhotoSlot) => CR_PHOTOS.find((entry) => entry.slot === slot)!;
  const alt = (slot: CrPhotoSlot) => (photo(slot) ? info(slot).alt : '');
  const imagesOf = (slots: CrPhotoSlot[]) => slots.filter((slot) => photo(slot)).map((slot) => ({ url: photo(slot), alt: info(slot).alt, caption: info(slot).credit }));

  const whatsapp = (input.whatsapp ?? CR_SITE.whatsapp).trim();
  const wa = (message: string) => whatsappHref(whatsapp, message) ?? '';
  const email = input.contact?.email?.trim() ?? '';
  const phone = input.contact?.phone?.trim() ?? '';
  const address = input.contact?.address?.trim() ?? '';

  const groups = [...new Set((input.academyGroups ?? []).map((name) => name.trim()).filter((name) => name && name.length <= 80))].slice(0, 11);
  const interest = groups.length
    ? FIELD({ id: 'grupo', kind: 'select', label: 'Grupo que te interesa', role: 'group', options: [...groups, 'Aún no lo sé'] })
    : FIELD({ id: 'interes', kind: 'select', label: '¿Qué te interesa?', role: 'group', options: ['Academia de modelaje', 'Preparación para certámenes', 'Aún no lo sé'] });

  const contactBlock = (id: string, heading: string, text: string) => ({
    id,
    type: 'contact',
    heading,
    text,
    email,
    phone,
    whatsapp,
    address,
    showForm: true,
    showMap: Boolean(address),
    destination: 'inbox',
    inboxTag: 'contacto',
    variant: 'split',
  });

  const pages = [
    {
      id: 'inicio',
      title: 'Inicio',
      slug: '',
      blocks: [
        {
          id: 'ini-portada',
          type: 'hero',
          variant: 'full',
          // Foto a todo el ancho con pétalos y destellos dorados que caen, y borde en curva.
          style: { pattern: 'petals', shape: 'curve' },
          eyebrow: 'Academia de modelaje · Certámenes · Eventos',
          title: '¿Te atreves a brillar?',
          subtitle:
            'Te acompañamos, te preparamos y potenciamos todo lo que llevas dentro. Somos una academia de modelaje y productora de certámenes en Temuco, dirigida por Carolina Riffo, Mejor Directora Miss Universe Chile 2026.',
          imageUrl: photo('reinas-panoramica'),
          ctaLabel: 'Inscríbete en la academia',
          ctaHref: to('academia', 'aca-ficha'),
          secondaryLabel: 'Conoce los certámenes',
          secondaryHref: to('certamenes'),
        },
        {
          id: 'ini-cinta',
          type: 'marquee',
          variant: 'big',
          speed: 'normal',
          style: { background: 'primary', shape: 'wave' },
          items: [
            { text: 'Academia de modelaje' },
            { text: 'Miss Universo Temuco' },
            { text: 'Miss Universo Loncoche' },
            { text: 'Miss Universo Pucón' },
            { text: 'Teen Universe Araucanía' },
            { text: 'Producción de eventos' },
            { text: 'Sesiones de fotos y moda' },
            { text: 'Preparación de candidatas' },
            { text: 'Temuco · La Araucanía' },
          ],
        },
        {
          id: 'ini-quienes',
          type: 'text',
          variant: 'lead',
          style: { background: 'soft', pattern: 'rings' },
          heading: 'Quiénes somos',
          body:
            'CR Producciones es una academia de modelaje y una productora de certámenes de belleza, eventos y sesiones de fotos con base en Temuco. Dirigimos Miss Universo Temuco, Loncoche y Pucón, y junto a nuestra directora, Carolina Riffo, somos el directorio oficial de Teen Universe Chile en La Araucanía.\n\nDetrás de cada candidata hay un equipo de profesionales, una familia y una comunidad que la acompaña. Trabajamos junto a diseñadores, fotógrafos y marcas para que cada una muestre lo mejor de sí.',
        },
        {
          id: 'ini-servicios',
          type: 'features',
          variant: 'overlay',
          columns: '2',
          heading: 'Lo que hacemos',
          intro: 'Formación, certámenes y producción: todo con el mismo equipo.',
          items: [
            {
              title: 'Academia de modelaje',
              text: 'Para quienes sueñan con la pasarela, la fotografía y los certámenes. Inscríbete en línea y te contactamos para confirmar tu grupo y horario.',
              imageUrl: photo('lago-b'),
              icon: 'graduation-cap',
              href: to('academia'),
            },
            {
              title: 'Preparación para certámenes',
              text: 'Te acompañamos, te preparamos y potenciamos todo lo que llevas dentro, con un equipo de profesionales detrás de cada candidata.',
              imageUrl: photo('reina-temuco'),
              icon: 'award',
              href: to('certamenes'),
            },
            {
              title: 'Certámenes de belleza',
              text: 'Dirigimos Miss Universo Temuco, Loncoche y Pucón, y somos el directorio oficial de Teen Universe Chile en La Araucanía.',
              imageUrl: photo('reina-loncoche'),
              icon: 'star',
              href: to('certamenes'),
            },
            {
              title: 'Producción de eventos y sesiones',
              text: 'Dirigimos sesiones de fotos y producimos eventos junto a diseñadores, fotógrafos y marcas.',
              imageUrl: photo('pullman'),
              icon: 'camera',
              href: to('producciones'),
            },
          ],
        },
        {
          id: 'ini-cifras',
          type: 'stats',
          variant: 'cards',
          style: { background: 'gradient', pattern: 'petals', shape: 'wave' },
          items: [
            { value: '2026', label: 'Carolina Riffo, Mejor Directora Miss Universe Chile' },
            { value: '2', label: 'Reinas coronadas en 2026: Temuco y Loncoche' },
            { value: '3', label: 'Comunas con Miss Universo: Temuco, Loncoche y Pucón' },
          ],
        },
        {
          id: 'ini-directora',
          type: 'split',
          variant: 'circle',
          imageSide: 'left',
          eyebrow: 'Quién está a cargo',
          heading: 'Carolina Riffo, directora y CEO',
          body:
            'Carolina Riffo es la CEO de CR Producciones y la directora de Miss Universo Temuco, Loncoche y Pucón. En 2026 fue reconocida como **Mejor Directora Miss Universe Chile**, y ese mismo año fue nombrada directora oficial de franquicia de Teen Universe Chile para La Araucanía.\n\n«Sabemos todo el trabajo que hay detrás de cada candidata: de todo un equipo de profesionales, de la familia, del apoyo de los amigos y del cariño de todo un país».',
          imageUrl: photo('directora'),
          alt: alt('directora'),
          buttonLabel: 'Conoce su trayectoria',
          buttonHref: to('nosotros'),
        },
        {
          id: 'ini-testimonio',
          type: 'testimonials',
          variant: 'spotlight',
          style: { background: 'soft', shape: 'curve' },
          heading: 'Lo que dicen de nosotros',
          items: [
            {
              quote: 'Gracias a CR Producciones por esta hermosa oportunidad de mostrar nuestro trabajo en tan hermoso certamen.',
              author: 'ChocolateAmargo',
              role: 'Diseñadora nacional · Official Fashion Partner de Miss Universo Temuco',
              photoUrl: photo('chocolateamargo'),
            },
          ],
        },
        {
          id: 'ini-2027',
          type: 'cta',
          variant: 'split',
          style: { background: 'gradient', pattern: 'petals', shape: 'curve' },
          title: 'Miss Universo Temuco 2027: inscripciones abiertas',
          text: 'Buscamos mujeres con carácter, propósito y ganas de brillar, que quieran representar a su comunidad y llevar su historia más lejos de lo que imaginan.',
          buttonLabel: 'Postula en el sitio oficial',
          buttonHref: CR_SITE.pageantSite,
          secondaryLabel: 'Ver el camino a la corona',
          secondaryHref: to('certamenes', 'cer-camino'),
          imageUrl: photo('miss-universe-2027'),
        },
        contactBlock(
          'ini-contacto',
          'Contacto',
          'Escríbenos para inscribirte en la academia, postular a un certamen o cotizar la producción de tu evento.'
        ),
      ],
    },
    {
      id: 'academia',
      title: 'Academia',
      slug: 'academia',
      seoTitle: 'Academia de modelaje en Temuco · CR Producciones',
      seoDescription:
        'Inscríbete en la academia de modelaje de CR Producciones, directorio oficial de Teen Universe Chile en La Araucanía. Completa tu ficha en línea.',
      blocks: [
        {
          id: 'aca-portada',
          type: 'hero',
          variant: 'full',
          style: { pattern: 'petals', shape: 'curve' },
          eyebrow: 'Academia de modelaje',
          title: 'La academia de CR Producciones',
          subtitle:
            'La academia y su directora, Carolina Riffo, son el directorio oficial de Teen Universe Chile en La Araucanía. Completa tu ficha en línea y te escribimos para confirmar tu grupo y horario.',
          imageUrl: photo('moda'),
          ctaLabel: 'Completar mi inscripción',
          ctaHref: to('academia', 'aca-ficha'),
          secondaryLabel: 'Escríbenos por WhatsApp',
          secondaryHref: wa('Hola, quiero información sobre la academia de modelaje de CR Producciones.'),
        },
        {
          id: 'aca-pasos',
          type: 'steps',
          variant: 'cards',
          style: { background: 'soft', pattern: 'dots', shape: 'wave' },
          heading: 'Cómo inscribirte',
          items: [
            {
              title: 'Completa tu ficha',
              text: 'Tus datos, tu fecha de nacimiento y un contacto de emergencia. Si eres menor de edad, agrega los datos de tu madre, padre o apoderado.',
            },
            { title: 'Revisamos tu inscripción', text: 'El equipo de la academia revisa cada ficha y te contacta.' },
            { title: 'Confirmamos tu grupo', text: 'Te contamos en qué grupo quedas, sus horarios y todo lo que necesitas para empezar.' },
          ],
        },
        {
          id: 'aca-ficha',
          type: 'form',
          variant: 'steps',
          heading: 'Ficha de inscripción',
          intro: 'Completa tus datos y te contactaremos para confirmar tu grupo y horario. Los campos marcados son obligatorios.',
          purpose: 'enrollment',
          destination: 'academy',
          inboxTag: 'academia',
          consent: 'checkbox',
          submitLabel: 'Enviar inscripción',
          successTitle: '¡Recibimos tu inscripción!',
          successText: 'Revisaremos tu ficha y te escribiremos para confirmar tu grupo y horario. Gracias por confiar en CR Producciones.',
          highlights: ['Directorio oficial de Teen Universe Chile en La Araucanía', 'Dirigida por Carolina Riffo, Mejor Directora Miss Universe Chile 2026'],
          fields: [
            FIELD({ id: 'nombre', kind: 'text', label: 'Nombre completo', role: 'name', required: true }),
            FIELD({ id: 'rut', kind: 'rut', label: 'RUT', role: 'rut', required: true }),
            FIELD({ id: 'nacimiento', kind: 'date', label: 'Fecha de nacimiento', role: 'birthDate', required: true }),
            FIELD({ id: 'telefono', kind: 'phone', label: 'Teléfono o WhatsApp', role: 'phone', required: true }),
            FIELD({ id: 'correo', kind: 'email', label: 'Correo electrónico', role: 'email' }),
            FIELD({ id: 'comuna', kind: 'text', label: 'Comuna donde vives', role: 'address' }),
            interest,
            FIELD({ id: 'experiencia', kind: 'choice', label: '¿Tienes experiencia en modelaje o certámenes?', options: ['Sí', 'No'] }),
            FIELD({ id: 'emergencia-nombre', kind: 'text', label: 'Contacto de emergencia', help: 'Nombre de quien podemos llamar si lo necesitas.', role: 'emergencyContactName', required: true }),
            FIELD({ id: 'emergencia-fono', kind: 'phone', label: 'Teléfono de emergencia', role: 'emergencyContactPhone', required: true }),
            FIELD({ id: 'apoderado', kind: 'text', label: 'Nombre de tu madre, padre o apoderado', help: 'Solo si eres menor de edad.', role: 'guardianName' }),
            FIELD({ id: 'apoderado-fono', kind: 'phone', label: 'Teléfono del apoderado', help: 'Solo si eres menor de edad.', role: 'guardianPhone' }),
            FIELD({ id: 'apoderado-correo', kind: 'email', label: 'Correo del apoderado', help: 'Opcional.', role: 'guardianEmail' }),
            FIELD({ id: 'imagen', kind: 'checkbox', label: 'Autorizo el uso de mi imagen en fotos y videos de la academia', role: 'photoConsent' }),
            FIELD({ id: 'mensaje', kind: 'longtext', label: '¿Por qué quieres ser parte de la academia?', role: 'message' }),
          ],
        },
        {
          id: 'aca-preguntas',
          type: 'faq',
          variant: 'split',
          style: { shape: 'curve' },
          heading: 'Preguntas frecuentes',
          items: [
            {
              question: '¿Qué pasa después de enviar la ficha?',
              answer: 'Tu inscripción queda en revisión. El equipo de la academia te contactará para confirmar tu grupo y horario.',
            },
            {
              question: '¿Cuánto cuesta y cuáles son los horarios?',
              answer: 'Te los contamos al confirmar tu grupo. Si quieres saberlo antes de inscribirte, escríbenos por WhatsApp.',
            },
            {
              question: '¿Y si soy menor de edad?',
              answer: 'Completa en la ficha el nombre y el teléfono de tu madre, padre o apoderado: los necesitamos para revisar tu inscripción.',
            },
            {
              question: '¿Qué relación tiene la academia con los certámenes?',
              answer:
                'La academia y su directora son el directorio oficial de Teen Universe Chile en La Araucanía, y Carolina Riffo dirige Miss Universo Temuco, Loncoche y Pucón.',
            },
            {
              question: '¿Para qué usan mis datos?',
              answer: 'Solo para gestionar tu inscripción en la academia. Antes de enviar la ficha puedes leer el aviso de privacidad.',
            },
          ],
        },
        {
          id: 'aca-dudas',
          type: 'cta',
          variant: 'band',
          style: { background: 'gradient', pattern: 'petals' },
          title: '¿Tienes dudas antes de inscribirte?',
          text: 'Escríbenos por WhatsApp y conversamos.',
          buttonLabel: 'Escribir por WhatsApp',
          buttonHref: wa('Hola, quiero información sobre la academia de modelaje de CR Producciones.'),
        },
      ],
    },
    {
      id: 'certamenes',
      title: 'Certámenes',
      slug: 'certamenes',
      seoTitle: 'Miss Universo Temuco, Loncoche y Pucón · CR Producciones',
      seoDescription:
        'Miss Universo Temuco, Loncoche y Pucón y Teen Universe Chile en La Araucanía. Inscripciones abiertas para Miss Universo Temuco 2027.',
      blocks: [
        {
          id: 'cer-portada',
          type: 'hero',
          variant: 'full',
          style: { pattern: 'petals', shape: 'curve' },
          eyebrow: 'Certámenes de belleza',
          title: 'Miss Universo Temuco, Loncoche y Pucón',
          subtitle:
            'Un certamen regional de alto impacto que busca destacar la belleza, inteligencia y empoderamiento de las mujeres, y una plataforma única para representar a su ciudad en el certamen nacional.',
          imageUrl: photo('reinas'),
          ctaLabel: 'Postula a Miss Universo 2027',
          ctaHref: CR_SITE.pageantSite,
          secondaryLabel: 'Ver el camino a la corona',
          secondaryHref: to('certamenes', 'cer-camino'),
        },
        {
          id: 'cer-reinas',
          type: 'team',
          variant: 'circles',
          style: { background: 'soft', pattern: 'rings', shape: 'wave' },
          heading: 'Nuestras reinas 2026',
          items: [
            { name: 'Krishna Sandoval', role: 'Miss Universo Temuco 2026', photoUrl: photo('reina-temuco') },
            { name: 'Victoria Jimenez', role: 'Miss Universo Loncoche 2026', photoUrl: photo('reina-loncoche') },
          ],
        },
        {
          id: 'cer-2027',
          type: 'split',
          variant: 'circle',
          imageSide: 'right',
          eyebrow: 'Miss Universo 2027',
          heading: 'Buscamos mujeres con carácter y propósito',
          body:
            'Comenzó el camino hacia Miss Universe 2027 en Temuco y Loncoche. Buscamos mujeres con carácter, propósito y ganas de brillar, que quieran representar a su comunidad y llevar su historia más lejos de lo que imaginan.\n\n## Requisitos para postular\n- Tener al menos 18 años\n- Ser chilena\n- Subir una foto tuya al inscribirte',
          imageUrl: photo('miss-universe-2027'),
          alt: alt('miss-universe-2027'),
          buttonLabel: 'Inscríbete en missuniversotemuco.com',
          buttonHref: CR_SITE.pageantSite,
        },
        {
          id: 'cer-camino',
          type: 'steps',
          variant: 'timeline',
          style: { background: 'primary', pattern: 'petals', shape: 'curve' },
          heading: 'Tu camino a la corona',
          items: [
            { title: 'Postulación', text: 'Llena el formulario con tus datos de contacto y cuéntanos por qué quieres participar.' },
            { title: 'Casting', text: 'La organización revisa cada ficha y te avisa por llamado, correo o WhatsApp si quedaste preseleccionada.' },
            { title: 'Candidatas oficiales', text: 'Preparación junto al equipo de producción.' },
            { title: 'Gala final', text: 'La noche del certamen. Fecha por anunciar.' },
            { title: 'Coronación', text: 'Una de ellas recibe la corona.' },
          ],
        },
        {
          id: 'cer-teen',
          type: 'split',
          variant: 'framed',
          imageSide: 'left',
          eyebrow: 'Teen Universe Chile',
          heading: 'Directorio oficial en La Araucanía',
          body:
            'Carolina Riffo y la academia de CR Producciones fueron nombradas directorio general de Teen Universe Chile, el certamen de adolescentes y jóvenes, para La Araucanía: Temuco, Pucón y sus alrededores.\n\nLas postulaciones comienzan próximamente en la página oficial de la región.',
          imageUrl: photo('teen-universe'),
          alt: alt('teen-universe'),
          buttonLabel: 'Sigue a Teen Universe Araucanía',
          buttonHref: CR_SITE.teenInstagram,
        },
        {
          id: 'cer-moda',
          type: 'split',
          variant: 'overlap',
          imageSide: 'right',
          eyebrow: 'Official Fashion Partner',
          heading: 'Vestidas por ChocolateAmargo',
          body: 'La diseñadora nacional ChocolateAmargo es la Official Fashion Partner de Miss Universo Temuco, Pucón y Loncoche, y vistió a nuestras reinas en su visita a Dreams Temuco.',
          imageUrl: photo('chocolateamargo'),
          alt: alt('chocolateamargo'),
        },
        {
          id: 'cer-auspicios',
          type: 'cta',
          variant: 'banner',
          style: { background: 'gradient', pattern: 'petals' },
          title: 'Auspicia Miss Universo Temuco',
          text: 'Convertirse en patrocinador ofrece a tu empresa visibilidad ante una audiencia masiva y asociar tu marca con un evento de prestigio internacional.',
          buttonLabel: 'Quiero auspiciar',
          buttonHref: wa('Hola, quiero información para auspiciar Miss Universo Temuco.'),
          secondaryLabel: 'Ver el sitio del certamen',
          secondaryHref: CR_SITE.pageantSite,
        },
      ],
    },
    {
      id: 'producciones',
      title: 'Producciones',
      slug: 'producciones',
      seoTitle: 'Producción de eventos y sesiones de fotos · CR Producciones',
      seoDescription:
        'Producción de certámenes, eventos y sesiones de fotos en La Araucanía, junto a diseñadores, fotógrafos y marcas. Cotiza tu producción con CR Producciones.',
      blocks: [
        {
          id: 'pro-portada',
          type: 'hero',
          variant: 'full',
          style: { pattern: 'petals', shape: 'curve' },
          eyebrow: 'Producción de eventos y sesiones',
          title: 'Producimos certámenes, eventos y sesiones de fotos',
          subtitle: 'Dirección y producción junto a diseñadores, fotógrafos y realizadores audiovisuales.',
          imageUrl: photo('lago'),
          ctaLabel: 'Cotizar una producción',
          ctaHref: to('producciones', 'pro-cotiza'),
        },
        {
          id: 'pro-servicios',
          type: 'features',
          variant: 'cards',
          columns: '2',
          style: { shape: 'wave' },
          heading: 'Lo que producimos',
          items: [
            {
              title: 'Certámenes de belleza',
              text: 'Dirigimos Miss Universo Temuco, Loncoche y Pucón: desde la convocatoria y la preparación de las candidatas hasta la noche del certamen.',
              icon: 'award',
            },
            {
              title: 'Editoriales de moda',
              text: 'Dirigimos sesiones para marcas y diseñadores, como la editorial de ChocolateAmargo con el fotógrafo Victor Cid en Temuco.',
              icon: 'camera',
            },
            {
              title: 'Sesiones para candidatas',
              text: 'Producción audiovisual de la sesión de Miss Earth Temuco 2026 en el Pullman Vitacura, y la sesión WILD FORMS junto a @tezz.films en el Lago Colico, con fotografía de @luz.camarayclic.',
              icon: 'sparkles',
            },
            {
              title: 'Alianzas con marcas',
              text: 'Conectamos marcas con nuestros certámenes: ChocolateAmargo es la Official Fashion Partner de Miss Universo Temuco, Pucón y Loncoche.',
              icon: 'heart',
            },
          ],
        },
        {
          id: 'pro-galeria',
          type: 'gallery',
          variant: 'polaroid',
          style: { background: 'primary', pattern: 'petals', shape: 'curve' },
          heading: 'Detrás de cámara',
          images: imagesOf(['moda', 'pullman', 'reinas', 'reinas-duo', 'chocolateamargo']),
        },
        {
          id: 'pro-cotiza',
          type: 'form',
          variant: 'photo',
          style: { background: 'soft', pattern: 'rings' },
          heading: 'Cotiza tu producción',
          intro: 'Cuéntanos qué necesitas y te contactamos para conversarlo.',
          purpose: 'quote',
          destination: input.quotesToCrm ? 'crm' : 'inbox',
          dealType: 'EVENT_PRODUCTION',
          inboxTag: 'cotizacion',
          consent: 'notice',
          submitLabel: 'Solicitar cotización',
          successTitle: '¡Gracias por escribirnos!',
          successText: 'Te contactaremos pronto para conversar tu producción.',
          imageUrl: photo('lago-b'),
          fields: [
            FIELD({ id: 'nombre', kind: 'text', label: 'Nombre', role: 'name', required: true }),
            FIELD({ id: 'telefono', kind: 'phone', label: 'Teléfono o WhatsApp', role: 'phone', required: true }),
            FIELD({ id: 'correo', kind: 'email', label: 'Correo electrónico', role: 'email' }),
            FIELD({ id: 'empresa', kind: 'text', label: 'Empresa o marca', role: 'organization' }),
            FIELD({
              id: 'tipo',
              kind: 'select',
              label: '¿Qué necesitas?',
              options: ['Certamen de belleza', 'Evento', 'Sesión de fotos', 'Auspicio de un certamen', 'Otro'],
            }),
            FIELD({ id: 'fecha', kind: 'date', label: 'Fecha aproximada' }),
            FIELD({ id: 'mensaje', kind: 'longtext', label: 'Cuéntanos tu idea', role: 'message' }),
          ],
        },
      ],
    },
    {
      id: 'nosotros',
      title: 'Nosotros',
      slug: 'nosotros',
      seoTitle: 'Carolina Riffo y CR Producciones · Quiénes somos',
      seoDescription:
        'Conoce a Carolina Riffo, CEO de CR Producciones, Mejor Directora Miss Universe Chile 2026 y directora de Miss Universo Temuco, Loncoche y Pucón.',
      blocks: [
        {
          id: 'nos-portada',
          type: 'hero',
          variant: 'full',
          style: { pattern: 'petals', shape: 'curve' },
          eyebrow: 'Quiénes somos',
          title: 'Detrás de cada candidata hay un gran equipo',
          subtitle: 'CR Producciones es una academia de modelaje y productora de certámenes y eventos de Temuco, dirigida por Carolina Riffo.',
          imageUrl: photo('reinas-panoramica'),
        },
        {
          id: 'nos-directora',
          type: 'split',
          variant: 'overlap',
          imageSide: 'right',
          eyebrow: 'Directora y CEO',
          heading: 'Carolina Riffo',
          body:
            'Carolina Riffo es la CEO de CR Producciones y dirige Miss Universo Temuco, Loncoche y Pucón. En 2026 fue reconocida como **Mejor Directora Miss Universe Chile**, y en noviembre de ese año fue nombrada directora oficial de franquicia de Teen Universe Chile para la Región de La Araucanía.\n\nComo directora de certámenes de belleza acompaña a sus reinas en cada etapa, también en las galas nacionales.',
          imageUrl: photo('directora'),
          alt: alt('directora'),
          buttonLabel: 'Síguela en Instagram',
          buttonHref: CR_SITE.directorInstagram,
        },
        {
          id: 'nos-frase',
          type: 'quote',
          variant: 'photo',
          style: { background: 'gradient', pattern: 'petals', shape: 'wave' },
          quote:
            'Sabemos todo el trabajo que hay detrás de cada candidata: de todo un equipo de profesionales, de la familia, del apoyo de los amigos y del cariño de todo un país.',
          author: 'Carolina Riffo',
          role: 'Directora de CR Producciones',
          photoUrl: photo('directora-retrato'),
        },
        {
          id: 'nos-hitos',
          type: 'timeline',
          variant: 'alternating',
          heading: 'Nuestro 2026',
          items: [
            {
              date: '2026',
              title: 'Un año de reinas',
              text: 'Krishna Sandoval y Victoria Jimenez se coronan Miss Universo Temuco y Miss Universo Loncoche 2026, y Carolina Riffo es reconocida como Mejor Directora Miss Universe Chile.',
              imageUrl: photo('reinas-duo'),
            },
            {
              date: 'Agosto 2026',
              title: 'Sesión de Miss Earth Temuco',
              text: 'Producción audiovisual de la sesión de Miss Earth Temuco 2026 en el Pullman Vitacura, en Santiago.',
              imageUrl: photo('pullman'),
            },
            {
              date: 'Octubre 2026',
              title: 'Rumbo a Miss Universe 2027',
              text: 'Se abren las inscripciones de Miss Universo Temuco y Loncoche 2027.',
              imageUrl: photo('miss-universe-2027'),
            },
            {
              date: 'Noviembre 2026',
              title: 'Moda con ChocolateAmargo',
              text: 'ChocolateAmargo se suma como Official Fashion Partner de Miss Universo Temuco, Pucón y Loncoche, y dirigimos su editorial con el fotógrafo Victor Cid.',
              imageUrl: photo('chocolateamargo'),
            },
            {
              date: 'Noviembre 2026',
              title: 'Teen Universe Chile en La Araucanía',
              text: 'Carolina Riffo y la academia son nombradas directorio general de Teen Universe Chile para La Araucanía.',
              imageUrl: photo('teen-universe'),
            },
          ],
        },
        {
          id: 'nos-sumate',
          type: 'cta',
          variant: 'split',
          style: { background: 'gradient', pattern: 'petals', shape: 'curve' },
          title: 'Sé parte de CR Producciones',
          text: 'Inscríbete en la academia o postula a nuestros certámenes.',
          buttonLabel: 'Inscribirme en la academia',
          buttonHref: to('academia', 'aca-ficha'),
          secondaryLabel: 'Ver certámenes',
          secondaryHref: to('certamenes'),
          imageUrl: photo('lago'),
        },
      ],
    },
    {
      id: 'contacto',
      title: 'Contacto',
      slug: 'contacto',
      seoTitle: 'Contacto · CR Producciones',
      seoDescription: 'Escríbele a CR Producciones por WhatsApp o desde el formulario: academia de modelaje, certámenes, auspicios y producción de eventos.',
      blocks: [
        contactBlock(
          'con-contacto',
          'Conversemos',
          'Escríbenos para inscribirte en la academia, postular a Miss Universo Temuco, auspiciar un certamen o cotizar la producción de tu evento.'
        ),
        {
          id: 'con-redes',
          type: 'links',
          variant: 'grid',
          imageUrl: photo('logo'),
          title: 'Síguenos',
          text: 'Síguenos en Instagram y visita el sitio de Miss Universo Temuco.',
          showSocial: false,
          items: [
            { label: 'CR Producciones', href: CR_SITE.instagram, icon: 'camera' },
            { label: 'Carolina Riffo', href: CR_SITE.directorInstagram, icon: 'star' },
            { label: 'Sitio del certamen', href: CR_SITE.pageantSite, icon: 'globe' },
            { label: 'Instagram del certamen', href: CR_SITE.pageantInstagram, icon: 'award' },
            { label: 'Teen Universe Araucanía', href: CR_SITE.teenInstagram, icon: 'sparkles' },
          ],
        },
      ],
    },
  ];

  const draft = {
    pages,
    header: {
      layout: 'centered',
      style: 'transparent',
      sticky: true,
      tagline: 'Academia de modelaje · Temuco',
      ctaLabel: 'Inscríbete',
      ctaHref: to('academia', 'aca-ficha'),
      announcement: {
        enabled: true,
        text: 'Inscripciones abiertas para Miss Universo Temuco 2027',
        href: CR_SITE.pageantSite,
        linkLabel: 'Postula aquí',
        style: 'accent',
      },
    },
    footer: {
      // No 'big': el nombre gigante se partía en «Produccione / s» en pantallas anchas.
      layout: 'centered',
      style: 'primary',
      about: 'Academia de modelaje y productora de certámenes, eventos y sesiones de fotos en Temuco, La Araucanía. Dirigida por Carolina Riffo.',
      columns: [
        {
          id: 'pie-certamenes',
          title: 'Certámenes',
          links: [
            { id: 'pie-mut', label: 'Miss Universo Temuco', href: CR_SITE.pageantSite, newTab: true },
            { id: 'pie-teen', label: 'Teen Universe Araucanía', href: CR_SITE.teenInstagram, newTab: true },
          ],
        },
        {
          id: 'pie-redes',
          title: 'Instagram',
          links: [
            { id: 'pie-cr', label: '@cr.producciones.modelaje', href: CR_SITE.instagram, newTab: true },
            { id: 'pie-carolina', label: '@carolina.riffo_', href: CR_SITE.directorInstagram, newTab: true },
          ],
        },
      ],
      showSocial: true,
      showMenu: true,
    },
    social: { instagram: CR_SITE.instagram },
    whatsapp: {
      enabled: Boolean(whatsappHref(whatsapp)),
      number: whatsapp,
      message: 'Hola, vengo del sitio web de CR Producciones y quiero más información.',
      label: 'Escríbenos',
    },
    actionBar: { enabled: false },
  };

  // Anclas reales de cada página (las mismas que usa el sitio publicado) para los enlaces internos.
  const parsed = siteDocumentSchema.parse(draft);
  const anchors = new Map(parsed.pages.map((page) => [page.id, blockAnchors(page.blocks.filter((block) => !block.hidden))]));
  const document = siteDocumentSchema.parse(
    mapStrings(parsed, (text) => {
      const match = LINK_TOKEN.exec(text);
      if (!match) return text;
      const [, pageId = '', blockId] = match;
      const pageAnchors = anchors.get(pageId);
      if (!pageAnchors) throw new Error(`Enlace a una página que no existe: ${text}`);
      if (!blockId) return pageLink(pageId);
      const anchor = pageAnchors.get(blockId);
      if (!anchor) throw new Error(`Enlace a una sección que no existe: ${text}`);
      return pageLink(pageId, anchor);
    })
  );
  return { document, theme: CR_THEME };
}

/** Avisos para quien corre el script: datos que conviene confirmar antes de publicar. */
export const CR_CHECKS = [
  'El WhatsApp del sitio es el del micrositio missuniversotemuco.com (+56 9 8990 1046): confírmalo o pasa otro con --whatsapp.',
  'La barra de anuncio dice «Inscripciones abiertas para Miss Universo Temuco 2027»: quítala del editor cuando cierren.',
  'Las fotos de modelos y reinas salen de publicaciones de Instagram con su crédito: confirma con ellas y con los fotógrafos que autorizan su uso en el sitio.',
  'Horarios y valores de la academia no se publican porque no están en las fuentes, y la dirección solo con --con-direccion (sale de la ficha de la empresa): agrégalos desde el editor si quieres mostrarlos.',
] as const;
