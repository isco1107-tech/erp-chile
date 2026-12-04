/**
 * Órdenes de la consola SaaS de la Supersuite (src/lib/supersuite/ordenes.ts y
 * el webhook /api/supersuite/ordenes): (1) sin firma válida no se aplica nada,
 * (2) cada orden usa los servicios de la plataforma con su validación, (3) nunca
 * se quita un módulo de forma implícita y (4) lo que no se puede aplicar vuelve
 * como fallo con un mensaje claro, nunca en silencio. Es la única vía de
 * administración de la plataforma: Aether no tiene superusuarios propios.
 */
import { createHmac } from 'node:crypto';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('next/server', () => ({
  NextResponse: { json: (cuerpo: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => cuerpo }) },
  after: jest.fn(),
}));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
jest.mock('@/lib/supersuite/index', () => ({ sincronizarEmpresaSupersuite: jest.fn(), solicitudModulosAtendidaSupersuite: jest.fn() }));
jest.mock('@/lib/notifications/company-notification', () => ({ notifyCompany: jest.fn() }));
jest.mock('@/modules/platform/services/platform.service', () => ({
  updateTenantPlan: jest.fn(),
  setTenantStatus: jest.fn(),
  createTenant: jest.fn(),
  disableTenantIpAllowlist: jest.fn(),
  grantCompanyMembership: jest.fn(),
  revokeCompanyMembership: jest.fn(),
}));
jest.mock('@/modules/platform/services/company-erasure.service', () => ({
  requestErasure: jest.fn(),
  confirmErasure: jest.fn(),
  cancelErasure: jest.fn(),
}));
jest.mock('@/modules/platform/services/data-erasure.service', () => ({
  reviewDataErasureRequest: jest.fn(),
  approveDataErasureRequest: jest.fn(),
  rejectDataErasureRequest: jest.fn(),
}));
jest.mock('@/lib/prisma', () => ({
  prisma: {
    company: { findUnique: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
    userSession: { updateMany: jest.fn() },
    auditLog: { findFirst: jest.fn() },
    companyMembership: { findFirst: jest.fn() },
  },
}));

import { prisma } from '@/lib/prisma';
import { createAuditLog } from '@/lib/auth/audit';
import { notifyCompany } from '@/lib/notifications/company-notification';
import { solicitudModulosAtendidaSupersuite } from '@/lib/supersuite';
import * as platform from '@/modules/platform/services/platform.service';
import * as erasure from '@/modules/platform/services/company-erasure.service';
import * as dataErasure from '@/modules/platform/services/data-erasure.service';
import { cuentaConPlan, flagsDeModulo, planDeAether } from '@/lib/supersuite/modulos';
import { MAX_WAREHOUSES, PLAN_PRESETS } from '@/lib/pricing/presets';
import { MAX_WEB_SITES_CEILING } from '@/lib/web-sites/constants';
import { DEFAULT_FEATURES } from '@/lib/auth/modules';
import { POST } from '@/app/api/supersuite/ordenes/route';

const SECRETO = 'whsec_prueba';
const findUnique = prisma.company.findUnique as jest.Mock;
const findMany = prisma.company.findMany as jest.Mock;
const sesiones = prisma.userSession.updateMany as jest.Mock;
const updateTenantPlan = platform.updateTenantPlan as jest.Mock;
const setTenantStatus = platform.setTenantStatus as jest.Mock;
const createTenant = platform.createTenant as jest.Mock;
const auditoria = prisma.auditLog.findFirst as jest.Mock;
const membresia = prisma.companyMembership.findFirst as jest.Mock;

function firmar(cuerpo: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac('sha256', SECRETO).update(`${t}.${cuerpo}`).digest('hex')}`;
}

let siguienteId = 1;
async function enviar(tipo: string, datos: Record<string, unknown> = {}, clienteId: string | null = 'c1', firma?: string) {
  const cuerpo = JSON.stringify({ id: siguienteId++, proyecto: 'aether', tipo, clienteId, datos, creadaEn: new Date().toISOString(), intento: 1 });
  const req = new Request('https://aether.test/api/supersuite/ordenes', {
    method: 'POST',
    headers: { 'x-supersuite-firma': firma ?? firmar(cuerpo) },
    body: cuerpo,
  });
  const r = await POST(req);
  return { status: r.status, cuerpo: (await r.json()) as { ok: boolean; mensaje?: string } };
}

const empresa = (extra: Record<string, unknown> = {}) => ({
  id: 'c1', planName: 'Base', maxUsers: 2, maxWarehouses: 1, status: 'ACTIVE',
  features: { ...DEFAULT_FEATURES, hasPos: false, hasPayroll: false },
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  process.env.SUPERSUITE_WEBHOOK_SECRET = SECRETO;
  findUnique.mockResolvedValue(empresa());
});

describe('equivalencias puras', () => {
  it('un módulo se reconoce por su nombre en la Supersuite o por su id del tarifario', () => {
    expect(flagsDeModulo('pos')).toEqual(['hasPos']);
    expect(flagsDeModulo('rrhh')).toEqual(flagsDeModulo('payroll'));
    expect(flagsDeModulo('no-existe')).toEqual([]);
    // Lo que se vende junto se activa junto (entradas y votación del público).
    expect(flagsDeModulo('entradas')).toContain('hasTicketing');
    expect(flagsDeModulo('entradas')).toEqual(flagsDeModulo('votacion'));
  });

  it('el plan se busca sin importar tildes ni mayúsculas', () => {
    expect(planDeAether('gestion')).toBe('Gestión');
    expect(planDeAether('TOTAL')).toBe('Total');
    expect(planDeAether('Platino')).toBeNull();
  });

  it('cambiar de plan suma sus módulos y límites sin quitar nada de lo que ya había', () => {
    const actual = { features: { ...PLAN_PRESETS.Base.features, hasPayroll: true }, maxUsers: 40, maxWarehouses: 1 };
    const r = cuentaConPlan('Comercio', actual)!;
    expect(r.features.hasPayroll).toBe(true);
    for (const [flag, valor] of Object.entries(PLAN_PRESETS.Comercio.features)) if (valor) expect(r.features[flag as keyof typeof r.features]).toBe(true);
    expect(r.maxUsers).toBe(40);
    expect(r.maxWarehouses).toBeGreaterThanOrEqual(PLAN_PRESETS.Comercio.maxWarehouses);
    expect(cuentaConPlan('Inventado', actual)).toBeNull();
  });
});

describe('webhook de órdenes', () => {
  it('sin secreto configurado no acepta nada', async () => {
    delete process.env.SUPERSUITE_WEBHOOK_SECRET;
    expect((await enviar('modulo.activar', { modulo: 'pos' })).status).toBe(503);
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('una firma inválida o vencida se rechaza sin tocar nada', async () => {
    expect((await enviar('modulo.activar', { modulo: 'pos' }, 'c1', 't=1,v1=00')).status).toBe(401);
    const viejo = Math.floor(Date.now() / 1000) - 3600;
    const cuerpo = '{}';
    expect((await enviar('modulo.activar', { modulo: 'pos' }, 'c1', firmar(cuerpo, viejo))).status).toBe(401);
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('activar un módulo usa el servicio de la plataforma y queda en la bitácora', async () => {
    const r = await enviar('modulo.activar', { modulo: 'pos' });
    expect(r).toMatchObject({ status: 200, cuerpo: { ok: true, mensaje: 'Activado en Aether: pos' } });
    const [companyId, input] = (updateTenantPlan as jest.Mock).mock.calls[0];
    expect(companyId).toBe('c1');
    expect(input).toMatchObject({ planName: 'Base', maxUsers: 2, maxWarehouses: 1 });
    expect(input.features.hasPos).toBe(true);
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', userEmail: 'supersuite', entity: 'CompanyFeatures' }));
    // Si la empresa había pedido módulos o un plan, la solicitud abierta queda atendida.
    expect(solicitudModulosAtendidaSupersuite).toHaveBeenCalledWith('c1');
  });

  it('activa varios módulos en una sola escritura y avisa la tarifa mensual resultante', async () => {
    const r = await enviar('modulo.activar', { modulos: ['pos', 'sitios_web', 'multibodega', 'pos'] });
    expect(r.cuerpo).toMatchObject({ ok: true, mensaje: 'Activado en Aether: pos, sitios_web, multibodega' });
    expect(updateTenantPlan).toHaveBeenCalledTimes(1);
    const [, input] = updateTenantPlan.mock.calls[0];
    expect(input.features).toMatchObject({ hasPos: true, hasWebSites: true, hasMultipleWarehouses: true });
    const datos = (r.cuerpo as unknown as { datos: { cambiados: string[]; tarifaMensual: number } }).datos;
    expect(datos.cambiados).toEqual(['pos', 'sitios_web', 'multibodega']);
    expect(datos.tarifaMensual).toBeGreaterThan(0);
  });

  it('los módulos que no tenían nombre en la Supersuite ahora se piden por nombre', async () => {
    for (const nombre of ['reportes', 'multibodega', 'agentes', 'organigrama', 'produccion_en_vivo', 'multiempresa', 'inteligencia', 'sitios_web']) {
      updateTenantPlan.mockClear();
      expect((await enviar('modulo.activar', { modulo: nombre })).cuerpo.ok).toBe(true);
      expect(updateTenantPlan).toHaveBeenCalledTimes(1);
    }
  });

  it('encender una funcionalidad que vive dentro de otro módulo enciende también al padre; apagarla no lo apaga', async () => {
    const r = await enviar('modulo.activar', { modulo: 'stock_muerto' });
    expect(r.cuerpo).toMatchObject({ ok: true, mensaje: 'Activado en Aether: stock_muerto' });
    expect(updateTenantPlan.mock.calls[0][1].features).toMatchObject({ hasDeadStock: true, hasRetailMetrics: true });

    // Con el hijo encendido pero el padre apagado, "ya estaba activo" no es verdad: se enciende el padre.
    updateTenantPlan.mockClear();
    findUnique.mockResolvedValue(empresa({ features: { ...DEFAULT_FEATURES, hasDeadStock: true, hasRetailMetrics: false } }));
    expect((await enviar('modulo.activar', { modulo: 'stock_muerto' })).cuerpo.ok).toBe(true);
    expect(updateTenantPlan.mock.calls[0][1].features).toMatchObject({ hasDeadStock: true, hasRetailMetrics: true });

    updateTenantPlan.mockClear();
    findUnique.mockResolvedValue(empresa({ features: { ...DEFAULT_FEATURES, hasDeadStock: true, hasRetailMetrics: true } }));
    expect((await enviar('modulo.desactivar', { modulo: 'stock_muerto' })).cuerpo.ok).toBe(true);
    expect(updateTenantPlan.mock.calls[0][1].features).toMatchObject({ hasDeadStock: false, hasRetailMetrics: true });

    // Apagar el padre oculta al hijo sin borrarle su interruptor: al volver, vuelve como estaba.
    updateTenantPlan.mockClear();
    expect((await enviar('modulo.desactivar', { modulo: 'metricas_retail' })).cuerpo.ok).toBe(true);
    expect(updateTenantPlan.mock.calls[0][1].features).toMatchObject({ hasDeadStock: true, hasRetailMetrics: false });
  });

  it('un nombre inexistente en una lista no deja la orden a medias', async () => {
    const r = await enviar('modulo.activar', { modulos: ['pos', 'teletransporte', 'otro'] });
    expect(r.cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('"teletransporte", "otro"') });
    expect(r.cuerpo.mensaje).toContain('modulos.listar');
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('ningún módulo es obligatorio: también se apaga lo de la plataforma base', async () => {
    findUnique.mockResolvedValue(empresa({ features: { ...DEFAULT_FEATURES, hasInventory: true, hasPos: true } }));
    const r = await enviar('modulo.desactivar', { modulos: ['pos', 'inventario'] });
    expect(r.cuerpo.ok).toBe(true);
    expect(updateTenantPlan.mock.calls[0][1].features).toMatchObject({ hasPos: false, hasInventory: false });
  });

  it('modulos.listar entrega el catálogo; con empresa, su estado y si va en su plan', async () => {
    const general = (await enviar('modulos.listar', {}, null)).cuerpo as unknown as { ok: boolean; datos: { modulos: { id: string; estado?: string }[]; planes: { nombre: string }[] } };
    expect(general.ok).toBe(true);
    expect(general.datos.modulos.map((m) => m.id)).toEqual(expect.arrayContaining(['pos', 'web-sites', 'ventas', 'academia']));
    expect(general.datos.modulos.every((m) => m.estado === undefined)).toBe(true);
    expect(general.datos.planes.map((p) => p.nombre)).toEqual(expect.arrayContaining(['Base', 'Comercio', 'Total']));

    findUnique.mockResolvedValue(empresa({ planName: 'Comercio', features: { ...DEFAULT_FEATURES, hasPos: true, hasPurchases: false, hasWebSites: true } }));
    const deEmpresa = (await enviar('modulos.listar')).cuerpo as unknown as { datos: { modulos: { id: string; estado: string; incluidoEnPlan: boolean }[] } };
    const porId = Object.fromEntries(deEmpresa.datos.modulos.map((m) => [m.id, m]));
    expect(porId.pos).toMatchObject({ estado: 'activo', incluidoEnPlan: true });
    expect(porId.purchases).toMatchObject({ estado: 'apagado', incluidoEnPlan: true });
    expect(porId['web-sites']).toMatchObject({ estado: 'activo', incluidoEnPlan: false });
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('activar algo que ya está activo no reescribe nada (idempotente)', async () => {
    findUnique.mockResolvedValue(empresa({ features: { ...DEFAULT_FEATURES, hasPos: true } }));
    expect((await enviar('modulo.activar', { modulo: 'pos' })).cuerpo).toEqual({ ok: true, mensaje: 'Ya estaba activo' });
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('lo que Aether no puede aplicar vuelve como fallo con el motivo', async () => {
    expect((await enviar('modulo.activar', { modulo: 'teletransporte' })).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('teletransporte') });
    expect((await enviar('plan.cambiar', { plan: 'Platino' })).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('Platino') });
    expect((await enviar('limites.ajustar', { usuariosMax: null })).cuerpo.ok).toBe(false);
    expect((await enviar('limites.ajustar', { bodegasMax: 99 })).cuerpo.ok).toBe(false);
    expect((await enviar('limites.ajustar', { sitiosMax: 0 })).cuerpo.ok).toBe(false);
    expect((await enviar('limites.ajustar', { sitiosMax: 100000 })).cuerpo.ok).toBe(false);
    expect((await enviar('limites.ajustar', {})).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('ningún límite') });
    findUnique.mockResolvedValue(null);
    expect((await enviar('modulo.activar', { modulo: 'pos' })).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('no existe') });
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('limites.ajustar fija el tope de sitios web sin tocar usuarios ni bodegas y lo deja en la bitácora', async () => {
    findUnique.mockResolvedValue(empresa({ maxWebSites: 30 }));
    const r = await enviar('limites.ajustar', { sitiosMax: 3 });
    expect(r.cuerpo).toMatchObject({ ok: true, mensaje: 'Límites actualizados', datos: { usuariosMax: 2, bodegasMax: 1, sitiosMax: 3 } });
    const [companyId, input] = updateTenantPlan.mock.calls[0];
    expect(companyId).toBe('c1');
    expect(input).toMatchObject({ maxUsers: 2, maxWarehouses: 1, maxWebSites: 3 });
    expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', userEmail: 'supersuite', metadata: expect.objectContaining({ maxWebSites: 3, tipo: 'limites.ajustar' }) }));
  });

  it('limites.ajustar: «sin tope» de bodegas y sitios es el máximo de Aether; de usuarios se rechaza', async () => {
    findUnique.mockResolvedValue(empresa({ maxWebSites: 30 }));
    const r = await enviar('limites.ajustar', { usuariosMax: 6, bodegasMax: null, sitiosMax: null });
    expect(r.cuerpo).toMatchObject({ ok: true, datos: { usuariosMax: 6, bodegasMax: MAX_WAREHOUSES, sitiosMax: MAX_WEB_SITES_CEILING } });
    expect(r.cuerpo.mensaje).toContain('sin tope');
    expect(updateTenantPlan.mock.calls[0][1]).toMatchObject({ maxUsers: 6, maxWarehouses: MAX_WAREHOUSES, maxWebSites: MAX_WEB_SITES_CEILING });

    updateTenantPlan.mockClear();
    const sinUsuarios = await enviar('limites.ajustar', { usuariosMax: null, bodegasMax: 2 });
    expect(sinUsuarios.cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('cobra por usuario') });
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it('ajustar usuarios o bodegas conserva el tope de sitios vigente: no lo devuelve al de fábrica', async () => {
    findUnique.mockResolvedValue(empresa({ maxWebSites: 7 }));
    await enviar('limites.ajustar', { usuariosMax: 9 });
    expect(updateTenantPlan.mock.calls[0][1]).toMatchObject({ maxUsers: 9, maxWarehouses: 1, maxWebSites: 7 });
  });

  it('activar un módulo o cambiar de plan tampoco toca el tope de sitios', async () => {
    findUnique.mockResolvedValue(empresa({ maxWebSites: 12 }));
    await enviar('modulo.activar', { modulo: 'pos' });
    await enviar('plan.cambiar', { plan: 'comercio' });
    for (const [, input] of updateTenantPlan.mock.calls) expect(input.maxWebSites).toBe(12);
  });

  it('cambiar de plan no quita los módulos que ya tenía', async () => {
    findUnique.mockResolvedValue(empresa({ features: { ...DEFAULT_FEATURES, hasPayroll: true } }));
    expect((await enviar('plan.cambiar', { plan: 'comercio' })).cuerpo.ok).toBe(true);
    const [, input] = (updateTenantPlan as jest.Mock).mock.calls[0];
    expect(input.planName).toBe('Comercio');
    expect(input.features.hasPayroll).toBe(true);
  });

  it('suspender y reactivar cambian el estado; una cancelada no se toca', async () => {
    expect((await enviar('cuenta.suspender', { motivo: 'pago atrasado' })).cuerpo.ok).toBe(true);
    expect(setTenantStatus).toHaveBeenCalledWith('c1', 'SUSPENDED');
    findUnique.mockResolvedValue(empresa({ status: 'SUSPENDED' }));
    expect((await enviar('cuenta.reactivar')).cuerpo.ok).toBe(true);
    expect(setTenantStatus).toHaveBeenLastCalledWith('c1', 'ACTIVE');
    findUnique.mockResolvedValue(empresa({ status: 'CANCELLED' }));
    expect((await enviar('cuenta.reactivar')).cuerpo.ok).toBe(false);
    expect(setTenantStatus).toHaveBeenCalledTimes(2);
  });

  it('una empresa con eliminación pendiente: suspender no hace nada y reactivar la devuelve a operar', async () => {
    findUnique.mockResolvedValue(empresa({ status: 'PENDING_DELETION' }));
    expect((await enviar('cuenta.suspender')).cuerpo).toMatchObject({ ok: true, mensaje: 'Ya estaba suspendida, con su eliminación pendiente' });
    expect(setTenantStatus).not.toHaveBeenCalled();
    (erasure.cancelErasure as jest.Mock).mockResolvedValue(1);
    // Antes respondía «Ya estaba activa» sin tocar nada: la empresa quedaba fuera con la eliminación en curso.
    expect((await enviar('cuenta.reactivar')).cuerpo.ok).toBe(true);
    expect(setTenantStatus).toHaveBeenCalledWith('c1', 'ACTIVE');
    expect(erasure.cancelErasure).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', kind: 'DELETE' }));
  });

  it('una empresa en prueba se reactiva sin tocarla (ya opera)', async () => {
    findUnique.mockResolvedValue(empresa({ status: 'TRIAL' }));
    expect((await enviar('cuenta.reactivar')).cuerpo).toMatchObject({ ok: true, mensaje: 'Ya estaba activa' });
    expect(setTenantStatus).not.toHaveBeenCalled();
  });

  describe('pago de la suscripción (suscripcion.activar, ADR 0019)', () => {
    const updateMany = prisma.company.updateMany as jest.Mock;
    beforeEach(() => updateMany.mockResolvedValue({ count: 1 }));

    it('una empresa en prueba que paga pasa a ACTIVE y pierde la fecha de fin: el cron ya no la suspende', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'TRIAL', trialEndsAt: new Date('2026-12-20T03:00:00Z') }));
      expect((await enviar('suscripcion.activar')).cuerpo.ok).toBe(true);
      expect(updateMany).toHaveBeenCalledWith({ where: { id: 'c1', status: 'TRIAL' }, data: { status: 'ACTIVE', trialEndsAt: null } });
      expect(setTenantStatus).not.toHaveBeenCalled();
      expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', userEmail: 'supersuite' }));
    });

    it('una empresa suspendida por no pagar vuelve a ACTIVE (igual que cuenta.reactivar)', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'SUSPENDED' }));
      expect((await enviar('suscripcion.activar')).cuerpo.ok).toBe(true);
      expect(setTenantStatus).toHaveBeenCalledWith('c1', 'ACTIVE');
      expect(updateMany).not.toHaveBeenCalled();
    });

    it('reentregada sobre una empresa ya activa no cambia nada', async () => {
      expect((await enviar('suscripcion.activar')).cuerpo).toMatchObject({ ok: true, mensaje: 'Ya estaba activa' });
      expect(setTenantStatus).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
    });

    it('una empresa cancelada no se reactiva por un pago', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'CANCELLED' }));
      expect((await enviar('suscripcion.activar')).cuerpo.ok).toBe(false);
      expect(setTenantStatus).not.toHaveBeenCalled();
    });

    it('sin firma válida no se aplica nada', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'TRIAL' }));
      expect((await enviar('suscripcion.activar', {}, 'c1', 't=1,v1=00')).status).toBe(401);
      expect(updateMany).not.toHaveBeenCalled();
    });
  });

  describe('período de prueba (prueba.extender)', () => {
    const updateMany = prisma.company.updateMany as jest.Mock;
    beforeEach(() => updateMany.mockResolvedValue({ count: 1 }));

    it('extiende una prueba vigente por días y lo deja en la bitácora', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'TRIAL', trialEndsAt: new Date(Date.now() + 86_400_000) }));
      const r = await enviar('prueba.extender', { dias: 14 });
      expect(r.cuerpo.ok).toBe(true);
      const { where, data } = updateMany.mock.calls[0][0];
      expect(where).toEqual({ id: 'c1', status: { in: ['TRIAL', 'SUSPENDED'] } });
      expect(data.status).toBe('TRIAL');
      expect(data.trialEndsAt.getTime()).toBeGreaterThan(Date.now() + 13 * 86_400_000);
      expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ entity: 'Company', companyId: 'c1' }));
    });

    it('una prueba vencida (suspendida por el cron) vuelve a TRIAL con una fecha', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'SUSPENDED', trialEndsAt: new Date(Date.now() - 86_400_000) }));
      expect((await enviar('prueba.extender', { hasta: '2099-01-31' })).cuerpo.ok).toBe(true);
      expect(updateMany.mock.calls[0][0].data.trialEndsAt.toISOString()).toBe('2099-01-31T23:59:59.999Z');
    });

    it('rechaza lo que no corresponde sin tocar la empresa', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'ACTIVE', trialEndsAt: null }));
      expect((await enviar('prueba.extender', { dias: 7 })).cuerpo.ok).toBe(false);
      findUnique.mockResolvedValue(empresa({ status: 'SUSPENDED', trialEndsAt: null }));
      expect((await enviar('prueba.extender', { dias: 7 })).cuerpo.ok).toBe(false);
      findUnique.mockResolvedValue(empresa({ status: 'TRIAL', trialEndsAt: null }));
      expect((await enviar('prueba.extender', { dias: 0 })).cuerpo.ok).toBe(false);
      expect((await enviar('prueba.extender', { dias: 400 })).cuerpo.ok).toBe(false);
      expect((await enviar('prueba.extender', { hasta: '2001-01-01' })).cuerpo.ok).toBe(false);
      expect((await enviar('prueba.extender', {})).cuerpo.ok).toBe(false);
      findUnique.mockResolvedValue(empresa({ status: 'PENDING_DELETION', trialEndsAt: null }));
      expect((await enviar('prueba.extender', { dias: 7 })).cuerpo.ok).toBe(false);
      expect(updateMany).not.toHaveBeenCalled();
    });
  });

  it('cerrar sesiones se limita a la empresa indicada', async () => {
    sesiones.mockResolvedValue({ count: 3 });
    expect((await enviar('sesiones.cerrar')).cuerpo).toMatchObject({ ok: true, mensaje: 'Se cerraron 3 sesiones' });
    expect(sesiones.mock.calls[0][0].where).toEqual({ revokedAt: null, companyId: 'c1' });
  });

  it('un anuncio sin empresa va a todas las que operan, por la campanita', async () => {
    findMany.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }]);
    const r = await enviar('anuncio.publicar', { titulo: 'Mantención', mensaje: 'Domingo 02:00', nivel: 'aviso' }, null);
    expect(r.cuerpo).toMatchObject({ ok: true });
    expect(notifyCompany).toHaveBeenCalledTimes(2);
    expect(notifyCompany).toHaveBeenCalledWith('c2', expect.objectContaining({ severity: 'WARNING', title: 'Mantención' }));
  });

  describe('alta de empresas y accesos (lo que antes hacía la consola de Aether)', () => {
    const alta = {
      rut: '76.086.428-5', razonSocial: 'Mi Empresa SpA', plan: 'comercio', adminNombre: 'Ana Pérez', adminCorreo: 'ana@mi.cl', adminClave: 'Clave-Inicial-2026!',
    };

    it('crea la empresa con los módulos de su plan y obliga al Dueño a cambiar la clave inicial', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      const r = await enviar('empresa.crear', { ...alta, modulos: ['rrhh'] }, null);
      expect(r.cuerpo).toMatchObject({ ok: true, mensaje: 'Empresa Mi Empresa SpA creada', datos: { empresaId: 'nueva' } });
      const [input, opciones] = createTenant.mock.calls[0];
      expect(input).toMatchObject({ planName: 'Comercio', status: 'ACTIVE', adminEmail: 'ana@mi.cl' });
      expect(input.features.hasPayroll).toBe(true);
      expect(input.features.hasPos).toBe(PLAN_PRESETS.Comercio.features.hasPos);
      // La orden es la clave de provisión: una reentrega encuentra la empresa ya creada.
      expect(opciones).toEqual({ mustChangePassword: true, provisioningKey: expect.stringMatching(/^supersuite:\d+$/), trialEndsAt: null });
      const bitacora = (createAuditLog as jest.Mock).mock.calls[0][0];
      expect(bitacora).toMatchObject({ companyId: 'nueva', userEmail: 'supersuite', entity: 'Company', action: 'CREATE' });
      expect(JSON.stringify(bitacora)).not.toContain('Clave-Inicial-2026!');
    });

    it('acepta el administrador con los nombres genéricos de la Supersuite (correoDueno, nombreDueno)', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      const { adminNombre: _n, adminCorreo: _c, ...sinAdmin } = alta;
      void _n; void _c;
      const r = await enviar('empresa.crear', { ...sinAdmin, nombreDueno: 'Ana Pérez', correoDueno: 'ana@mi.cl' }, null);
      expect(r.cuerpo).toMatchObject({ ok: true });
      expect(createTenant.mock.calls[0][0]).toMatchObject({ adminName: 'Ana Pérez', adminEmail: 'ana@mi.cl' });
    });

    it('una reentrega de la misma alta no crea otra empresa (clave de provisión)', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false, alreadyProvisioned: true });
      const r = await enviar('empresa.crear', alta, null);
      expect(r.cuerpo).toMatchObject({ ok: true, mensaje: 'La empresa ya estaba creada', datos: { empresaId: 'nueva' } });
      expect(createAuditLog).not.toHaveBeenCalled();
    });

    it('una empresa en prueba nace con su fecha de término; la fecha exige estado TRIAL y futura', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'prueba', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      expect((await enviar('empresa.crear', { ...alta, estado: 'TRIAL', pruebaHasta: '2099-03-01', tipoEntidad: 'NONPROFIT' }, null)).cuerpo.ok).toBe(true);
      const [input, opciones] = createTenant.mock.calls[0];
      expect(input).toMatchObject({ status: 'TRIAL', legalEntityType: 'NONPROFIT' });
      expect(opciones.trialEndsAt.toISOString()).toBe('2099-03-01T23:59:59.999Z');
      expect((await enviar('empresa.crear', { ...alta, pruebaHasta: '2099-03-01' }, null)).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.crear', { ...alta, estado: 'TRIAL', pruebaHasta: '2001-03-01' }, null)).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.crear', { ...alta, estado: 'TRIAL', pruebaHasta: 'mañana' }, null)).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.crear', { ...alta, tipoEntidad: 'INVENTADA' }, null)).cuerpo.ok).toBe(false);
      expect(createTenant).toHaveBeenCalledTimes(1);
    });

    describe('empresas de otros países', () => {
      const argentina = { ...alta, pais: 'AR', rut: '30-12345678-1', tipoIdentificador: 'CUIT', moneda: 'ars', impuestoNombre: 'IVA', impuestoTasa: 21 };

      it('crea la empresa con su país, su identificador, su moneda y su impuesto', async () => {
        findUnique.mockResolvedValue(null);
        auditoria.mockResolvedValue(null);
        createTenant.mockResolvedValue({ company: { id: 'ar', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
        const r = await enviar('empresa.crear', argentina, null);
        expect(r.cuerpo).toMatchObject({ ok: true, datos: { empresaId: 'ar' } });
        expect(createTenant.mock.calls[0][0]).toMatchObject({ countryCode: 'AR', taxIdType: 'CUIT', baseCurrency: 'ARS', taxName: 'IVA', taxRatePercent: 21 });
        expect((createAuditLog as jest.Mock).mock.calls.at(-1)[0].metadata).toMatchObject({ pais: 'AR' });
      });

      it('fuera de Chile exige moneda, nombre y tasa del impuesto: no inventa valores', async () => {
        findUnique.mockResolvedValue(null);
        for (const faltante of ['moneda', 'impuestoNombre', 'impuestoTasa']) {
          const datos: Record<string, unknown> = { ...argentina };
          delete datos[faltante];
          expect((await enviar('empresa.crear', datos, null)).cuerpo.ok).toBe(false);
        }
        expect(createTenant).not.toHaveBeenCalled();
      });

      it('rechaza un identificador inválido para su país, un país o una moneda inexistentes y un tipo de otro país', async () => {
        findUnique.mockResolvedValue(null);
        expect((await enviar('empresa.crear', { ...argentina, rut: '30-12345678-2' }, null)).cuerpo.ok).toBe(false);
        expect((await enviar('empresa.crear', { ...argentina, pais: 'XX' }, null)).cuerpo.ok).toBe(false);
        expect((await enviar('empresa.crear', { ...argentina, moneda: 'ZZZ' }, null)).cuerpo.ok).toBe(false);
        expect((await enviar('empresa.crear', { ...argentina, tipoIdentificador: 'CPF' }, null)).cuerpo.ok).toBe(false);
        expect(createTenant).not.toHaveBeenCalled();
      });

      it('sin país sigue siendo Chile: el RUT se valida con módulo 11 y no pide moneda ni impuesto', async () => {
        findUnique.mockResolvedValue(null);
        auditoria.mockResolvedValue(null);
        createTenant.mockResolvedValue({ company: { id: 'cl', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
        expect((await enviar('empresa.crear', alta, null)).cuerpo.ok).toBe(true);
        expect((await enviar('empresa.crear', { ...alta, pais: 'CL', rut: '11.111.111-2' }, null)).cuerpo.ok).toBe(false);
      });
      it('una empresa de otro país puede nacer sin identificador tributario (rut null): no se inventa uno ni se consulta por RUT', async () => {
        findUnique.mockResolvedValue(null);
        auditoria.mockResolvedValue(null);
        createTenant.mockResolvedValue({ company: { id: 'sinrut', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
        const { rut: _sinRut, tipoIdentificador: _tipo, ...sinRut } = argentina;
        expect((await enviar('empresa.crear', sinRut, null)).cuerpo).toMatchObject({ ok: true, datos: { empresaId: 'sinrut' } });
        expect(createTenant.mock.calls[0][0]).toMatchObject({ countryCode: 'AR', baseCurrency: 'ARS', rut: undefined });
        expect(findUnique).not.toHaveBeenCalled();
      });

      it('en Chile el RUT puede faltar (vacío o ausente): la empresa nace con rut null; si viene uno inválido, se rechaza', async () => {
        findUnique.mockResolvedValue(null);
        auditoria.mockResolvedValue(null);
        createTenant.mockResolvedValue({ company: { id: 'clsinrut', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
        expect((await enviar('empresa.crear', { ...alta, rut: '' }, null)).cuerpo).toMatchObject({ ok: true, datos: { empresaId: 'clsinrut' } });
        expect(createTenant.mock.calls[0][0]).toMatchObject({ rut: undefined });
        expect(findUnique).not.toHaveBeenCalled();
        const { rut: _rut, ...sinCampo } = alta;
        expect((await enviar('empresa.crear', sinCampo, null)).cuerpo.ok).toBe(true);
        createTenant.mockClear();
        expect((await enviar('empresa.crear', { ...alta, rut: '11.111.111-2' }, null)).cuerpo.ok).toBe(false);
        expect(createTenant).not.toHaveBeenCalled();
      });
    });

    it('el tope de sitios web se puede fijar al crear la empresa; sin él rige el de fábrica', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      await enviar('empresa.crear', { ...alta, sitiosMax: 3 }, null);
      expect(createTenant.mock.calls[0][0].maxWebSites).toBe(3);
      createTenant.mockClear();
      await enviar('empresa.crear', alta, null);
      expect(createTenant.mock.calls[0][0].maxWebSites).toBeUndefined();
      createTenant.mockClear();
      expect((await enviar('empresa.crear', { ...alta, sitiosMax: 0 }, null)).cuerpo.ok).toBe(false);
      expect(createTenant).not.toHaveBeenCalled();
    });

    it('un dominio ya comprado se guarda normalizado como el predeterminado de la empresa y la respuesta dice qué DNS falta', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      const r = await enviar('empresa.crear', { ...alta, dominio: 'https://www.MiEmpresa.CL/' }, null);
      expect(createTenant.mock.calls[0][0].defaultDomain).toBe('miempresa.cl');
      expect(r.cuerpo).toMatchObject({ ok: true, datos: { empresaId: 'nueva', dominio: 'miempresa.cl' } });
      // Lo único que falta, fuera de Aether: el comodín en el DNS de la empresa.
      expect(r.cuerpo.mensaje).toContain('nacerán en miempresa.cl');
      expect(r.cuerpo.mensaje).toContain('CNAME «*» → cname.vercel-dns.com');
      expect((createAuditLog as jest.Mock).mock.calls[0][0].metadata).toMatchObject({ dominio: 'miempresa.cl' });
    });

    it('sin dominio la empresa nace como siempre: sus páginas usan la dirección de la plataforma', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      const r = await enviar('empresa.crear', alta, null);
      expect(createTenant.mock.calls[0][0].defaultDomain).toBeUndefined();
      expect(r.cuerpo.mensaje).toBe('Empresa Mi Empresa SpA creada');
      expect(r.cuerpo).not.toHaveProperty('datos.dominio');
      createTenant.mockClear();
      await enviar('empresa.crear', { ...alta, dominio: '   ' }, null);
      expect(createTenant.mock.calls[0][0].defaultDomain).toBeUndefined();
    });

    it('un dominio que no sirve (IP, localhost, el de la plataforma) rechaza el alta con el motivo, sin crear nada', async () => {
      findUnique.mockResolvedValue(null);
      expect((await enviar('empresa.crear', { ...alta, dominio: '203.0.113.5' }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('dirección IP') });
      expect((await enviar('empresa.crear', { ...alta, dominio: 'mi-sitio.vercel.app' }, null)).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.crear', { ...alta, dominio: 'localhost' }, null)).cuerpo.ok).toBe(false);
      expect(createTenant).not.toHaveBeenCalled();
    });

    it('un dominio que ya es de otra empresa falla el alta con ese mensaje', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockRejectedValue(new Error('Ese dominio ya lo usa otra empresa de la plataforma'));
      expect((await enviar('empresa.crear', { ...alta, dominio: 'miempresa.cl' }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('otra empresa') });
    });

    it('rechaza datos inválidos, planes o módulos inexistentes y estados que no sirven para un alta, sin crear nada', async () => {
      findUnique.mockResolvedValue(null);
      expect((await enviar('empresa.crear', { ...alta, rut: '11.111.111-2' }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('RUT') });
      expect((await enviar('empresa.crear', { ...alta, plan: 'Platino' }, null)).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.crear', { ...alta, modulos: ['teletransporte'] }, null)).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.crear', { ...alta, estado: 'SUSPENDED' }, null)).cuerpo.ok).toBe(false);
      expect(createTenant).not.toHaveBeenCalled();
    });

    it('la reentrega de una alta ya aplicada responde como aplicada; un RUT ajeno falla', async () => {
      findUnique.mockResolvedValue({ id: 'existente' });
      auditoria.mockResolvedValue({ id: 'a1' });
      expect((await enviar('empresa.crear', alta, null)).cuerpo).toMatchObject({ ok: true, datos: { empresaId: 'existente' } });
      expect(createTenant).not.toHaveBeenCalled();
      auditoria.mockResolvedValue(null);
      createTenant.mockRejectedValue(new Error('Ya existe una empresa registrada con ese RUT'));
      expect((await enviar('empresa.crear', alta, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('Ya existe') });
    });

    it('la referencia del lead que trajo a la empresa queda en la bitácora del alta (marketing propio, ADR 0015)', async () => {
      findUnique.mockResolvedValue(null);
      auditoria.mockResolvedValue(null);
      createTenant.mockResolvedValue({ company: { id: 'nueva', businessName: 'Mi Empresa SpA' }, linkedExistingUser: false });
      const r = await enviar('empresa.crear', { ...alta, leadRef: 'l-abcd2345' }, null);
      expect(r.cuerpo).toMatchObject({ ok: true, datos: { empresaId: 'nueva', leadRef: 'L-ABCD2345' } });
      expect((createAuditLog as jest.Mock).mock.calls[0][0].metadata).toMatchObject({ leadRef: 'L-ABCD2345' });
      createTenant.mockClear();
      // Una referencia mal copiada se informa antes de crear nada.
      expect((await enviar('empresa.crear', { ...alta, leadRef: 'L-0000' }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('L-ABCD2345') });
      expect(createTenant).not.toHaveBeenCalled();
    });

    it('libera la lista de IPs de una empresa bloqueada y lo deja en su bitácora', async () => {
      expect((await enviar('seguridad.ip.liberar')).cuerpo.ok).toBe(true);
      expect(platform.disableTenantIpAllowlist).toHaveBeenCalledWith('c1');
      expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', entity: 'CompanySettings', userEmail: 'supersuite' }));
    });

    it('otorga y revoca acceso multiempresa; solo con roles que existen', async () => {
      (platform.grantCompanyMembership as jest.Mock).mockResolvedValue({ id: 'm1', userEmail: 'ana@mi.cl' });
      expect((await enviar('acceso.otorgar', { correo: 'ana@mi.cl', rol: 'SUPERUSUARIO' })).cuerpo.ok).toBe(false);
      expect((await enviar('acceso.otorgar', { correo: 'ana@mi.cl', rol: 'ADMIN' })).cuerpo.ok).toBe(true);
      expect(platform.grantCompanyMembership).toHaveBeenCalledTimes(1);
      expect(platform.grantCompanyMembership).toHaveBeenCalledWith('c1', 'ana@mi.cl', 'ADMIN');

      membresia.mockResolvedValue({ id: 'm1' });
      expect((await enviar('acceso.revocar', { correo: 'ana@mi.cl' })).cuerpo).toEqual({ ok: true, mensaje: 'Acceso revocado' });
      expect(platform.revokeCompanyMembership).toHaveBeenCalledWith('c1', 'm1');
      membresia.mockResolvedValue(null);
      expect((await enviar('acceso.revocar', { correo: 'ana@mi.cl' })).cuerpo.ok).toBe(true);
      expect(platform.revokeCompanyMembership).toHaveBeenCalledTimes(1);
    });

    it('eliminar o reiniciar «a secas» no existe: siempre va en dos pasos (solicitar y confirmar)', async () => {
      expect((await enviar('empresa.eliminar')).cuerpo.ok).toBe(false);
      expect((await enviar('empresa.reiniciar')).cuerpo.ok).toBe(false);
      expect(erasure.requestErasure).not.toHaveBeenCalled();
      expect(erasure.confirmErasure).not.toHaveBeenCalled();
    });
  });

  describe('reiniciar y eliminar una empresa (dos pasos)', () => {
    const solicitar = erasure.requestErasure as jest.Mock;
    const confirmar = erasure.confirmErasure as jest.Mock;
    const cancelar = erasure.cancelErasure as jest.Mock;
    const pedida = (extra: Record<string, unknown> = {}) => ({
      requestId: 'sol1',
      code: 'ABCDE-FGHJK',
      notBefore: new Date('2026-11-02T15:00:00Z'),
      expiresAt: new Date('2026-11-09T15:00:00Z'),
      preview: { rows: 321, tables: { Product: 12, SalesDocument: 40 }, signals: [] },
      ...extra,
    });

    beforeEach(() => {
      findUnique.mockResolvedValue(empresa({ businessName: 'Chakra SpA' }));
    });

    it('solicitar reiniciar entrega el código y lo que se borraría, y no borra nada', async () => {
      solicitar.mockResolvedValue(pedida());
      const r = await enviar('empresa.reiniciar.solicitar');
      expect(solicitar).toHaveBeenCalledWith({ companyId: 'c1', kind: 'RESET', orderId: expect.any(Number) });
      expect(confirmar).not.toHaveBeenCalled();
      expect(r.cuerpo).toMatchObject({ ok: true });
      const cuerpo = r.cuerpo as unknown as { mensaje: string; datos: Record<string, unknown> };
      expect(cuerpo.mensaje).toContain('ABCDE-FGHJK');
      expect(cuerpo.mensaje).toContain('321 filas');
      expect(cuerpo.mensaje).toContain('se conservan sus usuarios, módulos y configuración');
      expect(cuerpo.datos).toMatchObject({ solicitudId: 'sol1', codigo: 'ABCDE-FGHJK', filas: 321, tablas: { Product: 12, SalesDocument: 40 }, advertencias: [] });
      expect(cuerpo.datos.vence).toBe('2026-11-09T15:00:00.000Z');
    });

    it('solicitar eliminar dice que se borra TODO, desde cuándo se puede confirmar y avisa de lo que no parece de prueba', async () => {
      solicitar.mockResolvedValue(pedida({ preview: { rows: 500, tables: { User: 3 }, signals: [{ label: 'CAF cargados (folios autorizados por el SII)', count: 2 }] } }));
      const r = await enviar('empresa.eliminar.solicitar');
      expect(solicitar).toHaveBeenCalledWith({ companyId: 'c1', kind: 'DELETE', orderId: expect.any(Number) });
      const cuerpo = r.cuerpo as unknown as { mensaje: string; datos: { advertencias: string[] } };
      expect(cuerpo.mensaje).toContain('TODO de Chakra SpA');
      expect(cuerpo.mensaje).toContain('dejaría de existir');
      expect(cuerpo.mensaje).toContain('Se puede confirmar desde el');
      expect(cuerpo.mensaje).toContain('aceptoDatosReales');
      expect(cuerpo.datos.advertencias).toEqual(['2 CAF cargados (folios autorizados por el SII)']);
    });

    it('si la empresa no se puede borrar (opera, o tiene gente con acceso a otras empresas) la orden falla con el motivo', async () => {
      solicitar.mockRejectedValue(new Error('Para eliminar una empresa primero hay que suspenderla (orden cuenta.suspender): mientras opera no se puede borrar.'));
      const r = await enviar('empresa.eliminar.solicitar');
      expect(r.cuerpo.ok).toBe(false);
      expect(r.cuerpo.mensaje).toContain('suspenderla');
    });

    it('confirmar manda el código, la razón social escrita y la aceptación; no busca la empresa (tras eliminarla ya no existe)', async () => {
      confirmar.mockResolvedValue({ kind: 'RESET', alreadyDone: false, rows: 321, tables: 30, backup: { ref: 'r2private:///x', bytes: 4096, sha256: 'h' }, chartOfAccounts: true });
      findUnique.mockClear();
      const r = await enviar('empresa.reiniciar.confirmar', { codigo: 'abcde fghjk', razonSocial: 'Chakra SpA', aceptoDatosReales: true });
      expect(confirmar).toHaveBeenCalledWith({ companyId: 'c1', kind: 'RESET', code: 'abcde fghjk', businessName: 'Chakra SpA', acceptRealData: true });
      expect(findUnique).not.toHaveBeenCalled();
      expect(r.cuerpo.mensaje).toContain('Empresa reiniciada: 321 filas en 30 tablas');
      expect(r.cuerpo.mensaje).toContain('plan de cuentas');
      expect(r.cuerpo.mensaje).toContain('Respaldo guardado');
    });

    it('«aceptoDatosReales» solo vale si viene exactamente en true', async () => {
      confirmar.mockResolvedValue({ kind: 'RESET', alreadyDone: false, rows: 1, tables: 1 });
      await enviar('empresa.reiniciar.confirmar', { codigo: 'X', razonSocial: 'Y', aceptoDatosReales: 'si' });
      expect(confirmar).toHaveBeenLastCalledWith(expect.objectContaining({ acceptRealData: false }));
    });

    it('confirmar eliminar informa filas, respaldo y archivos; reentregada responde que ya estaba eliminada', async () => {
      confirmar.mockResolvedValueOnce({ kind: 'DELETE', alreadyDone: false, rows: 900, tables: 55, backup: { ref: 'r2private:///x', bytes: 2048, sha256: 'h' }, files: { found: 8, deleted: 7, failed: 1, notAttributed: 0 } });
      const first = await enviar('empresa.eliminar.confirmar', { codigo: 'ABCDE-FGHJK', razonSocial: 'Chakra SpA' });
      expect(first.cuerpo.mensaje).toContain('Empresa eliminada: 900 filas en 55 tablas');
      expect(first.cuerpo.mensaje).toContain('Archivos borrados: 7 (1 no se pudieron borrar)');

      confirmar.mockResolvedValueOnce({ kind: 'DELETE', alreadyDone: true, rows: 900, tables: 55 });
      const again = await enviar('empresa.eliminar.confirmar', { codigo: 'ABCDE-FGHJK', razonSocial: 'Chakra SpA' });
      expect(again.cuerpo).toMatchObject({ ok: true, mensaje: 'Ya estaba eliminada.' });
    });

    it('una confirmación que el servicio rechaza (código, razón social, espera) vuelve como fallo con su mensaje', async () => {
      confirmar.mockRejectedValue(new Error('Todavía no se puede confirmar: la espera termina el lunes, 9 de noviembre de 2026, 12:00.'));
      const r = await enviar('empresa.eliminar.confirmar', { codigo: 'ABCDE-FGHJK', razonSocial: 'Chakra SpA' });
      expect(r.cuerpo.ok).toBe(false);
      expect(r.cuerpo.mensaje).toContain('Todavía no se puede confirmar');
    });

    it('sin empresa en la orden no se hace nada', async () => {
      for (const tipo of ['empresa.reiniciar.confirmar', 'empresa.eliminar.confirmar', 'empresa.reiniciar.cancelar', 'empresa.eliminar.cancelar']) {
        expect((await enviar(tipo, { codigo: 'X', razonSocial: 'Y' }, null)).cuerpo.ok).toBe(false);
      }
      expect(confirmar).not.toHaveBeenCalled();
      expect(cancelar).not.toHaveBeenCalled();
    });

    it('cancelar descarta las solicitudes pendientes del tipo pedido', async () => {
      cancelar.mockResolvedValueOnce(2).mockResolvedValueOnce(0);
      expect((await enviar('empresa.eliminar.cancelar')).cuerpo).toMatchObject({ ok: true, mensaje: '2 solicitudes canceladas' });
      expect(cancelar).toHaveBeenLastCalledWith({ companyId: 'c1', kind: 'DELETE' });
      expect((await enviar('empresa.reiniciar.cancelar')).cuerpo.mensaje).toBe('No había solicitudes de reiniciar pendientes');
      expect(cancelar).toHaveBeenLastCalledWith({ companyId: 'c1', kind: 'RESET' });
    });

    it('reactivar una cuenta suspendida cancela sus eliminaciones pendientes', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'SUSPENDED' }));
      cancelar.mockResolvedValue(1);
      const r = await enviar('cuenta.reactivar');
      expect(cancelar).toHaveBeenCalledWith({ companyId: 'c1', kind: 'DELETE', reason: 'la empresa volvió a operar' });
      expect(r.cuerpo.mensaje).toContain('Se canceló su solicitud de eliminación pendiente');
    });

    it('suspender no cancela nada', async () => {
      findUnique.mockResolvedValue(empresa({ status: 'ACTIVE' }));
      await enviar('cuenta.suspender');
      expect(cancelar).not.toHaveBeenCalled();
    });
  });

  describe('borrar datos por categorías (ADR 0019)', () => {
    const revisar = dataErasure.reviewDataErasureRequest as jest.Mock;
    const aprobar = dataErasure.approveDataErasureRequest as jest.Mock;
    const rechazar = dataErasure.rejectDataErasureRequest as jest.Mock;

    beforeEach(() => {
      findUnique.mockResolvedValue(empresa({ businessName: 'Chakra SpA' }));
    });

    it('revisar entrega quién la pidió, el motivo y las filas de hoy por categoría, y no escribe nada', async () => {
      revisar.mockResolvedValue({
        solicitudId: 'sol1', estado: 'REQUESTED', solicitante: { nombre: 'Ana', correo: 'ana@x.cl' }, motivo: 'Datos de prueba', pedidaEn: '2026-12-03T10:00:00.000Z',
        categorias: [{ id: 'mensajes', etiqueta: 'Mensajería interna', alcance: 'pedida', filas: 12, consecuencia: 'x' }, { id: 'pos', etiqueta: 'Cajas', alcance: 'dependencia', filas: 0, consecuencia: 'y' }],
        filas: 12, advertencias: ['2 documentos ya enviados al SII'], alcanceCambio: false, nota: null,
      });
      const r = await enviar('datos.borrar.revisar', { solicitudId: 'sol1' });
      expect(revisar).toHaveBeenCalledWith({ companyId: 'c1', requestId: 'sol1' });
      expect(aprobar).not.toHaveBeenCalled();
      const cuerpo = r.cuerpo as unknown as { ok: boolean; mensaje: string; datos: Record<string, unknown> };
      expect(cuerpo.ok).toBe(true);
      expect(cuerpo.mensaje).toContain('12 filas');
      expect(cuerpo.mensaje).toContain('Mensajería interna (12)');
      expect(cuerpo.mensaje).not.toContain('Cajas');
      expect(cuerpo.datos).toMatchObject({ solicitudId: 'sol1', solicitante: { nombre: 'Ana', correo: 'ana@x.cl' }, motivo: 'Datos de prueba', advertencias: ['2 documentos ya enviados al SII'] });
    });

    it('revisar sin id usa la solicitud abierta de la empresa', async () => {
      revisar.mockResolvedValue({ solicitudId: 's', estado: 'REQUESTED', solicitante: { nombre: 'A', correo: 'a@x.cl' }, motivo: null, pedidaEn: '2026-12-03T10:00:00.000Z', categorias: [], filas: 0, advertencias: [], alcanceCambio: false, nota: null });
      await enviar('datos.borrar.revisar');
      expect(revisar).toHaveBeenLastCalledWith({ companyId: 'c1', requestId: null });
    });

    it('aprobar manda la solicitud, la razón social escrita y las categorías que vio quien aprobó; no busca la empresa', async () => {
      aprobar.mockResolvedValue({ alreadyDone: false, rows: 321, tables: 4, categories: ['mensajes'], backup: { ref: 'r2private:///x', bytes: 4096, sha256: 'h' }, files: { found: 3, deleted: 2, failed: 1, inUse: 0 } });
      findUnique.mockClear();
      const r = await enviar('datos.borrar.aprobar', { solicitudId: 'sol1', razonSocial: 'Chakra SpA', categorias: ['mensajes'], aceptoDatosReales: true });
      expect(aprobar).toHaveBeenCalledWith({ companyId: 'c1', requestId: 'sol1', businessName: 'Chakra SpA', approvedCategories: ['mensajes'], acceptRealData: true, orderId: expect.any(Number) });
      expect(findUnique).not.toHaveBeenCalled();
      expect(r.cuerpo.mensaje).toContain('Datos borrados: 321 filas en 4 tablas');
      expect(r.cuerpo.mensaje).toContain('La empresa, sus usuarios, módulos y configuración siguen igual');
      expect(r.cuerpo.mensaje).toContain('Respaldo guardado');
      expect(r.cuerpo.mensaje).toContain('Archivos borrados: 2 (1 no se pudieron borrar)');
    });

    it('«aceptoDatosReales» solo vale si viene exactamente en true, y sin categorías no se exige que coincidan', async () => {
      aprobar.mockResolvedValue({ alreadyDone: false, rows: 1, tables: 1, categories: ['mensajes'] });
      await enviar('datos.borrar.aprobar', { solicitudId: 's', razonSocial: 'Y', aceptoDatosReales: 'si' });
      expect(aprobar).toHaveBeenLastCalledWith(expect.objectContaining({ acceptRealData: false, approvedCategories: null }));
    });

    it('reentregada después de hecha responde que ya estaba aplicada', async () => {
      aprobar.mockResolvedValue({ alreadyDone: true, rows: 321, tables: 4, categories: ['mensajes'] });
      expect((await enviar('datos.borrar.aprobar', { solicitudId: 's', razonSocial: 'Chakra SpA' })).cuerpo).toMatchObject({ ok: true, mensaje: 'Ya estaba aplicada.' });
    });

    it('una aprobación que el servicio rechaza (razón social, alcance, datos reales) vuelve como fallo con su mensaje', async () => {
      aprobar.mockRejectedValue(new Error('La razón social escrita no coincide con la de la empresa («Chakra SpA»).'));
      const r = await enviar('datos.borrar.aprobar', { solicitudId: 's', razonSocial: 'Otra' });
      expect(r.cuerpo.ok).toBe(false);
      expect(r.cuerpo.mensaje).toContain('no coincide');
    });

    it('rechazar manda el motivo; reentregada responde que ya estaba rechazada', async () => {
      rechazar.mockResolvedValueOnce({ alreadyRejected: false }).mockResolvedValueOnce({ alreadyRejected: true });
      const first = await enviar('datos.borrar.rechazar', { solicitudId: 'sol1', motivo: 'Primero exporta tus datos' });
      expect(rechazar).toHaveBeenCalledWith({ companyId: 'c1', requestId: 'sol1', note: 'Primero exporta tus datos', orderId: expect.any(Number) });
      expect(first.cuerpo.mensaje).toContain('Solicitud rechazada');
      expect((await enviar('datos.borrar.rechazar', { solicitudId: 'sol1', motivo: 'otra vez' })).cuerpo.mensaje).toBe('Ya estaba rechazada.');
    });

    it('sin empresa en la orden no se hace nada', async () => {
      for (const tipo of ['datos.borrar.revisar', 'datos.borrar.aprobar', 'datos.borrar.rechazar']) {
        expect((await enviar(tipo, { solicitudId: 's', razonSocial: 'Y', motivo: 'm' }, null)).cuerpo.ok).toBe(false);
      }
      expect(revisar).not.toHaveBeenCalled();
      expect(aprobar).not.toHaveBeenCalled();
      expect(rechazar).not.toHaveBeenCalled();
    });

    it('una orden sin firma válida no borra nada', async () => {
      const r = await enviar('datos.borrar.aprobar', { solicitudId: 's', razonSocial: 'Chakra SpA' }, 'c1', 't=1,v1=falsa');
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(aprobar).not.toHaveBeenCalled();
    });
  });

  describe('marketing propio de Aether (ADR 0015)', () => {
    type Revision = { id: string; aprobado: boolean; hallazgos: { regla: string }[] };

    it('entrega el contexto del agente sin tocar ninguna empresa', async () => {
      const r = await enviar('marketing.contexto', {}, null);
      const datos = (r.cuerpo as unknown as { datos: { version: string; oferta: { modulos: unknown[] }; guia: unknown; afirmaciones: unknown[] } }).datos;
      expect(r.cuerpo.ok).toBe(true);
      expect(datos.version).toMatch(/^[0-9a-f]{16}$/);
      expect(datos.oferta.modulos.length).toBeGreaterThan(10);
      expect(datos.afirmaciones.length).toBeGreaterThan(5);
      expect(findUnique).not.toHaveBeenCalled();
      expect(createAuditLog).not.toHaveBeenCalled();
    });

    it('revisa un calendario completo y dice qué piezas pasan y por qué no las otras', async () => {
      const r = await enviar('marketing.revisar', {
        piezas: [
          { id: 'p1', canal: 'linkedin', texto: 'Cerrar la caja no debería tomar media hora. Cada cajero ve la diferencia contra lo esperado al cerrar su turno.' },
          { id: 'p2', canal: 'instagram', texto: 'Aether envía tus facturas al SII. ¡El mejor ERP de Chile!' },
        ],
      }, null);
      const datos = (r.cuerpo as unknown as { datos: { aprobadas: number; total: number; revisiones: Revision[] } }).datos;
      expect(r.cuerpo).toMatchObject({ ok: true, mensaje: '1 de 2 piezas aprobadas por la revisión automática' });
      expect(datos.revisiones.map((x) => [x.id, x.aprobado])).toEqual([['p1', true], ['p2', false]]);
      expect(datos.revisiones[1].hallazgos.map((h) => h.regla)).toEqual(expect.arrayContaining(['afirmacion:sii-envio', 'afirmacion:superlativos']));
    });

    it('una sola pieza también se revisa; canal inexistente, sin texto o demasiadas piezas fallan con un mensaje claro', async () => {
      expect((await enviar('marketing.revisar', { canal: 'facebook', texto: 'Ordena tu bodega.' }, null)).cuerpo).toMatchObject({ ok: true, mensaje: '1 de 1 pieza aprobada por la revisión automática' });
      expect((await enviar('marketing.revisar', { canal: 'myspace', texto: 'Hola' }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('canal "myspace" no existe') });
      expect((await enviar('marketing.revisar', { canal: 'facebook' }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('falta el texto') });
      const muchas = Array.from({ length: 51 }, (_, i) => ({ id: String(i), canal: 'facebook', texto: 'x' }));
      expect((await enviar('marketing.revisar', { piezas: muchas }, null)).cuerpo).toMatchObject({ ok: false, mensaje: expect.stringContaining('hasta 50') });
    });
  });

  it('el ping se responde solo y un tipo desconocido se informa como fallo', async () => {
    expect((await enviar('ping', {}, null)).cuerpo).toMatchObject({ ok: true, mensaje: 'pong' });
    expect((await enviar('borrar.todo')).cuerpo.ok).toBe(false);
  });
});
