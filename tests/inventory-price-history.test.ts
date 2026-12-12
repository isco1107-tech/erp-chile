/**
 * Historial de precios de lista y cola de etiquetas de góndola.
 *
 * Reglas que estos tests protegen:
 *  - solo se anota un cambio cuando el precio de lista (neto o bruto) cambió de verdad;
 *  - la cola trae un producto por fila, con el precio de la góndola contra el de hoy, y saca al
 *    que volvió al precio ya impreso;
 *  - editar el precio anota el cambio en la MISMA transacción, contra el precio leído con la fila bloqueada;
 *  - marcar etiquetas impresas filtra por empresa, solo lo pendiente y lo que existía al cargar la cola;
 *  - ver la cola pide `products:read`; sacarla de la cola, `products:write`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prisma } from '@/lib/prisma';
import { pendingLabelsFrom, priceChangeOf, priceVariationBps } from '@/lib/inventory/price-history';
import { updateProduct } from '@/modules/inventory/services/products.service';
import { markLabelsPrinted } from '@/modules/inventory/services/price-history.service';

const at = (iso: string) => new Date(iso);

describe('priceChangeOf', () => {
  it('no anota nada si el precio quedó igual', () => {
    expect(priceChangeOf({ netPrice: 1000, grossPrice: 1190 }, { netPrice: 1000, grossPrice: 1190 })).toBeNull();
  });

  it('anota el cambio de neto y bruto', () => {
    expect(priceChangeOf({ netPrice: 1000, grossPrice: 1190 }, { netPrice: 1200, grossPrice: 1428 })).toEqual({
      previousNetPrice: 1000,
      netPrice: 1200,
      previousGrossPrice: 1190,
      grossPrice: 1428,
    });
  });

  it('marcar exento cambia solo el bruto y también se anota (la etiqueta muestra el bruto)', () => {
    expect(priceChangeOf({ netPrice: 1000, grossPrice: 1190 }, { netPrice: 1000, grossPrice: 1000 })).not.toBeNull();
  });
});

describe('priceVariationBps', () => {
  it('calcula la variación del bruto en puntos básicos', () => {
    expect(priceVariationBps({ previousGrossPrice: 1000, grossPrice: 1100 })).toBe(1000);
    expect(priceVariationBps({ previousGrossPrice: 1000, grossPrice: 950 })).toBe(-500);
  });

  it('sin precio anterior no inventa un porcentaje', () => {
    expect(priceVariationBps({ previousGrossPrice: 0, grossPrice: 990 })).toBeNull();
  });
});

describe('pendingLabelsFrom', () => {
  it('junta varios cambios del mismo producto: góndola = antes del primero, nuevo = el último', () => {
    const pending = pendingLabelsFrom([
      { productId: 'p1', previousGrossPrice: 1190, grossPrice: 1290, createdAt: at('2026-12-01T10:00:00Z') },
      { productId: 'p1', previousGrossPrice: 1290, grossPrice: 1390, createdAt: at('2026-12-02T10:00:00Z') },
    ]);
    expect(pending).toEqual([{ productId: 'p1', shelfGrossPrice: 1190, grossPrice: 1390, changedAt: at('2026-12-02T10:00:00Z') }]);
  });

  it('el orden de llegada de las filas no importa', () => {
    const pending = pendingLabelsFrom([
      { productId: 'p1', previousGrossPrice: 1290, grossPrice: 1390, createdAt: at('2026-12-02T10:00:00Z') },
      { productId: 'p1', previousGrossPrice: 1190, grossPrice: 1290, createdAt: at('2026-12-01T10:00:00Z') },
    ]);
    expect(pending[0]).toMatchObject({ shelfGrossPrice: 1190, grossPrice: 1390 });
  });

  it('si el precio volvió al que ya está impreso, no pide etiqueta', () => {
    expect(
      pendingLabelsFrom([
        { productId: 'p1', previousGrossPrice: 1190, grossPrice: 1290, createdAt: at('2026-12-01T10:00:00Z') },
        { productId: 'p1', previousGrossPrice: 1290, grossPrice: 1190, createdAt: at('2026-12-02T10:00:00Z') },
      ])
    ).toEqual([]);
  });

  it('ordena por el cambio más reciente primero', () => {
    const pending = pendingLabelsFrom([
      { productId: 'viejo', previousGrossPrice: 100, grossPrice: 200, createdAt: at('2026-12-01T10:00:00Z') },
      { productId: 'nuevo', previousGrossPrice: 100, grossPrice: 200, createdAt: at('2026-12-03T10:00:00Z') },
    ]);
    expect(pending.map((item) => item.productId)).toEqual(['nuevo', 'viejo']);
  });
});

describe('updateProduct anota el cambio de precio', () => {
  type TxMock = {
    $queryRaw: jest.Mock;
    product: { findFirst: jest.Mock; updateMany: jest.Mock };
    productPriceChange: { create: jest.Mock };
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
    };
    jest.spyOn(prisma, '$transaction').mockImplementation(((callback: (client: unknown) => unknown) => callback(tx)) as never);
    jest.spyOn(prisma.companySettings, 'findUnique').mockResolvedValue(null);
    jest.spyOn(prisma.product, 'findFirst').mockResolvedValue({ id: 'p1' } as never);
  });

  it('con la fila bloqueada, en la misma transacción y con quién lo cambió', async () => {
    await updateProduct('company-a', 'p1', { netPrice: 1200 }, { actorUserId: 'user-1' });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.product.updateMany.mock.calls[0]![0]).toMatchObject({ where: { companyId: 'company-a', id: 'p1' }, data: { netPrice: 1200, grossPrice: 1428 } });
    expect(tx.productPriceChange.create).toHaveBeenCalledWith({
      data: { companyId: 'company-a', productId: 'p1', userId: 'user-1', previousNetPrice: 1000, netPrice: 1200, previousGrossPrice: 1190, grossPrice: 1428 },
    });
  });

  it('guardar el mismo precio no anota nada', async () => {
    await updateProduct('company-a', 'p1', { netPrice: 1000 }, { actorUserId: 'user-1' });
    expect(tx.productPriceChange.create).not.toHaveBeenCalled();
  });

  it('editar otra cosa no abre transacción ni toca el historial', async () => {
    const plain = jest.spyOn(prisma.product, 'updateMany').mockResolvedValue({ count: 1 });
    await updateProduct('company-a', 'p1', { name: 'Taza grande' }, { actorUserId: 'user-1' });
    expect(plain).toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.productPriceChange.create).not.toHaveBeenCalled();
  });
});

describe('markLabelsPrinted', () => {
  beforeEach(() => jest.restoreAllMocks());

  it('solo marca lo pendiente de la empresa y lo que existía al cargar la cola', async () => {
    const updateMany = jest.spyOn(prisma.productPriceChange, 'updateMany').mockResolvedValue({ count: 2 });
    const loadedAt = at('2026-12-12T10:00:00Z');
    await expect(markLabelsPrinted('company-a', ['p1', 'p2'], loadedAt)).resolves.toBe(2);
    expect(updateMany.mock.calls[0]![0]!.where).toEqual({
      companyId: 'company-a',
      productId: { in: ['p1', 'p2'] },
      labelPrintedAt: null,
      createdAt: { lte: loadedAt },
    });
  });

  it('sin productos no consulta', async () => {
    const updateMany = jest.spyOn(prisma.productPriceChange, 'updateMany');
    await expect(markLabelsPrinted('company-a', [], new Date())).resolves.toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe('permisos de las acciones', () => {
  const source = readFileSync(join(process.cwd(), 'src/modules/inventory/actions/price-history.actions.ts'), 'utf8');
  const body = (name: string) => source.slice(source.indexOf(`export async function ${name}`)).split('\nexport async function')[0]!;

  it('ver historial y cola pide products:read; marcar impresas, products:write', () => {
    expect(body('getPriceHistoryAction')).toContain("requireAuthWithPermission('products:read')");
    expect(body('listPendingLabelsAction')).toContain("requireAuthWithPermission('products:read')");
    expect(body('markLabelsPrintedAction')).toContain("requireAuthWithPermission('products:write')");
  });

  it('nunca marca cambios posteriores a ahora aunque el navegador mande una fecha futura', () => {
    expect(body('markLabelsPrintedAction')).toContain('loadedAt > now ? now : loadedAt');
  });
});
