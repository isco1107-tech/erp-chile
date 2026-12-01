import { NextResponse } from 'next/server';
import { runMonthlyBillingReportCron } from '@/modules/member-billing/services/report.service';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { captureExceptionAndFlush } from '@/lib/observability';

export const dynamic = 'force-dynamic';

/**
 * Informe mensual de Socios y Cobros (mes anterior, con Excel) por correo a
 * quienes pueden ver el módulo. Corre los primeros días de cada mes: cada
 * empresa lo recibe una sola vez y, si una corrida falla, la siguiente reintenta.
 */
export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    }
    const result = await runMonthlyBillingReportCron();
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:socios-cobros-informe' });
    return NextResponse.json({ success: false, error: 'Error al ejecutar el informe mensual de Socios y Cobros' }, { status: 500 });
  }
}
