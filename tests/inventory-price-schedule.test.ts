/**
 * Cambios de precio programados para un día.
 *
 * Reglas que estos tests protegen:
 *  - el día elegido rige desde la medianoche de Santiago, solo desde mañana y hasta un año;
 *  - de varios cambios vencidos del mismo producto se aplica el de fecha más reciente y los
 *    demás quedan reemplazados (nunca se aplica uno viejo encima de uno nuevo);
 *  - aplicar bloquea la fila del producto, calcula el bruto con la condición de exento de HOY,
 *    anota el historial con quien lo programó y reclama el pendiente filtrando por empresa;
 *  - cancelar solo toca un pendiente de la empresa;
 *  - ver pide `products:read`; programar y cancelar, `products:write`; el cron exige su secreto.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prisma } from '@/lib/prisma';
import { pickScheduleToApply, scheduleEffectiveAt } from '@/lib/inventory/price-schedule';
import { applyDuePriceSchedules, cancelPriceSchedule } from '@/modules/inventory/services/price-schedule.service';

const at = (iso: string) => new Date(iso);
// 13 de diciembre de 2026, 15:00 en Santiago (verano, UTC-3).
const NOW = at('2026-12-13T18:00:00Z');

describe('scheduleEffectiveAt', () => {
  it('mañana rige desde la medianoche de Santiago', () => {
    expect(scheduleEffectiveAt('2026-12-14', NOW)).toEqual({ ok: true, effectiveAt: at('2026-12-14T03:00:00Z') });
  });

  it('en invierno la medianoche de Santiago es a las 04:00 UTC', () => {
    expect(scheduleEffectiveAt('2027-06-01', NOW)).toEqual({ ok: true, effectiveAt: at('2027-06-01T04:00:00Z') });
  });

  it('hoy o antes no se programa: se cambia en la ficha', () => {
    expect(scheduleEffectiveAt('2026-12-13', NOW).ok).toBe(false);
    expect(scheduleEffectiveAt('2026-12-01', NOW).ok).toBe(false);
  });

  it('a las 22:00 de Santiago "mañana" sigue siendo el día siguiente en Santiago, no en UTC', () => {
    const late = at('2026-12-14T01:00:00Z'); // 13-dic 22:00 en Santiago
    expect(scheduleEffectiveAt('2026-12-14', late).ok).toBe(true);
  });

  it('rechaza fechas inexistentes, mal escritas o a más de un año', () => {
    expect(scheduleEffectiveAt('2027-02-30', NOW).ok).toBe(false);
    expect(scheduleEffectiveAt('14/12/2026', NOW).ok).toBe(false);
    expect(scheduleEffectiveAt('2028-01-15', NOW).ok).toBe(false);
  });
});

describe('pickScheduleToApply', () => {
  it('aplica el de fecha más reciente y reemplaza los demás', () => {
    const old = { id: 'a', effectiveAt: at('2026-12-10T03:00:00Z'), createdAt: at('2026-12-01T10:00:00Z') };
    const recent = { id: 'b', effectiveAt: at('2026-12-12T03:00:00Z'), createdAt: at('2026-11-01T10:00:00Z') };
    expect(pickScheduleToApply([recent, old])).toEqual({ apply: recent, superseded: [old] });
  });

  it('a igual fecha gana el último programado', () => {
    const first = { id: 'a', effectiveAt: at('2026-12-12T03:00:00Z'), createdAt: at('2026-12-01T10:00:00Z') };
    const second = { id: 'b', effectiveAt: at('2026-12-12T03:00:00Z'), createdAt: at('2026-12-02T10:00:00Z') };
    expect(pickScheduleToApply([first, second]).apply).toBe(second);
  });

  it('sin vencidos no aplica nada', () => {
    expect(pickScheduleToApply([])).toEqual({ apply: null, superseded: [] });
  });
});

describe('applyDuePriceSchedules', () => {
  type TxMock = {
    $queryRaw: jest.Mock;
    product: { findFirst: jest.Mock; updateMany: jest.Mock };
    productPriceChange: { create: jest.Mock };
    productPriceSchedule: { findMany: jest.Mock; updateMany: jest.Mock };
  };
  let tx: TxMock;

  beforeEach(() => {
    jest.restoreAllMocks();
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'p1' }]),
      product: {
        findFirst: jest.fn().mockResolvedValue({ netPrice: 1000, grossPrice: 1190, isExempt: false }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      productPriceChange: { create: jest.fn().mockResolvedValue({}) },
      productPriceSchedule: {
        findMany: jest.fn().mockResolvedValue([
          { id: 's-old', netPrice: 1100, effectiveAt: at('2026-12-12T03:00:00Z'), createdAt: at('2026-12-01T10:00:00Z'), createdById: 'u-old' },
          { id: 's-new', netPrice: 1200, effectiveAt: at('2026-12-13T03:00:00Z'), createdAt: at('2026-12-02T10:00:00Z'), createdById: 'u-new' },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    jest.spyOn(prisma.productPriceSchedule, 'findMany').mockResolvedValue([{ companyId: 'company-a', productId: 'p1' }] as never);
    jest.spyOn(prisma, '$transaction').mockImplementation(((callback: (client: unknown) => unknown) => callback(tx)) as never);
    jest.spyOn(prisma.companySettings, 'findUnique').mockResolvedValue(null);
  });

  it('aplica el más reciente con la fila bloqueada y anota el historial con quien lo programó', async () => {
    await expect(applyDuePriceSchedules(NOW)).resolves.toEqual({ applied: 1, superseded: 1, failed: 0 });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.productPriceSchedule.findMany.mock.calls[0]![0]!.where).toEqual({
      companyId: 'company-a',
      productId: 'p1',
      status: 'PENDING',
      effectiveAt: { lte: NOW },
    });
    expect(tx.product.updateMany).toHaveBeenCalledWith({ where: { companyId: 'company-a', id: 'p1' }, data: { netPrice: 1200, grossPrice: 1428 } });
    expect(tx.productPriceChange.create).toHaveBeenCalledWith({
      data: { companyId: 'company-a', productId: 'p1', userId: 'u-new', previousNetPrice: 1000, netPrice: 1200, previousGrossPrice: 1190, grossPrice: 1428 },
    });
    const [applied, superseded] = tx.productPriceSchedule.updateMany.mock.calls.map((call) => call[0]);
    expect(applied).toMatchObject({ where: { companyId: 'company-a', id: 's-new', status: 'PENDING' }, data: { status: 'APPLIED' } });
    expect(superseded).toMatchObject({ where: { companyId: 'company-a', id: { in: ['s-old'] }, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  });

  it('un producto exento queda con bruto = neto', async () => {
    tx.product.findFirst.mockResolvedValue({ netPrice: 1000, grossPrice: 1000, isExempt: true });
    await applyDuePriceSchedules(NOW);
    expect(tx.product.updateMany.mock.calls[0]![0]!.data).toEqual({ netPrice: 1200, grossPrice: 1200 });
  });

  it('si otra corrida ya lo aplicó, no hace nada', async () => {
    tx.productPriceSchedule.findMany.mockResolvedValue([]);
    await expect(applyDuePriceSchedules(NOW)).resolves.toEqual({ applied: 0, superseded: 0, failed: 0 });
    expect(tx.product.updateMany).not.toHaveBeenCalled();
  });

  it('un producto que falla no frena a los demás', async () => {
    jest.spyOn(prisma.productPriceSchedule, 'findMany').mockResolvedValue([
      { companyId: 'company-a', productId: 'p1' },
      { companyId: 'company-b', productId: 'p2' },
    ] as never);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    tx.$queryRaw.mockRejectedValueOnce(new Error('lock timeout')).mockResolvedValueOnce([{ id: 'p2' }]);
    await expect(applyDuePriceSchedules(NOW)).resolves.toEqual({ applied: 1, superseded: 1, failed: 1 });
  });
});

describe('cancelPriceSchedule', () => {
  beforeEach(() => jest.restoreAllMocks());

  it('solo cancela un pendiente de la empresa', async () => {
    const updateMany = jest.spyOn(prisma.productPriceSchedule, 'updateMany').mockResolvedValue({ count: 1 });
    await expect(cancelPriceSchedule('company-a', 's1')).resolves.toBe(true);
    expect(updateMany.mock.calls[0]![0]!.where).toEqual({ companyId: 'company-a', id: 's1', status: 'PENDING' });
  });

  it('si ya no estaba pendiente, avisa', async () => {
    jest.spyOn(prisma.productPriceSchedule, 'updateMany').mockResolvedValue({ count: 0 });
    await expect(cancelPriceSchedule('company-a', 's1')).resolves.toBe(false);
  });
});

describe('permisos y cron', () => {
  const source = readFileSync(join(process.cwd(), 'src/modules/inventory/actions/price-schedule.actions.ts'), 'utf8');
  const body = (name: string) => source.slice(source.indexOf(`export async function ${name}`)).split('\nexport async function')[0]!;

  it('ver pide products:read; programar y cancelar, products:write', () => {
    expect(body('listPriceSchedulesAction')).toContain("requireAuthWithPermission('products:read')");
    expect(body('createPriceScheduleAction')).toContain("requireAuthWithPermission('products:write')");
    expect(body('cancelPriceScheduleAction')).toContain("requireAuthWithPermission('products:write')");
  });

  it('el cron exige su secreto y está declarado en vercel.json', () => {
    const route = readFileSync(join(process.cwd(), 'src/app/api/inventory/price-schedules/cron/route.ts'), 'utf8');
    expect(route).toContain('isCronAuthorized(req)');
    const vercel = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as { crons: { path: string }[] };
    expect(vercel.crons.some((cron) => cron.path === '/api/inventory/price-schedules/cron')).toBe(true);
  });
});
