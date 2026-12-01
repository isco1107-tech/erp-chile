import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { BillingError } from '@/modules/member-billing/services/member-billing.service';
import { commitImport, previewImport } from '@/modules/member-billing/services/import.service';

export const dynamic = 'force-dynamic';

/** 5 MB: holgado para 2.000 filas; una planilla más grande se divide. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Importar personas de Socios y Cobros desde Excel o CSV.
 *
 * Route Handler (no Server Action) porque el cuerpo de una acción tiene tope de
 * 1 MB. El archivo se sube dos veces (`mode=preview` y `mode=commit`) a
 * propósito: la confirmación vuelve a leer y validar el archivo en vez de
 * confiar en lo que el navegador dice que vio.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuthWithPermission('memberbilling:write');
    assertModuleEnabled(session, 'hasMemberBilling');

    const form = await req.formData();
    const mode = String(form.get('mode') ?? 'preview');
    const file = form.get('file');
    if (!(file instanceof File)) return NextResponse.json({ success: false, error: 'Adjunta un archivo .xlsx o .csv' }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ success: false, error: 'El archivo está vacío' }, { status: 400 });
    if (file.size > MAX_FILE_BYTES) return NextResponse.json({ success: false, error: 'El archivo supera los 5 MB. Divídelo en partes más pequeñas' }, { status: 413 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const lower = file.name.toLowerCase();
    // El tipo sale del contenido, no del nombre ni de `file.type`: un .xlsx es un ZIP («PK»).
    const looksXlsx = buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    const looksText = !buffer.subarray(0, 4096).includes(0);
    if (!((lower.endsWith('.xlsx') && looksXlsx) || (lower.endsWith('.csv') && looksText))) {
      return NextResponse.json({ success: false, error: 'Formato no soportado. Sube la plantilla en .xlsx o un .csv' }, { status: 400 });
    }
    const payload = { name: file.name, buffer };

    try {
      if (mode === 'preview') {
        return NextResponse.json({ success: true, data: await previewImport(session.companyId, payload) });
      }
      if (mode === 'commit') {
        const result = await commitImport(session.companyId, payload);
        await createAuditLog({
          companyId: session.companyId,
          userId: session.id,
          userEmail: session.email,
          action: 'CREATE',
          entity: 'BillingImport',
          entityId: 'import',
          metadata: { archivo: file.name, creadas: result.created, omitidas: result.skipped, conError: result.errors, gruposNuevos: result.groupsCreated, mensualidades: result.subscriptions },
        });
        return NextResponse.json({ success: true, data: result });
      }
    } catch (error) {
      if (error instanceof BillingError) return NextResponse.json({ success: false, error: error.message }, { status: 422 });
      throw error;
    }
    return NextResponse.json({ success: false, error: 'Modo no válido' }, { status: 400 });
  } catch (error) {
    return exportErrorResponse(error, 'socios-cobros');
  }
}
