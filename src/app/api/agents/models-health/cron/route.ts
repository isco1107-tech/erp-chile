import { NextResponse } from 'next/server';
import { captureExceptionAndFlush, captureMessage } from '@/lib/observability';
import { isCronAuthorized } from '@/lib/security/cron-auth';
import { probeAgentModels } from '@/modules/agents/services/gemini-agent';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Cron diario de salud de los modelos de IA (Asistente y agentes). Hace una llamada mínima real a
 * NVIDIA y a Gemini; si un modelo fue retirado, el cliente ya elige solo un reemplazo del catálogo
 * del proveedor y deja un aviso. Si un proveedor configurado no responde de ninguna forma, queda un
 * error en observabilidad ANTES de que un usuario vea «el asistente no pudo responder». No guarda
 * nada ni envía datos de empresas: el texto de la prueba es fijo.
 */
export async function GET(req: Request) {
  try {
    if (!isCronAuthorized(req)) return NextResponse.json({ success: false, error: 'No autorizado' }, { status: 401 });
    const probes = await probeAgentModels();
    const configured = [probes.nvidia, probes.gemini].filter((probe) => probe.configured);
    const working = configured.filter((probe) => probe.ok);
    const failing = Object.entries(probes).filter(([, probe]) => probe.configured && !probe.ok).map(([name]) => name);
    if (failing.length > 0) {
      captureMessage(`Modelos de IA sin respuesta: ${failing.join(', ')}`, working.length === 0 ? 'error' : 'warn', {
        module: 'agents',
        extra: { probes },
      });
    }
    // Sin ningún proveedor sano el Asistente está caído: el cron falla a propósito para que se note.
    const healthy = configured.length > 0 && working.length > 0;
    return NextResponse.json({ success: healthy, probes, timestamp: new Date().toISOString() }, { status: healthy ? 200 : 503 });
  } catch (error) {
    await captureExceptionAndFlush(error, { module: 'cron:modelos-ia' });
    return NextResponse.json({ success: false, error: 'Error al revisar los modelos de IA' }, { status: 500 });
  }
}
