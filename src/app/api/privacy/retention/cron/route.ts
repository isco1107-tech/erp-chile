import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { captureExceptionAndFlush, captureMessage } from '@/lib/observability';
import { runRetention } from '@/lib/privacy/retention';

export const dynamic = 'force-dynamic';

/**
 * Retención de datos personales (Ley 21.719). Autenticada por `CRON_SECRET`. Por defecto SIMULA y
 * solo informa cuántos registros cumplieron su plazo; elimina únicamente con
 * `PRIVACY_RETENTION_EXECUTE=1`. Nunca registra contenido, solo conteos.
 */
export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    const execute = process.env.PRIVACY_RETENTION_EXECUTE === '1';
    const result = await runRetention({ execute });
    captureMessage(execute ? 'Retención de datos personales aplicada' : 'Retención de datos personales (simulación)', 'info', {
      module: 'proteccion-datos',
      extra: { rules: result.rules.map((r) => ({ key: r.key, affected: r.affected })) },
    });
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:privacy-retention' });
    return NextResponse.json({ success: false, error: 'Error al ejecutar la retención' }, { status: 500 });
  }
}
