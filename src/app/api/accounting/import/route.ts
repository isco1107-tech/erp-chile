import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { formInt, formMapping, readSpreadsheetUpload } from '@/modules/import/route-helpers';
import { JournalImportError, analyzeJournalImport, commitJournalImport, previewJournalImport } from '@/modules/accounting/services/journal-import.service';

export const dynamic = 'force-dynamic';

/**
 * Importar asientos contables desde Excel o CSV, en tres pasos: `analyze`
 * (detecta hoja, encabezados y columnas), `preview` (arma el plan con las
 * columnas confirmadas) y `commit` (contabiliza). El archivo se sube en cada
 * paso: la confirmación vuelve a leerlo y validarlo, nunca confía en el navegador.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuthWithPermission('accounting:manual_entry');
    assertModuleEnabled(session, 'hasAccounting');
    const form = await req.formData();
    const upload = await readSpreadsheetUpload(form);
    if ('response' in upload) return upload.response;
    const mode = String(form.get('mode') ?? 'preview');
    const options = {
      sheet: formInt(form, 'sheet'),
      headerRow: formInt(form, 'headerRow'),
      mapping: formMapping(form),
      mode: form.get('importMode') === 'opening' ? ('opening' as const) : ('manual' as const),
    };
    try {
      if (mode === 'analyze') return NextResponse.json({ success: true, data: await analyzeJournalImport(session.companyId, upload.file, options) });
      if (mode === 'preview') return NextResponse.json({ success: true, data: await previewJournalImport(session.companyId, upload.file, options) });
      if (mode === 'commit') {
        const result = await commitJournalImport(session.companyId, session.id, upload.file, options);
        await createAuditLog({
          companyId: session.companyId,
          userId: session.id,
          userEmail: session.email,
          action: 'CREATE',
          entity: 'JournalImport',
          entityId: 'import',
          metadata: { archivo: upload.file.name, modo: options.mode, asientos: result.entries, lineas: result.lines, omitidos: result.skipped, conError: result.errors },
        });
        return NextResponse.json({ success: true, data: result });
      }
    } catch (error) {
      if (error instanceof JournalImportError) return NextResponse.json({ success: false, error: error.message }, { status: 422 });
      throw error;
    }
    return NextResponse.json({ success: false, error: 'Modo no válido' }, { status: 400 });
  } catch (error) {
    return exportErrorResponse(error, 'contabilidad');
  }
}
