import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { fetchImageAsDataUrl } from '@/lib/images/subset-font';
import { captureException } from '@/lib/observability';
import { isPlatformLogo } from './pageant-logo';

/**
 * El símbolo del certamen como PNG incrustable en la imagen para compartir: el
 * generador no lee WEBP. Un logo de la plataforma se lee del disco (el despliegue
 * incluye la carpeta, ver `outputFileTracingIncludes`); uno subido, de nuestro
 * almacenamiento. Si algo falla, `null`: la imagen sale con la estrella dibujada.
 */
export async function pageantLogoPng(url: string | null, size: number): Promise<string | null> {
  if (!url) return null;
  try {
    let bytes: Buffer;
    if (isPlatformLogo(url)) {
      bytes = await readFile(join(process.cwd(), 'public', 'branding', 'certamenes', ...url.split('/').slice(3)));
    } else {
      const data = await fetchImageAsDataUrl(url);
      if (!data) return null;
      bytes = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    }
    const png = await sharp(bytes).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch (error) {
    captureException(error, { module: 'certamen', extra: { reason: 'logo-para-compartir' } });
    return null;
  }
}
