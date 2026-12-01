import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { prisma } from '@/lib/prisma';
import { todayIso } from '@/lib/member-billing/calc';
import { parsePeriod } from '@/lib/member-billing/report';
import { XLSX_CONTENT_TYPE } from '@/modules/exports/services/excel';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { billingReportFilename, buildBillingReportWorkbook, loadBillingReport } from '@/modules/member-billing/services/report.service';

export const dynamic = 'force-dynamic';

/** Excel del informe de Socios y Cobros del mes `?mes=YYYY-MM` (el mismo que ve la pantalla). */
export async function GET(req: Request) {
  try {
    const session = await requireAuthWithPermission('memberbilling:read');
    assertModuleEnabled(session, 'hasMemberBilling');
    const period = parsePeriod(new URL(req.url).searchParams.get('mes'), todayIso());
    const [report, company] = await Promise.all([
      loadBillingReport(session.companyId, period),
      prisma.company.findUnique({ where: { id: session.companyId }, select: { businessName: true } }),
    ]);
    const buffer = await buildBillingReportWorkbook(report, company?.businessName ?? '');
    // Trae nombres, RUT y deudas de personas: cada descarga queda en la bitácora.
    await createAuditLog({ companyId: session.companyId, userId: session.id, userEmail: session.email, action: 'EXPORT', entity: 'BillingReport', entityId: period, metadata: { period } });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': XLSX_CONTENT_TYPE,
        'Content-Disposition': `attachment; filename="${billingReportFilename(period)}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return exportErrorResponse(error, 'socios-cobros');
  }
}
