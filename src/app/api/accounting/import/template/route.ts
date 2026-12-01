import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { XLSX_CONTENT_TYPE } from '@/modules/exports/services/excel';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { buildJournalTemplate } from '@/modules/accounting/services/journal-import.service';

export const dynamic = 'force-dynamic';

/** Plantilla de asientos (con dos comprobantes de ejemplo e instrucciones). */
export async function GET() {
  try {
    const session = await requireAuthWithPermission('accounting:manual_entry');
    assertModuleEnabled(session, 'hasAccounting');
    const buffer = await buildJournalTemplate();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: { 'Content-Type': XLSX_CONTENT_TYPE, 'Content-Disposition': 'attachment; filename="plantilla-asientos.xlsx"', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return exportErrorResponse(error, 'contabilidad');
  }
}
