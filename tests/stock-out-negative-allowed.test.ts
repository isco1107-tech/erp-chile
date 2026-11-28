import { applyStockOut, type TxClient } from '@/modules/inventory/services/stock.service';

/**
 * Auditoría 2026-11-28: con `allowNegativeStock`, vender un producto que nunca
 * tuvo stock en esa bodega (sin fila `Stock`) fallaba con «Stock insuficiente»:
 * el decremento no encontraba fila que actualizar.
 */

function fakeTx(options: { stock: { quantity: number } | null; allowNegative: boolean }) {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', name: 'Polera', isTrackable: true, tracksLots: false, costPricePMP: 1500 }) },
    warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'w1', name: 'Bodega central' }) },
    stock: {
      findUnique: jest.fn().mockResolvedValue(options.stock),
      updateMany: jest.fn().mockResolvedValue({ count: options.stock ? 1 : 0 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    companySettings: { findUnique: jest.fn().mockResolvedValue({ allowNegativeStock: options.allowNegative }) },
    inventoryMovement: { create: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'm1', ...data })) },
  };
}

const OUT = { productId: 'p1', warehouseId: 'w1', type: 'SALE_OUT' as const, quantity: 3 };

describe('applyStockOut con stock negativo permitido', () => {
  it('sin fila de stock en la bodega, la crea con el saldo negativo', async () => {
    const tx = fakeTx({ stock: null, allowNegative: true });
    const movement = await applyStockOut(tx as unknown as TxClient, 'c1', OUT);
    expect(tx.stock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { companyId: 'c1', productId: 'p1', warehouseId: 'w1', quantity: -3 } })
    );
    expect(movement).toEqual(expect.objectContaining({ previousStock: 0, newStock: -3, unitCost: 1500 }));
  });

  it('sin permitirlo, sigue rechazando la venta sin stock', async () => {
    const tx = fakeTx({ stock: null, allowNegative: false });
    await expect(applyStockOut(tx as unknown as TxClient, 'c1', OUT)).rejects.toThrow('Stock insuficiente');
    expect(tx.stock.upsert).not.toHaveBeenCalled();
  });

  it('con fila existente usa el decremento atómico', async () => {
    const tx = fakeTx({ stock: { quantity: 1 }, allowNegative: true });
    await applyStockOut(tx as unknown as TxClient, 'c1', OUT);
    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', productId: 'p1', warehouseId: 'w1' },
      data: { quantity: { decrement: 3 } },
    });
    expect(tx.stock.upsert).not.toHaveBeenCalled();
  });
});
