import { NextResponse } from 'next/server';
import { captureExceptionAndFlush } from '@/lib/observability';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { syncSiiSubmissions } from '@/modules/dte/services/sii-submission.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Cron del envío al SII: consulta el resultado de los documentos enviados que
 * aún no tienen respuesta y, en las empresas con envío automático, sube los
 * que quedaron pendientes (SII caído al emitir, por ejemplo). Solo devuelve
 * contadores: ni RUT ni folios salen de acá.
 */
export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    const summary = await syncSiiSubmissions();
    return NextResponse.json({ success: true, ...summary, timestamp: new Date().toISOString() });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:dte-sii' });
    return NextResponse.json({ success: false, error: 'Error al ejecutar el cron del SII' }, { status: 500 });
  }
}
