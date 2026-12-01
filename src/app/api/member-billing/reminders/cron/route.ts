import { NextResponse } from 'next/server';
import { runBillingRemindersCron } from '@/modules/member-billing/services/reminders-cron.service';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { captureExceptionAndFlush } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    }
    const result = await runBillingRemindersCron();
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:socios-cobros' });
    return NextResponse.json({ success: false, error: 'Error al ejecutar el cron de Socios y Cobros' }, { status: 500 });
  }
}
