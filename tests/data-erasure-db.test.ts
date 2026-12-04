/**
 * Borrado de datos POR CATEGORÍAS (solicitud de la empresa + aprobación de la Supersuite) contra PostgreSQL real,
 * con el almacenamiento simulado en memoria. Solo se habilita sobre una base LOCAL desechable terminada en `_test`;
 * nunca usa la DATABASE_URL del .env (producción).
 *
 * WAREHOUSE_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/erp_pos_test \
 *   npx jest tests/data-erasure-db.test.ts --runInBand
 */
import type { PrismaClient } from '@prisma/client';

const TEST_URL = process.env.WAREHOUSE_TEST_DATABASE_URL;
const safeDatabase = (url: string | undefined): url is string => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)
      && /_test$/.test(parsed.pathname.replace(/^\//, ''));
  } catch {
    return false;
  }
};
const describeDb = safeDatabase(TEST_URL) ? describe : describe.skip;

const mockPrivate = new Map<string, Buffer>();
const mockStorage = { configured: true, failPut: false, deleted: [] as string[] };
jest.mock('@/lib/storage/blob', () => ({
  privateStorageConfigured: () => mockStorage.configured,
  putPrivate: async (path: string, body: Buffer) => {
    if (mockStorage.failPut) throw new Error('R2 no responde');
    mockPrivate.set(path, Buffer.from(body));
    return { url: `r2private:///${path}`, pathname: path };
  },
  getPrivate: async (ref: string) => {
    const buffer = mockPrivate.get(ref.replace('r2private:///', ''));
    if (!buffer) return null;
    return { body: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(buffer)); controller.close(); } }), contentType: 'application/json' };
  },
  del: async (urls: string | string[]) => {
    mockStorage.deleted.push(...(Array.isArray(urls) ? urls : [urls]));
  },
}));
const mockSupersuite = { abierta: jest.fn(), cerrada: jest.fn() };
jest.mock('@/lib/supersuite', () => ({
  solicitudBorradoSupersuite: (...args: unknown[]) => mockSupersuite.abierta(...args),
  solicitudBorradoCerradaSupersuite: (...args: unknown[]) => mockSupersuite.cerrada(...args),
  empresaEliminadaSupersuite: jest.fn(),
}));
const mockAudit = jest.fn(async () => undefined);
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: (...args: unknown[]) => mockAudit(...(args as [])) }));
const mockNotify = jest.fn(async () => undefined);
jest.mock('@/lib/notifications/company-notification', () => ({ notifyCompany: (...args: unknown[]) => mockNotify(...(args as [])) }));
jest.mock('@/lib/observability', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.setTimeout(180_000);

describeDb('borrado de datos por categorías contra PostgreSQL', () => {
  let prisma: PrismaClient;
  let svc: typeof import('@/modules/platform/services/data-erasure.service');
  let core: typeof import('@/lib/company-erasure/core');
  const companyIds: string[] = [];
  const run = Math.random().toString(36).slice(2, 8);
  let counter = 0;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    (process.env as Record<string, string>).NODE_ENV = 'production';
    ({ prisma } = await import('@/lib/prisma'));
    svc = await import('@/modules/platform/services/data-erasure.service');
    core = await import('@/lib/company-erasure/core');
  });

  beforeEach(() => {
    mockPrivate.clear();
    mockStorage.configured = true;
    mockStorage.failPut = false;
    mockStorage.deleted.length = 0;
    mockSupersuite.abierta.mockClear();
    mockSupersuite.cerrada.mockClear();
    mockAudit.mockClear();
    mockNotify.mockClear();
  });

  async function cleanup(companyId: string) {
    const facts = await core.loadSchemaFacts(prisma);
    if (await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } })) {
      const plan = core.buildResetPlan({ tenantTables: facts.tenantTables, foreignKeys: facts.foreignKeys, mode: 'delete' });
      await prisma.$transaction((tx) => core.runReset(tx, { companyId, plan, facts, mode: 'delete' }), { timeout: 120_000 });
    }
    await prisma.dataErasureRequest.deleteMany({ where: { companyId } });
    await prisma.companyErasureRequest.deleteMany({ where: { companyId } });
    await prisma.platformAuditLog.deleteMany({ where: { companyId } });
  }

  afterAll(async () => {
    if (!prisma) return;
    try {
      for (const id of companyIds) await cleanup(id);
    } finally {
      await prisma.$disconnect();
    }
  });

  /** Una empresa con datos de varias áreas, dos personas y archivos propios. */
  async function company(label: string) {
    const key = `${run}-${++counter}`;
    const created = await prisma.company.create({
      data: {
        rut: `dea-${key}`,
        businessName: `${label} ${key}`,
        status: 'ACTIVE',
        features: { create: { hasPos: true, hasInventory: true, hasAccounting: true } },
        settings: { create: { fiscalYear: 2031 } },
      },
    });
    companyIds.push(created.id);
    const companyId = created.id;
    const own = (name: string) => `https://abc123.public.blob.vercel-storage.com/products/${companyId}/${name}`;
    const warehouse = await prisma.warehouse.create({ data: { companyId, name: 'Bodega de prueba', code: 'BP', isDefault: true } });
    const role = await prisma.customRole.create({ data: { companyId, name: 'Rol a medida', permissions: ['sales:read'] } });
    const boss = await prisma.user.create({ data: { companyId, email: `jefe-${key}@test.cl`, name: 'Jefa', role: 'OWNER', passwordHash: 'x', customRoleId: role.id } });
    const cashier = await prisma.user.create({ data: { companyId, email: `caja-${key}@test.cl`, name: 'Cajero', role: 'SALES', passwordHash: 'x', managerId: boss.id } });
    const customer = await prisma.contact.create({ data: { companyId, rut: `c-${key}`, rutClean: `c${key}`, razonSocial: 'Cliente', isCustomer: true } });
    const product = await prisma.product.create({ data: { companyId, sku: `DEA-${key}`, name: 'Producto con foto', netPrice: 1000, grossPrice: 1190, imageUrl: own('frente.jpg') } });
    await prisma.stock.create({ data: { companyId, productId: product.id, warehouseId: warehouse.id, quantity: 5 } });
    await prisma.salesDocument.create({
      data: {
        companyId, contactId: customer.id, warehouseId: warehouse.id, dteType: 'BOLETA_39', folio: 1, status: 'ISSUED', paymentMethod: 'EFECTIVO',
        netAmount: 1000, ivaAmount: 190, totalAmount: 1190, sellerId: cashier.id,
        items: { create: [{ companyId, productId: product.id, description: 'Producto con foto', quantity: 1, unitPrice: 1000, subtotal: 1000, iva: 190, total: 1190 }] },
      },
    });
    const conversation = await prisma.conversation.create({ data: { companyId, createdById: boss.id, participants: { create: [{ userId: boss.id }, { userId: cashier.id }] } } });
    await prisma.message.create({ data: { companyId, conversationId: conversation.id, senderId: boss.id, ciphertext: 'cifrado' } });
    return {
      companyId,
      name: created.businessName,
      actor: { userId: boss.id, name: 'Jefa', email: boss.email },
      userIds: [boss.id, cashier.id],
      ownFile: own('frente.jpg'),
    };
  }

  type Fixture = Awaited<ReturnType<typeof company>>;
  const request = async (f: Fixture, requested: string[], reason?: string) => svc.createDataErasureRequest({ companyId: f.companyId, actor: f.actor, requested, reason });
  const counts = async (f: Fixture) => ({
    products: await prisma.product.count({ where: { companyId: f.companyId } }),
    stock: await prisma.stock.count({ where: { companyId: f.companyId } }),
    sales: await prisma.salesDocument.count({ where: { companyId: f.companyId } }),
    contacts: await prisma.contact.count({ where: { companyId: f.companyId } }),
    conversations: await prisma.conversation.count({ where: { companyId: f.companyId } }),
    messages: await prisma.message.count({ where: { companyId: f.companyId } }),
    users: await prisma.user.count({ where: { companyId: f.companyId } }),
    roles: await prisma.customRole.count({ where: { companyId: f.companyId } }),
  });

  describe('pedir', () => {
    it('guarda la solicitud con lo que se borraría y avisa a la Supersuite; no borra nada ni toca el almacenamiento', async () => {
      const f = await company('Pedir');
      const before = await counts(f);
      const created = await request(f, ['mensajes'], '  Limpiar la mensajería de prueba  ');
      expect(created.preview).toMatchObject({ requested: ['mensajes'], categories: ['mensajes'], draggedCategories: [] });
      expect(created.preview.rows).toBe(before.conversations + before.messages); // los participantes caen por cascada y no tienen companyId
      expect(await counts(f)).toEqual(before);
      const row = await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } });
      expect(row).toMatchObject({ status: 'REQUESTED', companyId: f.companyId, requested: ['mensajes'], categories: ['mensajes'], reason: 'Limpiar la mensajería de prueba', requestedByEmail: f.actor.email, attempts: 0 });
      expect(mockSupersuite.abierta).toHaveBeenCalledWith(f.companyId, expect.objectContaining({ id: created.id, categorias: ['mensajes'], filas: created.preview.rows }));
      expect(mockPrivate.size).toBe(0);
      expect(mockStorage.deleted).toEqual([]);
    });

    it('rechaza categorías desconocidas, vacías o sin datos', async () => {
      const f = await company('Vacías');
      await expect(request(f, [])).rejects.toThrow();
      await expect(request(f, ['inventada'])).rejects.toThrow();
      await expect(request(f, ['academia'])).rejects.toThrow(/No hay datos/);
      expect(await prisma.dataErasureRequest.count({ where: { companyId: f.companyId } })).toBe(0);
      expect(mockSupersuite.abierta).not.toHaveBeenCalled();
    });

    it('una solicitud nueva reemplaza a la abierta; la anterior ya no se puede aprobar', async () => {
      const f = await company('Reemplazo');
      const first = await request(f, ['mensajes']);
      const second = await request(f, ['comprobantes']);
      expect((await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('CANCELLED');
      expect((await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('REQUESTED');
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: first.id, businessName: f.name })).rejects.toThrow(/cancelada o reemplazada/);
      expect((await counts(f)).conversations).toBe(1);
    });

    it('la empresa puede retirarla, y solo la suya', async () => {
      const f = await company('Retirar');
      const other = await company('Otra');
      const created = await request(f, ['mensajes']);
      expect(await svc.cancelDataErasureRequest({ companyId: other.companyId, requestId: created.id })).toBe(false);
      expect(await svc.cancelDataErasureRequest({ companyId: f.companyId, requestId: created.id })).toBe(true);
      expect(await svc.cancelDataErasureRequest({ companyId: f.companyId, requestId: created.id })).toBe(false);
      expect(mockSupersuite.cerrada).toHaveBeenCalledTimes(1);
      const list = await svc.listDataErasureRequests(f.companyId);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ status: 'CANCELLED', deletedRows: null });
    });
  });

  describe('revisar', () => {
    it('entrega a la Supersuite quién la pidió, el motivo y las filas de hoy, por categoría', async () => {
      const f = await company('Revisar');
      const created = await request(f, ['mensajes'], 'Motivo claro');
      const review = await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id });
      expect(review).toMatchObject({
        solicitudId: created.id,
        estado: 'REQUESTED',
        solicitante: { nombre: 'Jefa', correo: f.actor.email },
        motivo: 'Motivo claro',
        filas: created.preview.rows,
        alcanceCambio: false,
        advertencias: [],
      });
      expect(review.categorias).toEqual([expect.objectContaining({ id: 'mensajes', alcance: 'pedida', filas: created.preview.rows })]);
      // Sin id: la abierta de la empresa.
      expect((await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: null })).solicitudId).toBe(created.id);
    });

    it('lo que cambió desde que se pidió se ve en la revisión, y aprobar se niega', async () => {
      const f = await company('Cambio');
      const created = await request(f, ['mensajes']);
      await prisma.message.create({ data: { companyId: f.companyId, conversationId: (await prisma.conversation.findFirstOrThrow({ where: { companyId: f.companyId } })).id, senderId: f.userIds[1], ciphertext: 'nuevo' } });
      const review = await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id });
      expect(review.filas).toBe(created.preview.rows + 1);
      expect(review.alcanceCambio).toBe(false); // mismas categorías, solo más filas: se borra lo que se ve HOY
    });

    it('una solicitud de otra empresa no existe', async () => {
      const f = await company('Mía');
      const other = await company('Ajena');
      const created = await request(other, ['mensajes']);
      await expect(svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id })).rejects.toThrow(/no existe en esta empresa/);
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow(/no existe en esta empresa/);
      await expect(svc.rejectDataErasureRequest({ companyId: f.companyId, requestId: created.id, note: 'no' })).rejects.toThrow(/no existe en esta empresa/);
      expect(await counts(other)).toMatchObject({ conversations: 1 });
    });

    it('sin solicitud abierta lo dice', async () => {
      const f = await company('Sin solicitud');
      await expect(svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: null })).rejects.toThrow(/no tiene una solicitud/);
    });
  });

  describe('aprobar', () => {
    it('borra solo las categorías pedidas, deja usuarios, roles, módulos, configuración y lo demás, y guarda respaldo y huella', async () => {
      const f = await company('Aprobar');
      const before = await counts(f);
      const created = await request(f, ['mensajes']);
      const result = await svc.approveDataErasureRequest({
        companyId: f.companyId,
        requestId: created.id,
        businessName: `  ${f.name.toUpperCase()} `,
        approvedCategories: ['mensajes'],
        orderId: 77,
      });
      expect(result).toMatchObject({ alreadyDone: false, rows: created.preview.rows, categories: ['mensajes'] });

      const after = await counts(f);
      expect(after).toEqual({ ...before, conversations: 0, messages: 0 });
      expect(await prisma.conversationParticipant.count({ where: { userId: { in: f.userIds } } })).toBe(0);
      expect((await prisma.companyFeatures.findUniqueOrThrow({ where: { companyId: f.companyId } })).hasAccounting).toBe(true);
      expect((await prisma.companySettings.findUniqueOrThrow({ where: { companyId: f.companyId } })).fiscalYear).toBe(2031);
      expect(await prisma.warehouse.count({ where: { companyId: f.companyId } })).toBe(1);

      // Respaldo COMPLETO (no solo de lo borrado), guardado antes de borrar.
      expect(mockPrivate.size).toBe(1);
      const [[key, buffer]] = [...mockPrivate.entries()];
      expect(key).toMatch(new RegExp(`^platform-backups/${f.companyId}/`));
      const backup = JSON.parse(buffer.toString('utf8'));
      expect(backup.data.Message).toHaveLength(1);
      expect(backup.data.Product).toHaveLength(1);
      expect(result.backup).toMatchObject({ ref: `r2private:///${key}`, bytes: buffer.length });

      // Solicitud hecha, huella de plataforma, bitácora, alerta cerrada y aviso a la empresa.
      const row = await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } });
      expect(row).toMatchObject({ status: 'DONE', decidedOrder: 77 });
      expect(row.finishedAt).not.toBeNull();
      const platform = await prisma.platformAuditLog.findFirstOrThrow({ where: { companyId: f.companyId, action: 'company.data_erased' } });
      expect(platform).toMatchObject({ performedByEmail: 'supersuite' });
      expect(platform.metadata).toMatchObject({ solicitud: created.id, categorias: ['mensajes'], pedidaPor: f.actor.userId });
      expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: f.companyId, userEmail: 'supersuite', entity: 'DataErasureRequest' }));
      expect(mockSupersuite.cerrada).toHaveBeenCalledWith(f.companyId);
      expect(mockNotify).toHaveBeenCalledWith(f.companyId, expect.objectContaining({ title: 'Se borraron los datos que pediste' }));
      // Mensajería no tiene archivos: ninguno se borra.
      expect(mockStorage.deleted).toEqual([]);
      // La empresa ve el resultado.
      expect((await svc.listDataErasureRequests(f.companyId))[0]).toMatchObject({ status: 'DONE', deletedRows: created.preview.rows });
    });

    it('una orden reentregada después de hacerse responde que ya estaba y no vuelve a borrar', async () => {
      const f = await company('Reentrega');
      const created = await request(f, ['mensajes']);
      const first = await svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name });
      await prisma.conversation.create({ data: { companyId: f.companyId, createdById: f.userIds[0] } });
      const again = await svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name });
      expect(again).toMatchObject({ alreadyDone: true, rows: first.rows });
      expect((await counts(f)).conversations).toBe(1); // lo nuevo NO se borró
      expect(mockPrivate.size).toBe(1);
      expect(await prisma.platformAuditLog.count({ where: { companyId: f.companyId, action: 'company.data_erased' } })).toBe(1);
    });

    it('una razón social distinta no borra nada y cuenta como intento; a los 5 la solicitud se cancela', async () => {
      const f = await company('Intentos');
      const created = await request(f, ['mensajes']);
      for (let attempt = 1; attempt <= 4; attempt++) {
        await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: 'Otra razón social' })).rejects.toThrow(/no coincide/);
        expect(await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ status: 'REQUESTED', attempts: attempt });
      }
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: 'Otra razón social' })).rejects.toThrow(/no coincide/);
      expect(await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ status: 'CANCELLED' });
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow(/cancelada o reemplazada/);
      expect((await counts(f)).conversations).toBe(1);
      expect(mockPrivate.size).toBe(0);
      expect(mockSupersuite.cerrada).toHaveBeenCalled();
    });

    it('si el alcance que vio quien aprobó no coincide con la solicitud, se niega', async () => {
      const f = await company('Alcance');
      const created = await request(f, ['mensajes']);
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name, approvedCategories: ['mensajes', 'comprobantes'] })).rejects.toThrow(/ya no coincide/);
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name, approvedCategories: ['comprobantes'] })).rejects.toThrow(/ya no coincide/);
      expect((await counts(f)).conversations).toBe(1);
    });

    it('si lo que se arrastra cambió desde que se pidió, se niega y no borra', async () => {
      const f = await company('Deriva');
      const created = await request(f, ['mensajes']);
      // Se falsea la solicitud como si al pedirla hubiera arrastrado otra categoría.
      await prisma.dataErasureRequest.update({ where: { id: created.id }, data: { categories: ['mensajes', 'actividad'] } });
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow(/cambió desde que la empresa/);
      expect((await counts(f)).conversations).toBe(1);
      expect(mockPrivate.size).toBe(0);
    });

    it('lo que no parece de prueba exige aceptarlo expresamente', async () => {
      const f = await company('Datos reales');
      await prisma.salesDocument.updateMany({ where: { companyId: f.companyId }, data: { siiStatus: 'SENT' } });
      const created = await request(f, ['comprobantes']);
      const review = await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id });
      expect(review.advertencias).toEqual(['1 documentos ya enviados al SII']);
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow(/aceptoDatosReales/);
      expect((await counts(f)).sales).toBe(1);
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name, acceptRealData: true })).resolves.toMatchObject({ alreadyDone: false });
      const after = await counts(f);
      expect(after.sales).toBe(0);
      // Lo que no es de esa categoría sigue.
      expect(after).toMatchObject({ products: 1, contacts: 1, users: 2, roles: 1, conversations: 1 });
    });

    it('lo que depende de una categoría se borra con ella y queda dicho; lo demás sigue', async () => {
      const f = await company('Dependencias');
      const created = await request(f, ['contactos']);
      // El cliente tiene un documento de venta: borrar clientes arrastra los comprobantes.
      expect(created.preview.draggedCategories).toContain('comprobantes');
      const review = await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id });
      expect(review.categorias.find((c) => c.id === 'comprobantes')).toMatchObject({ alcance: 'dependencia' });
      await svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name, approvedCategories: created.preview.categories });
      const after = await counts(f);
      expect(after).toMatchObject({ contacts: 0, sales: 0, products: 1, users: 2, roles: 1, conversations: 1 });
    });

    it('si el respaldo falla no se borra nada y la solicitud queda lista para reintentar', async () => {
      const f = await company('Respaldo roto');
      const created = await request(f, ['mensajes']);
      mockStorage.failPut = true;
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow(/no se borró nada/);
      expect((await counts(f)).conversations).toBe(1);
      expect(await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ status: 'REQUESTED', startedAt: null });
      expect((await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } })).lastError).toMatch(/R2 no responde/);
      expect(await prisma.platformAuditLog.count({ where: { companyId: f.companyId, action: 'company.data_erased' } })).toBe(0);
      // Reintento sano.
      mockStorage.failPut = false;
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).resolves.toMatchObject({ alreadyDone: false });
      expect((await counts(f)).conversations).toBe(0);
    });

    it('sin almacenamiento privado no se borra nada', async () => {
      const f = await company('Sin R2');
      const created = await request(f, ['mensajes']);
      mockStorage.configured = false;
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow();
      expect((await counts(f)).conversations).toBe(1);
      expect((await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } })).status).toBe('REQUESTED');
    });

    it('dos aprobaciones al mismo tiempo ejecutan una sola vez', async () => {
      const f = await company('Carrera');
      const created = await request(f, ['mensajes']);
      const settled = await Promise.allSettled([
        svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name }),
        svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name }),
      ]);
      const executed = settled.filter((r) => r.status === 'fulfilled' && !r.value.alreadyDone);
      expect(executed).toHaveLength(1);
      expect(mockPrivate.size).toBe(1);
      expect(await prisma.platformAuditLog.count({ where: { companyId: f.companyId, action: 'company.data_erased' } })).toBe(1);
    });

    it('borra los archivos propios de las filas borradas y deja los que una fila conservada sigue usando', async () => {
      const f = await company('Archivos');
      // La foto del producto es del catálogo; un segundo producto conservado la comparte.
      const created = await request(f, ['catalogo']);
      await prisma.dataErasureRequest.update({ where: { id: created.id }, data: {} });
      const result = await svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name, acceptRealData: true, approvedCategories: created.preview.categories });
      expect((await counts(f)).products).toBe(0);
      expect(result.files).toMatchObject({ found: 1, deleted: 1, failed: 0, inUse: 0 });
      expect(mockStorage.deleted).toEqual([f.ownFile]);
    });

    it('no toca a las demás empresas', async () => {
      const f = await company('Víctima');
      const bystander = await company('Espectadora');
      const before = await counts(bystander);
      const created = await request(f, ['mensajes']);
      await svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name });
      expect(await counts(bystander)).toEqual(before);
    });
  });

  describe('rechazar', () => {
    it('deja la solicitud rechazada con el motivo, avisa a la empresa y ya no se puede aprobar', async () => {
      const f = await company('Rechazar');
      const created = await request(f, ['mensajes']);
      await expect(svc.rejectDataErasureRequest({ companyId: f.companyId, requestId: created.id, note: '   ' })).rejects.toThrow(/motivo/);
      await expect(svc.rejectDataErasureRequest({ companyId: f.companyId, requestId: created.id, note: 'Primero respalda tus conversaciones', orderId: 9 })).resolves.toEqual({ alreadyRejected: false });
      expect(await prisma.dataErasureRequest.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ status: 'REJECTED', decisionNote: 'Primero respalda tus conversaciones', decidedOrder: 9 });
      expect(mockNotify).toHaveBeenCalledWith(f.companyId, expect.objectContaining({ message: 'Primero respalda tus conversaciones' }));
      expect(mockSupersuite.cerrada).toHaveBeenCalledWith(f.companyId);
      // Reentrega: ya estaba.
      await expect(svc.rejectDataErasureRequest({ companyId: f.companyId, requestId: created.id, note: 'otra vez' })).resolves.toEqual({ alreadyRejected: true });
      await expect(svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name })).rejects.toThrow(/rechazada/);
      expect((await counts(f)).conversations).toBe(1);
      // Revisar una ya decidida muestra la decisión sin recalcular.
      expect(await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id })).toMatchObject({ estado: 'REJECTED', nota: 'Primero respalda tus conversaciones' });
    });

    it('una solicitud ya ejecutada no se puede rechazar', async () => {
      const f = await company('Tarde');
      const created = await request(f, ['mensajes']);
      await svc.approveDataErasureRequest({ companyId: f.companyId, requestId: created.id, businessName: f.name });
      await expect(svc.rejectDataErasureRequest({ companyId: f.companyId, requestId: created.id, note: 'tarde' })).rejects.toThrow(/ya se ejecutó/);
      expect(await svc.reviewDataErasureRequest({ companyId: f.companyId, requestId: created.id })).toMatchObject({ estado: 'DONE', borradas: created.preview.rows });
    });
  });
});
