import {
  buildStockOverview,
  filterStock,
  formatUnits,
  isBulkUnit,
  missingToMin,
  productState,
  quantityIn,
  sortStock,
  stateIn,
  summarizeStock,
  summarizeWarehouses,
  unitShort,
  type CatalogEntryInput,
  type StockRowInput,
} from '@/lib/inventory/stock-overview';

function row(overrides: Partial<StockRowInput> & Pick<StockRowInput, 'productId' | 'warehouseId' | 'quantity'>): StockRowInput {
  return {
    productName: `Producto ${overrides.productId}`,
    productSku: `SKU-${overrides.productId}`,
    warehouseName: overrides.warehouseId === 'w-central' ? 'Central' : 'Sucursal',
    pmp: 100,
    valued: Math.round(overrides.quantity * 100),
    minStock: 0,
    isTrackable: true,
    unit: 'UN',
    brand: null,
    barcode: null,
    imageUrl: null,
    categoryId: null,
    categoryName: null,
    ...overrides,
  };
}

function catalogEntry(overrides: Partial<CatalogEntryInput> & Pick<CatalogEntryInput, 'id'>): CatalogEntryInput {
  return {
    name: `Producto ${overrides.id}`,
    sku: `SKU-${overrides.id}`,
    minStock: 0,
    isTrackable: true,
    unit: 'UN',
    brand: null,
    barcode: null,
    imageUrl: null,
    categoryId: null,
    category: null,
    costPricePMP: 0,
    ...overrides,
  };
}

describe('estado del stock frente al mínimo', () => {
  it('sin stock, bajo mínimo (incluye estar justo en el mínimo) y ok', () => {
    expect(productState(0, 5, true)).toBe('out');
    expect(productState(-2, 5, true)).toBe('out');
    expect(productState(5, 5, true)).toBe('low');
    expect(productState(4, 5, true)).toBe('low');
    expect(productState(6, 5, true)).toBe('ok');
  });

  it('sin mínimo configurado nunca está bajo mínimo', () => {
    expect(productState(1, 0, true)).toBe('ok');
  });
});

