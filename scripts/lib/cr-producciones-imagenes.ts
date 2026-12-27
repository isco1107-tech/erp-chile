import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

/**
 * Imágenes del sitio de CR Producciones. Las FOTOS son solo archivos que la
 * propia productora ya publicó en sus sitios hechos con Aether (misma empresa,
 * misma carpeta de almacenamiento): nada se inventa ni se trae de terceros.
 * `scripts/crear-sitio-cr-producciones.ts` comprueba que la empresa de la ruta
 * sea la empresa elegida antes de copiarlos a la biblioteca del sitio. Las
 * ILUSTRACIONES (`CR_ART`) se hicieron para este sitio y no muestran a nadie.
 *
 * El procesamiento es puro (bytes → bytes) para poder probarlo: tamaño y
 * recortes a la proporción en que el sitio muestra cada foto (las secciones
 * usan `object-cover`, así que la cara queda donde la deja el recorte, no al
 * azar), el logo sin márgenes y la versión redonda para fondos claros.
 */

const STORE = 'https://lfpkt2hogjqn2yov.public.blob.vercel-storage.com';
/** Empresa dueña de los archivos de origen (CR Producciones). */
export const CR_SOURCE_COMPANY_ID = 'cmtast6m9000004jx89rbgb52';
const source = (folder: string, file: string) => `${STORE}/${folder}/${CR_SOURCE_COMPANY_ID}/${file}`;

export const CR_SOURCES = {
  /** Carolina Riffo con el reconocimiento a la Mejor Directora (portada de missuniversotemuco.com, 1066 × 1600). */
  director: source('pageant-covers', 'cmunjgbgt000604i8ojkywuzg-1790739471721.jpg'),
  /** Logo de CR Producciones sin fondo (fiestaprimaveraverano.online). */
  logo: source('pageant-site', 'cmwmx2t4ma9f5a42a6b99-1795137613848-dcedec8a.png'),
  /** Krishna Sandoval, Miss Universo Temuco 2026 (missuniversotemuco.com). */
  winnerTemuco: source('pageant-winners', 'cmunjgbgt000604i8ojkywuzg-1790775389706-0e61af39.png'),
  /** Victoria Jimenez, Miss Universo Loncoche 2026 (missuniversotemuco.com). */
  winnerLoncoche: source('pageant-winners', 'cmunjgbgt000604i8ojkywuzg-1790775426147-a9104c90.png'),
  /** Afiche horizontal de la Fiesta de Primavera·Verano Temuco (portada del certamen). */
  spring: source('pageant-covers', 'cmwmx2t4ma9f5a42a6b99-1795814089846.png'),
  /** Logo de la Ilustre Municipalidad de Temuco, coorganizadora de la fiesta (fiestaprimaveraverano.online, 501 × 326, sin fondo). */
  municipality: source('pageant-site', 'cmwmx2t4ma9f5a42a6b99-1795059153060-40912f95.webp'),
} as const;

/**
 * Ilustraciones 3D propias (`scripts/lib/cr-producciones-arte/`, su origen en
 * `LEEME.md`): la pasarela, las coronas y la imagen para compartir en redes
 * (1200 × 630). Sin personas y ya listas para subir.
 */
export const CR_ART = {
  runway: 'pasarela.jpg',
  runwaySide: 'pasarela-lado.jpg',
  crown: 'corona.jpg',
  crownStage: 'corona-escenario.jpg',
  petals: 'corona-petalos.jpg',
  share: 'compartir.jpg',
} as const;

const ART_FOLDER = 'scripts/lib/cr-producciones-arte';

/** Negro cálido del tema del sitio. */
const WARM_BLACK = '#120d08';

