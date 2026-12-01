import { NextResponse } from 'next/server';
import { refreshExchangeRates } from '@/modules/currency/services/rates.service';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { captureExceptionAndFlush } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) {
      return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    }
    const result = await refreshExchangeRates();
    return NextResponse.json({
      success: true,
      currencies: result.currencies,
      providerUpdatedAt: result.providerUpdatedAt.toISOString(),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:tipos-de-cambio' });
    return NextResponse.json({ success: false, error: 'No se pudieron actualizar los tipos de cambio' }, { status: 500 });
  }
}