describe('vista agrupada por producto', () => {
  const rows = [
    row({ productId: 'leche', productName: 'Leche entera 1 L', warehouseId: 'w-sucursal', quantity: 4, minStock: 10, brand: 'Colun', barcode: '7801234', categoryId: 'c-lac', categoryName: 'Lácteos' }),
    row({ productId: 'leche', productName: 'Leche entera 1 L', warehouseId: 'w-central', quantity: 3, minStock: 10, brand: 'Colun', barcode: '7801234', categoryId: 'c-lac', categoryName: 'Lácteos' }),
    row({ productId: 'pan', productName: 'Marraqueta (kg)', warehouseId: 'w-central', quantity: 2.25, unit: 'KG' }),
    row({ productId: 'pan', productName: 'Marraqueta (kg)', warehouseId: 'w-sucursal', quantity: 0.5, unit: 'KG' }),
    row({ productId: 'agua', productName: 'Agua mineral', warehouseId: 'w-central', quantity: 30, minStock: 6 }),
    row({ productId: 'agua', productName: 'Agua mineral', warehouseId: 'w-sucursal', quantity: 0, minStock: 6 }),
  ];
  const catalog = [
    catalogEntry({ id: 'nuevo', name: 'Yogur nuevo' }),
    catalogEntry({ id: 'servicio', name: 'Despacho a domicilio', isTrackable: false }),
    catalogEntry({ id: 'leche', name: 'Leche entera 1 L' }),
  ];
  const products = buildStockOverview(rows, catalog);

  it('un producto por fila, con el total y el detalle por bodega ordenado por nombre', () => {
    expect(products.map((product) => product.productId)).toEqual(['agua', 'leche', 'pan', 'nuevo']);
    const leche = products.find((product) => product.productId === 'leche')!;
    expect(leche.total).toBe(7);
    expect(leche.valued).toBe(700);
    expect(leche.byWarehouse.map((entry) => entry.warehouseName)).toEqual(['Central', 'Sucursal']);
    expect(leche.state).toBe('low');
  });

  it('suma productos a granel sin arrastrar decimales de punto flotante', () => {
    const pan = products.find((product) => product.productId === 'pan')!;
    expect(pan.total).toBe(2.75);
    expect(formatUnits(pan.total)).toBe('2,75');
    expect(formatUnits(12500)).toBe('12.500');
  });

  it('muestra los productos del catálogo que nunca tuvieron stock, pero no los servicios', () => {
    const nuevo = products.find((product) => product.productId === 'nuevo')!;
    expect(nuevo.total).toBe(0);
    expect(nuevo.state).toBe('out');
    expect(products.some((product) => product.productId === 'servicio')).toBe(false);
  });

  it('en una bodega, «sin stock» es lo que falta en esa bodega y «bajo mínimo» sigue siendo del producto', () => {
    const agua = products.find((product) => product.productId === 'agua')!;
    expect(stateIn(agua, null)).toBe('ok');
    expect(stateIn(agua, 'w-sucursal')).toBe('out');
    expect(quantityIn(agua, 'w-sucursal')).toBe(0);
    const leche = products.find((product) => product.productId === 'leche')!;
    expect(stateIn(leche, 'w-central')).toBe('low');
  });

  it('busca por nombre, SKU, marca o código de barras sin tildes ni mayúsculas', () => {
    const base = { warehouseId: null, categoryId: null, state: 'all' as const };
    expect(filterStock(products, { ...base, query: 'LECHE colun' }).map((product) => product.productId)).toEqual(['leche']);
    expect(filterStock(products, { ...base, query: '7801234' }).map((product) => product.productId)).toEqual(['leche']);
    expect(filterStock(products, { ...base, query: 'marraqueta' }).map((product) => product.productId)).toEqual(['pan']);
    expect(filterStock(products, { ...base, query: 'lácteos' })).toEqual([]);
  });

  it('filtra por bodega, categoría y estado', () => {
    expect(filterStock(products, { query: '', warehouseId: 'w-sucursal', categoryId: null, state: 'all' }).map((product) => product.productId)).toEqual(['agua', 'leche', 'pan']);
    expect(filterStock(products, { query: '', warehouseId: null, categoryId: 'c-lac', state: 'all' }).map((product) => product.productId)).toEqual(['leche']);
    expect(filterStock(products, { query: '', warehouseId: null, categoryId: '', state: 'all' }).map((product) => product.productId)).toEqual(['agua', 'pan', 'nuevo']);
    expect(filterStock(products, { query: '', warehouseId: null, categoryId: null, state: 'out' }).map((product) => product.productId)).toEqual(['nuevo']);
    expect(filterStock(products, { query: '', warehouseId: 'w-sucursal', categoryId: null, state: 'out' }).map((product) => product.productId)).toEqual(['agua']);
    expect(filterStock(products, { query: '', warehouseId: null, categoryId: null, state: 'low' }).map((product) => product.productId)).toEqual(['leche']);
  });

  it('resume lo que se ve: productos, unidades, valor, bajo mínimo y sin stock', () => {
    // La marraqueta se vende por kilo: no se suma con las piezas.
    expect(summarizeStock(products, null)).toEqual({ products: 4, withStock: 3, units: 37, hasBulk: true, valued: 3975, low: 1, out: 1 });
    const sucursal = filterStock(products, { query: '', warehouseId: 'w-sucursal', categoryId: null, state: 'all' });
    expect(summarizeStock(sucursal, 'w-sucursal')).toEqual({ products: 3, withStock: 2, units: 4, hasBulk: true, valued: 450, low: 1, out: 1 });
  });

  it('resume cada bodega para sus tarjetas', () => {
    const summaries = summarizeWarehouses(products);
    expect(summaries.get('w-central')).toEqual({ products: 3, units: 33, valued: 3525, out: 0 });
    expect(summaries.get('w-sucursal')).toEqual({ products: 2, units: 4, valued: 450, out: 1 });
  });

  it('ordena por urgencia: sin stock, luego el más corto frente a su mínimo', () => {
    const extra = buildStockOverview([
      row({ productId: 'a', productName: 'A', warehouseId: 'w-central', quantity: 5, minStock: 5 }),
      row({ productId: 'b', productName: 'B', warehouseId: 'w-central', quantity: 1, minStock: 10 }),
      row({ productId: 'c', productName: 'C', warehouseId: 'w-central', quantity: 0, minStock: 3 }),
      row({ productId: 'd', productName: 'D', warehouseId: 'w-central', quantity: 50 }),
    ]);
    expect(sortStock(extra, 'urgent', null).map((product) => product.productId)).toEqual(['c', 'b', 'a', 'd']);
    expect(sortStock(extra, 'qty-desc', null).map((product) => product.productId)).toEqual(['d', 'a', 'b', 'c']);
    expect(sortStock(extra, 'qty-asc', null).map((product) => product.productId)).toEqual(['c', 'b', 'a', 'd']);
    expect(sortStock(extra, 'value-desc', null)[0]?.productId).toBe('d');
  });

  it('unidades cortas y granel', () => {
    expect(unitShort('UN')).toBe('un');
    expect(unitShort('LTS')).toBe('L');
    expect(unitShort('MT')).toBe('m');
    expect(unitShort('XYZ')).toBe('xyz');
    expect(isBulkUnit('KG')).toBe(true);
    expect(isBulkUnit('CJA')).toBe(false);
  });

  it('cuánto falta para el mínimo', () => {
    const leche = products.find((product) => product.productId === 'leche')!;
    expect(missingToMin(leche)).toBe(3);
    const pan = products.find((product) => product.productId === 'pan')!;
    expect(missingToMin(pan)).toBe(0);
  });
});
