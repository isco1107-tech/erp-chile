import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { del, put } from '@/lib/storage/blob';
import { authErrorMessage, can, requireAuthWithPermission } from '@/lib/auth/guards';
import { StoreError } from '@/modules/ecommerce/errors';
import { prisma } from '@/lib/prisma';
import { assertStoreModule } from '@/modules/ecommerce/services/store-settings.service';
import { captureException } from '@/lib/observability';
import { SNIFFED_IMAGE_EXTENSION, sniffImageType, sniffVideoType } from '@/lib/security/file-signature';
import { VIDEO_FILE_EXTENSIONS } from '@/lib/web-sites/urls';
import { MAX_ASSET_BYTES, WebSiteError, assertCanAddAsset, registerAsset } from '@/modules/web-sites/services/web-sites.service';

/**
 * Sube una imagen a la biblioteca de un sitio. Route Handler y no Server
 * Action por el límite de 1 MB de cuerpo de estas. El tipo se valida por los
 * primeros bytes (JPG, PNG o WEBP), nunca por lo que declara el navegador: se
 * excluyen SVG y GIF a propósito (el SVG puede llevar scripts). Con
 * `kind=video` (solo sitios web) acepta en cambio un MP4 o WebM corto para un
 * fondo de sección, con el mismo tope de peso y la misma firma binaria. La ruta del
 * archivo lleva empresa y sitio; el sitio se comprueba contra la empresa de la sesión.
 */
export async function uploadSiteAsset(req: Request, scope: 'website' | 'store') {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission(scope === 'store' ? 'store:read' : 'websites:write');
    companyId = session.companyId;
    if (scope === 'store' && !can(session, 'store:write') && !can(session, 'store:manage'))
      return NextResponse.json({ success: false, error: 'No tienes permiso para subir imágenes de la tienda' }, { status: 403 });
    const form = await req.formData();
    const siteId = String(form.get('siteId') ?? '');
    const file = form.get('file');
    const alt = String(form.get('alt') ?? '').slice(0, 160);
    const video = scope === 'website' && form.get('kind') === 'video';
    const noun = video ? 'El video' : 'La imagen';
    if (!siteId) return NextResponse.json({ success: false, error: 'Falta el sitio' }, { status: 400 });
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ success: false, error: video ? 'Adjunta un video' : 'Adjunta una imagen' }, { status: 400 });
    if (file.size > MAX_ASSET_BYTES)
      return NextResponse.json(
        { success: false, error: `${noun} supera los ${MAX_ASSET_BYTES / (1024 * 1024)} MB. Comprímel${video ? 'o' : 'a'} e intenta de nuevo.` },
        { status: 413 },
      );

    if (scope === 'store') {
      await assertStoreModule(session.companyId);
      const store = await prisma.webSiteStore.findFirst({ where: { companyId: session.companyId, siteId }, select: { id: true } });
      if (!store) return NextResponse.json({ success: false, error: 'Tienda no encontrada' }, { status: 404 });
    }
    if (
      scope === 'website' &&
      (await prisma.webSiteStore.findFirst({ where: { companyId: session.companyId, siteId, standalone: true }, select: { id: true } }))
    )
      return NextResponse.json({ success: false, error: 'Administra las imágenes desde Ecommerce.' }, { status: 403 });
    await assertCanAddAsset(session.companyId, siteId, file.size);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = video ? sniffVideoType(bytes) : sniffImageType(bytes);
    if (!type) return NextResponse.json({ success: false, error: video ? 'El video debe ser MP4 o WebM' : 'La imagen debe ser JPG, PNG o WEBP' }, { status: 400 });
    const extension = type === 'video/mp4' || type === 'video/webm' ? VIDEO_FILE_EXTENSIONS[type] : SNIFFED_IMAGE_EXTENSION[type];

    const blob = await put(`web-sites/${session.companyId}/${siteId}/${crypto.randomUUID()}.${extension}`, Buffer.from(bytes), {
      access: 'public',
      contentType: type,
      addRandomSuffix: false,
    });
    try {
      const asset = await registerAsset(session.companyId, siteId, {
        url: blob.url,
        fileName: file.name || (video ? 'video' : 'imagen'),
        mimeType: type,
        sizeBytes: file.size,
        alt,
      });
      return NextResponse.json({ success: true, data: asset });
    } catch (error) {
      // Si no se pudo registrar, el archivo subido quedaría huérfano y sin dueño.
      await del(blob.url).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return NextResponse.json({ success: false, error: authMessage }, { status: 403 });
    if (error instanceof StoreError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    if (error instanceof WebSiteError) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    captureException(error, { module: 'sitios-web', companyId, extra: { reason: 'asset-upload' } });
    return NextResponse.json({ success: false, error: 'No se pudo subir la imagen. Intenta de nuevo.' }, { status: 500 });
  }
}
