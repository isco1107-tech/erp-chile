import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { XLSX_CONTENT_TYPE } from '@/modules/exports/services/excel';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { buildImportTemplate } from '@/modules/member-billing/services/import.service';

export const dynamic = 'force-dynamic';

/** Plantilla vacía (con dos filas de ejemplo e instrucciones) para importar personas. */
export async function GET() {
  try {
    const session = await requireAuthWithPermission('memberbilling:write');
    assertModuleEnabled(session, 'hasMemberBilling');
    const buffer = await buildImportTemplate();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': XLSX_CONTENT_TYPE,
        'Content-Disposition': 'attachment; filename="plantilla-socios-y-cobros.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return exportErrorResponse(error, 'socios-cobros');
  }
}
