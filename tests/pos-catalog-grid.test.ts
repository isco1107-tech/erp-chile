import {
  cartQuantities,
  catalogCategories,
  filterCatalog,
  productInitials,
  productTone,
  stockLevel,
  type CatalogProduct,
} from '@/lib/pos/catalog';
import { chequeDraftProblem, chequeFromDraft, EMPTY_CHEQUE_DRAFT, otherTenderProblem, tenderDraftProblem, todayKey } from '@/lib/pos/tender-draft';

const product = (id: string, extra: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id,
  name: `Producto ${id}`,
  stock: 10,
  isTrackable: true,
  minStock: 0,
  categoryId: null,
  categoryName: null,
  ...extra,
});

describe('grilla del mostrador: stock', () => {
  it('distingue servicio, agotado, bajo el mínimo y con stock', () => {
    expect(stockLevel(product('s', { isTrackable: false, stock: 0 }))).toBe('none');
    expect(stockLevel(product('a', { stock: 0 }))).toBe('out');
    expect(stockLevel(product('b', { stock: -2 }))).toBe('out');
    expect(stockLevel(product('c', { stock: 3, minStock: 5 }))).toBe('low');
    expect(stockLevel(product('d', { stock: 5, minStock: 5 }))).toBe('low');
    expect(stockLevel(product('e', { stock: 6, minStock: 5 }))).toBe('ok');
    // Sin mínimo configurado nunca avisa «quedan pocas».
    expect(stockLevel(product('f', { stock: 1, minStock: 0 }))).toBe('ok');
  });
});

describe('grilla del mostrador: categorías y filtros', () => {
  const products = [
    product('1', { categoryId: 'b', categoryName: 'Bebidas' }),
    product('2', { categoryId: 'a', categoryName: 'Abarrotes' }),
    product('3', { categoryId: 'b', categoryName: 'Bebidas' }),
    product('4'),
    product('5', { categoryId: 'l', categoryName: 'lácteos' }),
  ];

  it('lista las categorías por nombre, con cuántos productos tiene cada una', () => {
    const { categories, uncategorized } = catalogCategories(products);
    expect(categories).toEqual([
      { id: 'a', name: 'Abarrotes', count: 1 },
      { id: 'b', name: 'Bebidas', count: 2 },
      { id: 'l', name: 'lácteos', count: 1 },
    ]);
    expect(uncategorized).toBe(1);
  });

  it('filtra por categoría, sin categoría y por los rápidos en el orden fijado', () => {
    expect(filterCatalog(products, { kind: 'all' }).map((item) => item.id)).toEqual(['1', '2', '3', '4', '5']);
    expect(filterCatalog(products, { kind: 'category', id: 'b' }).map((item) => item.id)).toEqual(['1', '3']);
    expect(filterCatalog(products, { kind: 'uncategorized' }).map((item) => item.id)).toEqual(['4']);
    expect(filterCatalog(products, { kind: 'quick' }, ['5', 'borrado', '2']).map((item) => item.id)).toEqual(['5', '2']);
  });

  it('suma las unidades de cada producto en la venta', () => {
    const quantities = cartQuantities([{ productId: 'a', quantity: 2 }, { productId: 'b', quantity: 0.5 }, { productId: 'a', quantity: 1 }]);
    expect(quantities.get('a')).toBe(3);
    expect(quantities.get('b')).toBe(0.5);
    expect(quantities.has('c')).toBe(false);
  });

  it('arma iniciales legibles y un tono estable para los productos sin foto', () => {
    expect(productInitials('Leche entera 1 L')).toBe('LE');
    expect(productInitials('pan')).toBe('PA');
    expect(productInitials('  ñandú   ')).toBe('ÑA');
    expect(productInitials('- * -')).toBe('?');
    expect(productInitials('Coca-Cola 3 L')).toBe('C3');
    expect(productTone('abc')).toBe(productTone('abc'));
    for (const id of ['a', 'b', 'c', 'xyz', '123']) expect([1, 2, 3, 4, 5, 6]).toContain(productTone(id));
  });
});

describe('cobro: datos del cheque y de otro medio', () => {
  const today = '2026-12-13';
  const full = { number: '000123', bankCode: '012', dueDate: '', drawerRut: '12.345.678-5', drawerName: '  Ana Soto ' };

  it('pide los datos en el orden del formulario', () => {
    expect(chequeDraftProblem(EMPTY_CHEQUE_DRAFT, today)).toMatch(/N° del cheque/);
    expect(chequeDraftProblem({ ...full, number: '12a' }, today)).toMatch(/N° del cheque/);
    expect(chequeDraftProblem({ ...full, bankCode: '' }, today)).toMatch(/banco/);
    expect(chequeDraftProblem({ ...full, bankCode: '999' }, today)).toMatch(/banco/);
    expect(chequeDraftProblem({ ...full, dueDate: '2026-12-12' }, today)).toMatch(/anterior a hoy/);
    expect(chequeDraftProblem({ ...full, drawerRut: '' }, today)).toMatch(/RUT de quien gira/);
    expect(chequeDraftProblem({ ...full, drawerRut: '12.345.678-9' }, today)).toMatch(/dígito verificador/);
    expect(chequeDraftProblem(full, today)).toBeNull();
  });

  it('sin fecha el cheque es al día y el RUT sale con formato', () => {
    expect(chequeFromDraft({ ...full, drawerRut: '123456785' }, today)).toEqual({ number: '000123', bankCode: '012', dueDate: today, drawerRut: '12.345.678-5', drawerName: 'Ana Soto' });
    expect(chequeFromDraft({ ...full, dueDate: '2027-01-15', drawerName: ' ' }, today)).toEqual({ number: '000123', bankCode: '012', dueDate: '2027-01-15', drawerRut: '12.345.678-5' });
  });

  it('otro medio exige el nombre; los demás medios no piden nada más', () => {
    expect(otherTenderProblem('   ')).toMatch(/Mercado Pago/);
    expect(otherTenderProblem('MACH')).toBeNull();
    const draft = { cheque: EMPTY_CHEQUE_DRAFT, detail: '' };
    expect(tenderDraftProblem('OTRO', draft, today)).not.toBeNull();
    expect(tenderDraftProblem('CHEQUE', draft, today)).not.toBeNull();
    for (const method of ['EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'FIADO'] as const) {
      expect(tenderDraftProblem(method, draft, today)).toBeNull();
    }
  });

  it('«hoy» es el día de Santiago aunque en UTC ya sea mañana', () => {
    // 13-12-2026 22:30 en Santiago (UTC-3 en verano) ya es 14-12 en UTC.
    expect(todayKey(new Date('2026-12-14T01:30:00Z'))).toBe('2026-12-13');
  });
});
