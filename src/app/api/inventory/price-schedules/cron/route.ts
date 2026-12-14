import { NextResponse } from 'next/server';
import { captureExceptionAndFlush } from '@/lib/observability';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { applyDuePriceSchedules } from '@/modules/inventory/services/price-schedule.service';

export const dynamic = 'force-dynamic';

/**
 * Cron diario (04:10 UTC = poco después de la medianoche de Santiago): aplica
 * los cambios de precio programados cuyo día ya empezó. Cada uno queda en el
 * historial de precios y, por lo tanto, en la cola de etiquetas.
 */
export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    const result = await applyDuePriceSchedules();
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:precios-programados' });
    return NextResponse.json({ success: false, error: 'Error al aplicar los precios programados' }, { status: 500 });
  }
}
