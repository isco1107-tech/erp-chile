import { NextResponse } from 'next/server';
import { createAuditLog } from '@/lib/auth/audit';
import { AuthError, authErrorMessage, requireAuthWithPermission } from '@/lib/auth/guards';
import { captureException } from '@/lib/observability';
import { getAcademyReceipt } from '@/modules/academy/services/academy-payment.service';

const EXTENSIONS: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuthWithPermission('academy:write');
    const { id } = await params;
    const file = await getAcademyReceipt(session.companyId, id);
    const type = file?.receiptContentType;
    if (!file?.receipt || !type || !EXTENSIONS[type]) return NextResponse.json({ error: 'Comprobante no disponible' }, { status: 404 });
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'DOWNLOAD', entity: 'AcademyPaymentAttempt', entityId: id });
    return new Response(new Uint8Array(file.receipt), {
      headers: {
        'Content-Type': type,
        'Content-Disposition': 'attachment; filename="comprobante.' + EXTENSIONS[type] + '"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return NextResponse.json({ error: authMessage }, { status: error instanceof AuthError ? error.status : 403 });
    captureException(error, { module: 'academia', extra: { action: 'downloadAcademyReceipt' } });
    return NextResponse.json({ error: 'No se pudo descargar el comprobante' }, { status: 500 });
  }
}
