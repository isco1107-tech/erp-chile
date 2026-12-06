import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { sniffImageType } from '../../src/lib/security/file-signature';
import { MAX_GALLERY_IMAGES } from '../../src/lib/web-sites/blocks';

/**
 * Fotos propias de CR Producciones (de su Instagram, por ejemplo) que se suman
 * al sitio con `--fotos <carpeta>`. Instagram no deja bajarlas de forma
 * automática, así que alguien de la productora las guarda en una carpeta y
 * escribe en `fotos.json` qué muestra cada una:
 *
 *   [
 *     { "archivo": "clase-pasarela.jpg", "descripcion": "Alumnas en una clase de pasarela de la academia", "pie": "Academia 2026" },
 *     { "archivo": "gala-teatro.jpg", "descripcion": "Las candidatas en la gala final en el Teatro Municipal" }
 *   ]
 *
 * La descripción es obligatoria: es el texto alternativo de la foto (lo lee un
 * lector de pantalla y Google) y nunca se inventa. El pie es opcional.
 * Las fotos NO se guardan en el repositorio (es público): viven en la carpeta
 * de quien corre el script y de ahí van directo a la biblioteca del sitio.
 */

export const PHOTO_MANIFEST = 'fotos.json';
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

const photoEntrySchema = z.object({
  archivo: z
    .string()
    .trim()
    .min(1)
    // Solo el nombre del archivo, dentro de la carpeta: nada de rutas ni «..».
    .refine((name) => path.basename(name) === name && name !== '.' && name !== '..', 'debe ser solo el nombre del archivo, sin carpetas'),
  descripcion: z.string().trim().min(10, 'describe qué muestra la foto (al menos 10 letras)').max(160),
  pie: z.string().trim().max(120).default(''),
});

export const photoManifestSchema = z
  .array(photoEntrySchema)
  .min(1, 'no trae ninguna foto')
  .max(MAX_GALLERY_IMAGES, `a lo más ${MAX_GALLERY_IMAGES} fotos (lo que cabe en una galería)`)
  .refine((entries) => new Set(entries.map((entry) => entry.archivo.toLowerCase())).size === entries.length, 'hay un archivo repetido');

export type PhotoEntry = z.infer<typeof photoEntrySchema>;

/** Valida el contenido de `fotos.json`; el error dice qué arreglar. */
export function parsePhotoManifest(json: unknown): PhotoEntry[] {
  const parsed = photoManifestSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` (foto ${Number(issue.path[0]) + 1}${issue.path[1] ? `, «${String(issue.path[1])}»` : ''})` : '';
    throw new Error(`${PHOTO_MANIFEST}: ${issue?.message ?? 'formato inválido'}${where}`);
  }
  return parsed.data;
}

export interface FolderPhoto extends PhotoEntry {
  bytes: Buffer;
}

/** Lee la carpeta: el manifiesto y cada foto, que debe ser PNG, JPG o WEBP por su firma (no por la extensión). */
export async function readPhotoFolder(folder: string): Promise<FolderPhoto[]> {
  const manifestPath = path.join(folder, PHOTO_MANIFEST);
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`No se pudo leer ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const photos: FolderPhoto[] = [];
  for (const entry of parsePhotoManifest(raw)) {
    const file = path.join(folder, entry.archivo);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new Error(`No está el archivo ${entry.archivo} en ${folder}`);
    if (info.size > MAX_PHOTO_BYTES) throw new Error(`${entry.archivo} pesa más de 15 MB`);
    const bytes = await readFile(file);
    if (!sniffImageType(new Uint8Array(bytes))) throw new Error(`${entry.archivo} no es una foto PNG, JPG ni WEBP`);
    photos.push({ ...entry, bytes });
  }
  return photos;
}
