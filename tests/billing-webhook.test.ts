/**
 * Avisos del servicio de cobros (ADR 0019) en /api/billing/webhook: (1) sin su secreto o con firma mala no se
 * aplica nada, (2) solo `suscripcion.activar` y `cuenta.suspender`: el secreto del servicio de cobros NO sirve
 * para borrar ni reiniciar empresas, (3) usa los mismos manejadores que la Supersuite.
 */
import { createHmac } from 'node:crypto';

jest.mock('next/server', () => ({
  NextResponse: { json: (cuerpo: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => cuerpo }) },
}));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/supersuite/ordenes', () => ({
  manejadoresOrdenes: {
    'suscripcion.activar': jest.fn(async () => ({ mensaje: 'activada' })),
    'cuenta.suspender': jest.fn(async () => ({ mensaje: 'suspendida' })),
    'empresa.eliminar.confirmar': jest.fn(async () => ({ mensaje: 'BORRADA' })),
    'modulo.activar': jest.fn(async () => ({ mensaje: 'módulo' })),
  },
}));

import { manejadoresOrdenes } from '@/lib/supersuite/ordenes';
import { POST } from '@/app/api/billing/webhook/route';

const SECRETO = 'whsec_cobros';
const firmar = (cuerpo: string, secreto = SECRETO, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secreto).update(`${t}.${cuerpo}`).digest('hex')}`;

async function enviar(tipo: string, opts: { firma?: string; secreto?: string } = {}) {
  const cuerpo = JSON.stringify({ id: 1, proyecto: 'aether', tipo, clienteId: 'c1', datos: {}, creadaEn: new Date().toISOString(), intento: 1 });
  const r = await POST(new Request('https://aether.test/api/billing/webhook', { method: 'POST', headers: { 'x-billing-signature': opts.firma ?? firmar(cuerpo, opts.secreto) }, body: cuerpo }));
  return { status: r.status, cuerpo: (await r.json()) as { ok: boolean; mensaje?: string } };
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.BILLING_WEBHOOK_SECRET = SECRETO;
  process.env.SUPERSUITE_WEBHOOK_SECRET = 'otro-secreto';
});

describe('/api/billing/webhook', () => {
  it('aplica suscripcion.activar y cuenta.suspender con la firma del servicio de cobros', async () => {
    expect(await enviar('suscripcion.activar')).toMatchObject({ status: 200, cuerpo: { ok: true, mensaje: 'activada' } });
    expect(await enviar('cuenta.suspender')).toMatchObject({ status: 200, cuerpo: { ok: true, mensaje: 'suspendida' } });
  });

  it('no aplica ninguna otra orden, aunque la firma sea válida', async () => {
    for (const tipo of ['empresa.eliminar.confirmar', 'modulo.activar', 'empresa.reiniciar.confirmar']) {
      const r = await enviar(tipo);
      expect(r.cuerpo.ok).toBe(false);
    }
    expect(manejadoresOrdenes['empresa.eliminar.confirmar' as keyof typeof manejadoresOrdenes]).not.toHaveBeenCalled();
    expect(manejadoresOrdenes['modulo.activar' as keyof typeof manejadoresOrdenes]).not.toHaveBeenCalled();
  });

  it('el secreto de la Supersuite no sirve en esta ruta', async () => {
    expect((await enviar('suscripcion.activar', { secreto: 'otro-secreto' })).status).toBe(401);
    expect(manejadoresOrdenes['suscripcion.activar' as keyof typeof manejadoresOrdenes]).not.toHaveBeenCalled();
  });

  it('firma ausente, mala o vieja → 401 y no se aplica nada', async () => {
    expect((await enviar('cuenta.suspender', { firma: 't=1,v1=00' })).status).toBe(401);
    const vieja = firmar('{}', SECRETO, Math.floor(Date.now() / 1000) - 3600);
    expect((await enviar('cuenta.suspender', { firma: vieja })).status).toBe(401);
    expect(manejadoresOrdenes['cuenta.suspender' as keyof typeof manejadoresOrdenes]).not.toHaveBeenCalled();
  });

  it('sin BILLING_WEBHOOK_SECRET no acepta nada (503)', async () => {
    delete process.env.BILLING_WEBHOOK_SECRET;
    expect((await enviar('suscripcion.activar')).status).toBe(503);
  });
});
