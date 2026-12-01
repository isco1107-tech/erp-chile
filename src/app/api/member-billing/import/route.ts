import { NextResponse } from 'next/server';
import { assertModuleEnabled, requireAuthWithPermission } from '@/lib/auth/guards';
import { createAuditLog } from '@/lib/auth/audit';
import { exportErrorResponse } from '@/modules/exports/route-helpers';
import { BillingError } from '@/modules/member-billing/services/member-billing.service';
import {
  analyzeImport,
  commitPaymentsImport,
  commitPeopleImport,
  previewPaymentsImport,
  previewPeopleImport,
  type ImportKind,
} from '@/modules/member-billing/services/import.service';

export const dynamic = 'force-dynamic';

/** 5 MB: holgado para 2.000 filas; una planilla más grande se divide. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const intField = (form: FormData, key: string): number | undefined => {
  const raw = form.get(key);
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
};

/** El mapeo viaja como JSON en un campo del formulario; si no se puede leer, se ignora y se usa la sugerencia. */
function mappingField(form: FormData): unknown {
  const raw = form.get('mapping');
  if (typeof raw !== 'string' || raw.length > 4000) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Importar personas o pagos de Socios y Cobros desde Excel o CSV, en tres pasos:
 * `mode=analyze` (detecta hoja, encabezados y columnas), `mode=preview` (arma el
 * plan con las columnas que la persona confirmó) y `mode=commit` (guarda).
 *
 * Route Handler (no Server Action) porque el cuerpo de una acción tiene tope de
 * 1 MB. El archivo se sube en cada paso a propósito: la confirmación vuelve a
 * leer y validar el archivo en vez de confiar en lo que el navegador dice que vio.
 */
export async function POST(req: Request) {
  try {
    const session = await requireAuthWithPermission('memberbilling:write');
    assertModuleEnabled(session, 'hasMemberBilling');

    const form = await req.formData();
    const mode = String(form.get('mode') ?? 'preview');
    const kind: ImportKind = form.get('kind') === 'payments' ? 'payments' : 'people';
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
    const options = { sheet: intField(form, 'sheet'), headerRow: intField(form, 'headerRow'), mapping: mappingField(form) };

    try {
      if (mode === 'analyze') {
        return NextResponse.json({ success: true, data: await analyzeImport(payload, { sheet: options.sheet, headerRow: options.headerRow, kind: form.get('kind') ? kind : undefined }) });
      }
      if (mode === 'preview') {
        const data = kind === 'payments' ? await previewPaymentsImport(session.companyId, payload, options) : await previewPeopleImport(session.companyId, payload, options);
        return NextResponse.json({ success: true, data });
      }
      if (mode === 'commit') {
        if (kind === 'payments') {
          const result = await commitPaymentsImport(session.companyId, session.id, payload, options);
          await createAuditLog({
            companyId: session.companyId,
            userId: session.id,
            userEmail: session.email,
            action: 'CREATE',
            entity: 'BillingImport',
            entityId: 'import-payments',
            metadata: { archivo: file.name, pagos: result.imported, omitidos: result.skipped, conError: result.errors, total: result.total },
          });
          return NextResponse.json({ success: true, data: result });
        }
        const result = await commitPeopleImport(session.companyId, payload, options);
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
