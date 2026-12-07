/**
 * Detección de tipo de archivo por los primeros bytes reales (firma/"magic
 * number"), no por la extensión del nombre ni por el `Content-Type` que
 * declara el navegador — ambos los controla quien sube el archivo y son
 * triviales de falsificar. Usado por el endpoint público de postulaciones
 * (Sección 3 del módulo de candidatas): ahí el archivo llega de internet sin
 * autenticación, así que confiar en el MIME declarado permitiría subir
 * cualquier binario disfrazado de imagen.
 *
 * Cubre únicamente los formatos que este endpoint acepta: JPEG y PNG para las
 * fotografías, más PDF para el certificado médico opcional. No es un sniffer
 * general de tipos MIME.
 */

export type SniffedImageType = 'image/jpeg' | 'image/png' | 'image/webp';
export type SniffedCertificateType = SniffedImageType | 'application/pdf';

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // "%PDF"
// WEBP: contenedor RIFF ("RIFF" + 4 bytes de tamaño + "WEBP"), por eso no es
// una firma contigua — se comprueba en dos tramos.
const WEBP_RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP_FORMAT_MAGIC = [0x57, 0x45, 0x42, 0x50]; // "WEBP"

function matchesMagic(bytes: Uint8Array, magic: number[], offset = 0): boolean {
  if (bytes.length < offset + magic.length) return false;
  return magic.every((byte, i) => bytes[offset + i] === byte);
}

function isWebp(bytes: Uint8Array): boolean {
  return matchesMagic(bytes, WEBP_RIFF_MAGIC) && matchesMagic(bytes, WEBP_FORMAT_MAGIC, 8);
}

/** `null` si los bytes no corresponden a JPEG, PNG ni WEBP. */
export function sniffImageType(bytes: Uint8Array): SniffedImageType | null {
  if (matchesMagic(bytes, PNG_MAGIC)) return 'image/png';
  if (matchesMagic(bytes, JPEG_MAGIC)) return 'image/jpeg';
  if (isWebp(bytes)) return 'image/webp';
  return null;
}

/** Igual que `sniffImageType`, pero además acepta PDF — para el certificado
 * médico opcional (puede ser una foto del papel o un PDF escaneado) y para
 * documentos como el pagaré firmado. */
export function sniffCertificateType(bytes: Uint8Array): SniffedCertificateType | null {
  if (matchesMagic(bytes, PDF_MAGIC)) return 'application/pdf';
  return sniffImageType(bytes);
}

export const SNIFFED_IMAGE_EXTENSION: Record<SniffedImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const SNIFFED_CERTIFICATE_EXTENSION: Record<SniffedCertificateType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

// GIF: "GIF87a" o "GIF89a".
const GIF_MAGIC_87 = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61];
const GIF_MAGIC_89 = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];

export type SniffedUploadType = SniffedCertificateType | 'image/gif';

/**
 * Tipo real de un archivo subido por el panel (JPEG, PNG, WEBP, GIF o PDF), o
 * `null` si no es ninguno. Nunca SVG ni HTML: se sirven desde el almacenamiento
 * público y podrían ejecutar script si alguien abre la URL directo.
 */
export function sniffUploadType(bytes: Uint8Array): SniffedUploadType | null {
  if (matchesMagic(bytes, GIF_MAGIC_87) || matchesMagic(bytes, GIF_MAGIC_89)) return 'image/gif';
  return sniffCertificateType(bytes);
}

export const SNIFFED_UPLOAD_EXTENSION: Record<SniffedUploadType, string> = {
  ...SNIFFED_CERTIFICATE_EXTENSION,
  'image/gif': 'gif',
};

/**
 * Lee la cabecera de `file` y devuelve su tipo REAL si está entre `allowed`.
 * El `contentType` y la extensión con que se guarda el archivo deben salir de
 * acá, nunca de `file.type` (lo declara quien sube el archivo).
 */
export async function sniffAllowedUpload(
  file: Blob,
  allowed: ReadonlySet<SniffedUploadType>,
): Promise<{ contentType: SniffedUploadType; extension: string } | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const sniffed = sniffUploadType(head);
  if (!sniffed || !allowed.has(sniffed)) return null;
  return { contentType: sniffed, extension: SNIFFED_UPLOAD_EXTENSION[sniffed] };
}

// ---------------------------------------------------------------------------
// Video de fondo de los sitios web (MP4 y WebM)
// ---------------------------------------------------------------------------

export type SniffedVideoType = 'video/mp4' | 'video/webm';

const FTYP_MAGIC = [0x66, 0x74, 0x79, 0x70]; // "ftyp", en el byte 4 de un MP4
const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];
const WEBM_DOCTYPE = [0x77, 0x65, 0x62, 0x6d]; // "webm"
/**
 * Marcas de MP4 que reproducen los navegadores. `ftyp` también abre HEIC/AVIF
 * (imágenes) y MOV de QuickTime, que no se aceptan: solo esta lista.
 */
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'mp4v', 'dash', 'MSNV']);

/** `null` si los bytes no son un MP4 de una marca conocida ni un WebM. */
export function sniffVideoType(bytes: Uint8Array): SniffedVideoType | null {
  if (matchesMagic(bytes, FTYP_MAGIC, 4) && bytes.length >= 12) {
    const brand = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
    return MP4_BRANDS.has(brand) ? 'video/mp4' : null;
  }
  if (matchesMagic(bytes, EBML_MAGIC)) {
    // El tipo de documento ("webm") va en la cabecera EBML, dentro de los primeros bytes.
    const head = bytes.subarray(0, Math.min(bytes.length, 64));
    for (let index = 4; index + WEBM_DOCTYPE.length <= head.length; index += 1) if (matchesMagic(head, WEBM_DOCTYPE, index)) return 'video/webm';
  }
  return null;
}
