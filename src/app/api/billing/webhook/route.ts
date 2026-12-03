import { NextResponse } from 'next/server';
import { captureException } from '@/lib/observability';
import { readTextWithLimit } from '@/lib/security/body-limit';
import { responderWebhook, type ManejadorOrdenes } from '@/lib/supersuite/cliente';
import { manejadoresOrdenes } from '@/lib/supersuite/ordenes';

/**
 * Avisos del servicio central de cobros (Webpay Oneclick, ADR 0019): un cobro quedó pagado o una suscripción se
 * suspendió por falta de pago. Es la misma orden firmada de la Supersuite y se aplica con los MISMOS manejadores
 * (`suscripcion.activar`, `cuenta.suspender`), pero entra por esta ruta con su propio secreto
 * (`BILLING_WEBHOOK_SECRET`, firma `X-Billing-Signature` con el formato `t=<unix>,v1=<hmac>`).
 *
 * Por qué una ruta aparte: el servicio de cobros guarda llaves de Transbank y es otro proyecto. Si firmara con
 * `SUPERSUITE_WEBHOOK_SECRET`, quien lo comprometiera podría mandar CUALQUIER orden (reiniciar o eliminar una
 * empresa). Aquí solo se aceptan las dos de abajo; el resto responde «no sabe aplicar».
 *
 * Sin sesión a propósito (lo llama un servidor): la autenticación es la firma, con marca de tiempo de máximo 5
 * minutos. Sin secreto configurado el endpoint no acepta nada. Ambas órdenes son idempotentes, así que una
 * reentrega (o un reintento del servicio) no cambia nada.
 */
const PERMITIDAS = ['suscripcion.activar', 'cuenta.suspender'] as const;

const MAX_BODY_BYTES = 16 * 1024;

// `manejadoresOrdenes` es un registro por tipo (no la forma de función única del SDK).
const registro = manejadoresOrdenes as Extract<ManejadorOrdenes, Record<string, unknown>>;
const manejadores: ManejadorOrdenes = Object.fromEntries(PERMITIDAS.map((tipo) => [tipo, registro[tipo]]).filter(([, fn]) => fn));

export async function POST(req: Request) {
  const secreto = process.env.BILLING_WEBHOOK_SECRET?.trim();
  if (!secreto) return NextResponse.json({ ok: false, mensaje: 'Los avisos del servicio de cobros no están configurados en Aether' }, { status: 503 });
  try {
    const cuerpo = await readTextWithLimit(req, MAX_BODY_BYTES);
    if (cuerpo === null) return NextResponse.json({ ok: false, mensaje: 'El aviso supera el tamaño máximo' }, { status: 413 });
    const r = await responderWebhook(secreto, manejadores, req.headers.get('x-billing-signature'), cuerpo);
    return NextResponse.json(r.cuerpo, { status: r.status });
  } catch (error) {
    captureException(error, { module: 'billing', extra: { step: 'webhook' } });
    return NextResponse.json({ ok: false, mensaje: 'Error interno de Aether' }, { status: 500 });
  }
}
