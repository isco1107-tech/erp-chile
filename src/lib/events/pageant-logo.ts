import { z } from 'zod';
import { blobPathnameStartsWith, isAllowedBlobUrl } from '@/lib/security/blob-url';
import { safeImageSrc } from '@/lib/web-sites/urls';

/**
 * Logo propio del certamen. Son dos piezas de la misma marca: el símbolo (sin
 * letras, ocupa el lugar de la estrella dibujada en la portada, la barra
 * superior y la imagen para compartir) y el logo completo, que firma el pie.
 * Sin ellos, el sitio dibuja la marca de su estilo, como siempre.
 */

/** Carpeta del almacenamiento donde quedan los logos que sube cada empresa. */
export const PAGEANT_LOGOS_FOLDER = 'pageant-logos';

/** Un logo que viene con la plataforma: solo esta carpeta de `public/`, sin subcarpetas ni otra extensión. */
const PLATFORM_LOGO = /^\/branding\/certamenes\/[a-z0-9-]+\/[a-z0-9-]+\.(?:webp|png)$/;

export const isPlatformLogo = (url: string): boolean => PLATFORM_LOGO.test(url);

/** Al guardar: solo vale un logo que subió ESTA empresa desde el panel o uno que viene con la plataforma. */
export function isCompanyLogo(url: string, companyId: string): boolean {
  return isPlatformLogo(url) || (isAllowedBlobUrl(url) && blobPathnameStartsWith(url, `${PAGEANT_LOGOS_FOLDER}/${companyId}/`));
}

export const EMPTY_PAGEANT_LOGO = { symbolUrl: '', fullUrl: '' };

const image = z.string().trim().max(500).catch('').default('');

/** Lectura tolerante: un dato mal escrito queda vacío y el resto del diseño se conserva. */
export const pageantLogoSchema = z.object({ symbolUrl: image, fullUrl: image }).catch({ ...EMPTY_PAGEANT_LOGO }).prefault({});
export type PageantLogo = z.infer<typeof pageantLogoSchema>;

const shown = (url: string | undefined) => (url && isPlatformLogo(url) ? url : safeImageSrc(url));

/** Lo que se pinta: solo una imagen `https:` o una de la plataforma; cualquier otra cosa es «sin logo». */
export function pageantLogoView(logo: PageantLogo | null | undefined): { symbol: string | null; full: string | null } {
  return { symbol: shown(logo?.symbolUrl), full: shown(logo?.fullUrl) };
}