export interface ProcessedImage {
  bytes: Buffer;
  type: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

/** La cadena de `sharp` (sus tipos se declaran con `export =`, sin el espacio de nombres en la importación por defecto). */
type Pipeline = ReturnType<typeof sharp>;

async function done(pipeline: Pipeline, type: ProcessedImage['type']): Promise<ProcessedImage> {
  // PNG con paleta: el logo dorado pesa ~4 veces menos y no se nota la diferencia.
  const encoded =
    type === 'image/png' ? pipeline.png({ compressionLevel: 9, palette: true, quality: 95, dither: 1 }) : pipeline.jpeg({ quality: 82, mozjpeg: true });
  const { data, info } = await encoded.toBuffer({ resolveWithObject: true });
  return { bytes: data, type, width: info.width, height: info.height };
}

/** Una ilustración de la carpeta de arte, tal cual (se corre desde la raíz del repo, como el script). */
export async function artwork(name: keyof typeof CR_ART): Promise<ProcessedImage> {
  const bytes = await readFile(resolve(process.cwd(), ART_FOLDER, CR_ART[name]));
  const { width, height, format } = await sharp(bytes).metadata();
  if (format !== 'jpeg' || !width || !height) throw new Error(`${CR_ART[name]} no es un JPG`);
  return { bytes, type: 'image/jpeg', width, height };
}

/** Recorte en fracciones del ancho y el alto, ajustado para no salirse de la foto. */
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

async function extract(input: Buffer, box: Box): Promise<Pipeline> {
  const meta = await sharp(input).metadata();
  const fullWidth = meta.width ?? 0;
  const fullHeight = meta.height ?? 0;
  if (!fullWidth || !fullHeight) throw new Error('No se pudo leer el tamaño de la foto');
  const width = Math.max(1, Math.min(fullWidth, Math.round(box.width * fullWidth)));
  const height = Math.max(1, Math.min(fullHeight, Math.round(box.height * fullHeight)));
  const left = Math.min(fullWidth - width, Math.max(0, Math.round(box.left * fullWidth)));
  const top = Math.min(fullHeight - height, Math.max(0, Math.round(box.top * fullHeight)));
  return sharp(input).rotate().extract({ left, top, width, height });
}

/** La foto de la directora (1066 × 1600) completa: los afiches y los arcos muestran el vestido y el escenario enteros. */
export async function directorFull(photo: Buffer): Promise<ProcessedImage> {
  return done(sharp(photo).rotate().flatten({ background: WARM_BLACK }).resize({ height: 1600, withoutEnlargement: true }), 'image/jpeg');
}

/** Un plano más cerca de la misma foto, en 4:3, con la cara y el reconocimiento en el tercio superior. */
const DIRECTOR_CLOSE: Box = { left: 0.125, top: 0.094, width: 0.75, height: 0.375 };

export async function directorClose(photo: Buffer): Promise<ProcessedImage> {
  return done(await extract(photo, DIRECTOR_CLOSE), 'image/jpeg');
}

/** Logo sin márgenes transparentes, a lo más 480 px por lado. */
export async function trimmedLogo(logo: Buffer, max = 480): Promise<ProcessedImage> {
  const trimmed = await sharp(logo).ensureAlpha().trim().png().toBuffer();
  return done(sharp(trimmed).resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }), 'image/png');
}

/** El logo sobre un círculo negro (fuera del círculo, transparente): se lee sobre fondos claros y sirve de ícono de pestaña. */
export async function logoBadge(logo: Buffer, size = 512): Promise<ProcessedImage> {
  const inner = Math.round(size * 0.68);
  const mark = await sharp(logo).ensureAlpha().trim().resize({ width: inner, height: inner, fit: 'inside' }).png().toBuffer();
  const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${WARM_BLACK}"/></svg>`);
  return done(sharp(circle).composite([{ input: mark, gravity: 'center' }]), 'image/png');
}

/** Retrato (ganadoras) a JPG, sin transparencia y a lo más 900 px de alto. */
export async function portrait(photo: Buffer): Promise<ProcessedImage> {
  return done(sharp(photo).rotate().flatten({ background: WARM_BLACK }).resize({ height: 900, withoutEnlargement: true }), 'image/jpeg');
}

/** Lleva una imagen a 4:3 sin cortarla: el espacio que falta se rellena con la misma imagen desenfocada. */
export async function fitWithBlur(image: Buffer, width = 1536, height = 1152): Promise<ProcessedImage> {
  const back = await sharp(image).resize({ width, height, fit: 'cover' }).blur(40).modulate({ brightness: 0.8 }).png().toBuffer();
  const front = await sharp(image).resize({ width, height, fit: 'inside' }).png().toBuffer();
  return done(sharp(back).composite([{ input: front, gravity: 'center' }]), 'image/jpeg');
}

/**
 * Foto propia de la productora para la galería (las que se agregan con
 * `--fotos`): derecha según su EXIF, sin transparencia, a lo más 1600 px por
 * lado y sin metadatos (`sharp` no los copia salvo que se le pida).
 */
export async function galleryPhoto(photo: Buffer): Promise<ProcessedImage> {
  return done(
    sharp(photo).rotate().flatten({ background: WARM_BLACK }).resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }),
    'image/jpeg',
  );
}

/** Logo sobre fondo transparente (el de la municipalidad): sin márgenes y a lo más 480 × 240, conservando la transparencia. */
export async function sponsorLogo(logo: Buffer): Promise<ProcessedImage> {
  const trimmed = await sharp(logo).ensureAlpha().trim().png().toBuffer();
  return done(sharp(trimmed).resize({ width: 480, height: 240, fit: 'inside', withoutEnlargement: true }), 'image/png');
}
