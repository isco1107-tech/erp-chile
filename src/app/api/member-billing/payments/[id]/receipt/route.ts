import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { buildReceiptForPayment } from '@/modules/member-billing/services/receipt.service';

export const dynamic = 'force-dynamic';

/** Comprobante de pago (PDF, no tributario) de un pago de Socios y Cobros. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuthWithPermission('memberbilling:read');
    assertModuleEnabled(session, 'hasMemberBilling');
    const { id } = await params;
    const built = await buildReceiptForPayment(session.companyId, String(id));
    if (!built) return NextResponse.json({ success: false, error: 'El pago no existe' }, { status: 404 });
    // Trae el nombre y el RUT de una persona: queda en la bitácora.
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'DOWNLOAD', entity: 'BillingPayment', entityId: String(id), metadata: { comprobante: built.data.receiptNo } });
    return new NextResponse(new Uint8Array(built.pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${built.filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return exportErrorResponse(error, 'socios-cobros');
  }
}
