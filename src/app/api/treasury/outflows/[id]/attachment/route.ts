import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { del, getPrivate, putPrivate } from '@/lib/storage/blob';
import { createAuditLog } from '@/lib/auth/audit';
import { AuthError, TenantInactiveError, requireAuthWithPermission } from '@/lib/auth/guards';
import { sniffCertificateType, SNIFFED_CERTIFICATE_EXTENSION } from '@/lib/security/file-signature';
import { captureException } from '@/lib/observability';
import { OutflowError, getOutflowAttachment, setOutflowAttachment } from '@/modules/treasury/services/outflows.service';

export const dynamic = 'force-dynamic';

/** 4 MB: bajo el tope por solicitud de Vercel. */
const MAX_FILE_BYTES = 4 * 1024 * 1024;

const jsonError = (message: string, status: number) => NextResponse.json({ success: false, error: message }, { status });

function errorResponse(error: unknown, companyId?: string) {
  if (error instanceof AuthError) return jsonError(error.message, error.status);
  if (error instanceof TenantInactiveError) return jsonError(error.message, 403);
  if (error instanceof OutflowError) return jsonError(error.message, 422);
  captureException(error, { module: 'tesoreria', companyId });
  return jsonError('No se pudo completar la operación', 500);
}

/** Adjunta (o reemplaza) el comprobante de transferencia de un egreso: foto JPG/PNG/WebP o PDF. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:write');
    companyId = session.companyId;
    const { id } = await params;
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File) || file.size === 0) return jsonError('Adjunta la foto o el PDF del comprobante', 400);
    if (file.size > MAX_FILE_BYTES) return jsonError('El archivo supera los 4 MB. Prueba con una foto más liviana', 413);

    const bytes = new Uint8Array(await file.arrayBuffer());
    // El tipo sale de la firma binaria, nunca de `file.type`.
    const sniffed = sniffCertificateType(bytes);
    if (!sniffed) return jsonError('Formato no admitido. Usa una foto JPG, PNG o WebP, o un PDF', 400);

    const pathname = `treasury-outflows/${session.companyId}/${crypto.randomUUID()}.${SNIFFED_CERTIFICATE_EXTENSION[sniffed]}`;
    const blob = await putPrivate(pathname, Buffer.from(bytes), { contentType: sniffed });
    try {
      const { previous } = await setOutflowAttachment(session.companyId, String(id), { url: blob.url, name: file.name.slice(0, 120) });
      if (previous) await del(previous).catch(() => undefined);
    } catch (error) {
      await del(blob.url).catch(() => undefined);
      throw error;
    }
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'UPDATE', entity: 'TreasuryOutflow', entityId: String(id), metadata: { adjunto: true } });
    return NextResponse.json({ success: true, data: null });
  } catch (error) {
    return errorResponse(error, companyId);
  }
}

/** Descarga el comprobante adjunto por una ruta autenticada: su ubicación real nunca viaja al navegador. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let companyId: string | undefined;
  try {
    const session = await requireAuthWithPermission('treasury:read');
    companyId = session.companyId;
    const { id } = await params;
    const attachment = await getOutflowAttachment(session.companyId, String(id));
    if (!attachment) return jsonError('Este egreso no tiene comprobante adjunto', 404);
    const file = await getPrivate(attachment.ref);
    // Sin bucket privado (entorno de desarrollo) el archivo quedó en una URL pública: se redirige a ella.
    if (!file) return /^https?:\/\//.test(attachment.ref) ? NextResponse.redirect(attachment.ref) : jsonError('No se encontró el archivo', 404);
    await createAuditLog({ companyId, userId: session.id, userEmail: session.email, action: 'DOWNLOAD', entity: 'TreasuryOutflow', entityId: String(id) });
    return new Response(file.body, {
      headers: {
        'Content-Type': file.contentType ?? 'application/octet-stream',
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, companyId);
  }
}
