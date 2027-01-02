/**
 * Inventario: quien no tiene `products:costs` (Ventas) ve cantidades, nunca a cuánto se compró.
 *
 *  - el kardex (`listMovementsAction`) entregaba costo unitario, costo total y PMP antes/después a
 *    cualquiera con `products:read`: ahora salen en 0 desde el servidor, como en las existencias;
 *  - las existencias y los productos sin stock tampoco llevan PMP ni valorizado;
 *  - un id que no es texto no llega al filtro de Prisma.
 */

const permissions = new Set<string>();
const session = { id: 'u1', email: 'vendedor@test.cl', companyId: 'company-a' };

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/prisma', () => ({ prisma: {} }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/auth/guards', () => ({
  requireAuthWithPermission: jest.fn(async (permission: string) => {
    if (!permissions.has(permission)) throw new Error('sin permiso');
    return session;
  }),
  getAuthContext: jest.fn(),
  authErrorMessage: (error: unknown) => (error instanceof Error && error.message === 'sin permiso' ? 'No tienes permiso' : null),
  can: (_session: unknown, permission: string) => permissions.has(permission),
}));
jest.mock('@/modules/inventory/services/stock.service', () => ({
  listMovements: jest.fn(),
  listStockByWarehouse: jest.fn(),
  listProductsWithoutStock: jest.fn(),
}));

import { listMovementsAction, listProductsWithoutStockAction, listStockByWarehouseAction } from '@/modules/inventory/actions/inventory.actions';
import * as stock from '@/modules/inventory/services/stock.service';

const mocked = <T extends (...args: never[]) => unknown>(fn: T) => fn as unknown as jest.Mock;

const MOVEMENT = {
  id: 'm1',
  companyId: 'company-a',
  productId: 'p1',
  warehouseId: 'w1',
  type: 'PURCHASE_IN',
  quantity: 5,
  previousStock: 0,
  newStock: 5,
  unitCost: 32990,
  totalCost: 164950,
  previousPmp: 0,
  newPmp: 32990,
  reference: 'Factura 101',
  warehouseName: 'Bodega Central',
  operator: 'Rodrigo',
  supplier: 'Bosch',
  reasonLabel: null,
};

beforeEach(() => {
  permissions.clear();
  jest.clearAllMocks();
  mocked(stock.listMovements).mockResolvedValue([MOVEMENT]);
  mocked(stock.listStockByWarehouse).mockResolvedValue([{ productId: 'p1', warehouseId: 'w1', quantity: 5, pmp: 32990, valued: 164950 }]);
  mocked(stock.listProductsWithoutStock).mockResolvedValue([{ id: 'p2', name: 'Escalera', costPricePMP: 45990 }]);
});

describe('kardex de un producto', () => {
  it('sin products:costs entrega cantidades y saldos, con costo y PMP en 0', async () => {
    permissions.add('products:read');
    const result = await listMovementsAction('p1', 'w1');
    expect(stock.listMovements).toHaveBeenCalledWith('company-a', 'p1', { warehouseId: 'w1' });
    expect(result).toEqual({
      success: true,
      data: [{ ...MOVEMENT, unitCost: 0, totalCost: 0, previousPmp: 0, newPmp: 0 }],
    });
  });

  it('con products:costs entrega el costo y el PMP', async () => {
    permissions.add('products:read');
    permissions.add('products:costs');
    const result = await listMovementsAction('p1');
    expect(result).toEqual({ success: true, data: [MOVEMENT] });
  });

  it('sin products:read no consulta nada', async () => {
    const result = await listMovementsAction('p1');
    expect(result).toEqual({ success: false, error: 'No tienes permiso' });
    expect(stock.listMovements).not.toHaveBeenCalled();
  });

  it.each([[{ not: '' }, undefined], ['p1', { in: ['w1', 'w2'] }], ['', undefined], ['x'.repeat(65), undefined]])('rechaza ids que no son texto (%j, %j)', async (productId, warehouseId) => {
    permissions.add('products:read');
    const result = await listMovementsAction(productId as string, warehouseId as string | undefined);
    expect(result).toEqual({ success: false, error: 'Datos inválidos' });
    expect(stock.listMovements).not.toHaveBeenCalled();
  });
});

describe('existencias', () => {
  it('sin products:costs no llevan PMP ni valorizado', async () => {
    permissions.add('products:read');
    const rows = await listStockByWarehouseAction();
    const unstocked = await listProductsWithoutStockAction();
    expect(rows).toEqual({ success: true, data: [{ productId: 'p1', warehouseId: 'w1', quantity: 5, pmp: 0, valued: 0 }] });
    expect(unstocked).toEqual({ success: true, data: [{ id: 'p2', name: 'Escalera', costPricePMP: 0 }] });
    expect(stock.listProductsWithoutStock).toHaveBeenCalledWith('company-a');
  });

  it('con products:costs llevan el PMP', async () => {
    permissions.add('products:read');
    permissions.add('products:costs');
    const unstocked = await listProductsWithoutStockAction();
    expect(unstocked).toEqual({ success: true, data: [{ id: 'p2', name: 'Escalera', costPricePMP: 45990 }] });
  });
});
