import { NextResponse } from 'next/server';
import { getAuthContext, authErrorMessage } from '@/lib/auth/guards';
import { captureException } from '@/lib/observability';
import { getCompanyIndicators } from '@/modules/currency/services/market-indicators.service';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/currency/indicators` → UF, dólar y demás indicadores según el país
 * de la empresa de la sesión (Chile: UF/dólar observado/euro/UTM; Argentina:
 * oficial/blue/MEP/CCL; otros: dólar y euro en su moneda base).
 */
export async function GET() {
  try {
    const context = await getAuthContext();
    const result = await getCompanyIndicators(context.companyId, context.countryCode, context.baseCurrency);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const authMessage = authErrorMessage(error);
    if (authMessage) return NextResponse.json({ success: false, error: authMessage }, { status: 401 });
    captureException(error, { module: 'indicadores' });
    return NextResponse.json({ success: false, error: 'No se pudieron leer los indicadores' }, { status: 500 });
  }
}
