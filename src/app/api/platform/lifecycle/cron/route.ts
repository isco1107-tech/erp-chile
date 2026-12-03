import { NextResponse } from 'next/server';
import { captureExceptionAndFlush } from '@/lib/observability';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { runCompanyLifecycle } from '@/modules/platform/services/company-lifecycle.service';

export const dynamic = 'force-dynamic';

/**
 * Cron diario del ciclo de vida de las empresas: suspende las pruebas vencidas, cancela las
 * solicitudes de eliminación cuya ventana pasó (y devuelve esas empresas a SUSPENDED) y limpia
 * sesiones, enlaces de recuperación e invitaciones viejas. Ver `company-lifecycle.service.ts`.
 */
export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    const run = await runCompanyLifecycle();
    return NextResponse.json({ success: run.failures.length === 0, ...run, timestamp: new Date().toISOString() });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:ciclo-de-vida' });
    return NextResponse.json({ success: false, error: 'Error al ejecutar el cron de ciclo de vida' }, { status: 500 });
  }
}
