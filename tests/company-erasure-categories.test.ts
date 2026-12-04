import { readFileSync } from 'node:fs';
import path from 'node:path';
import { KEPT_TENANT_TABLES, type ForeignKey } from '@/lib/company-erasure/core';
import {
  CategoryPlanError,
  ERASURE_CATEGORIES,
  PROTECTED_TABLES,
  categoryLabel,
  categoryOfTable,
  resolveCategorySelection,
  summarizeByCategory,
} from '@/lib/company-erasure/categories';

/**
 * Borrado por categorías (ADR 0019): cada tabla de la empresa está en UNA categoría o es protegida, y el alcance
 * de una selección sale de las llaves foráneas reales del esquema de Prisma (el de la base es el mismo, la
 * migración lo crea desde él). Sin base de datos: la corrida real vive en `data-erasure-db.test.ts`.
 */

const ON_DELETE: Record<string, string> = { Cascade: 'c', Restrict: 'r', NoAction: 'a', SetNull: 'n', SetDefault: 'd' };
const schemaText = readFileSync(path.join(__dirname, '..', 'prisma', 'schema.prisma'), 'utf8');
const blocks = [...schemaText.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map((match) => ({ name: match[1]!, body: match[2]! }));
const modelNames = new Set(blocks.map((block) => block.name));
const tenantTables = blocks.filter((block) => /^\s*companyId\s/m.test(block.body)).map((block) => block.name);

/**
 * Las llaves foráneas del esquema, con la misma forma que `loadSchemaFacts` lee de Postgres. Se leen del texto de
 * `schema.prisma` porque `Prisma.dmmf` en tiempo de ejecución no trae las acciones `onDelete`. Sin `onDelete`
 * explícito Prisma usa RESTRICT si la relación es obligatoria y SET NULL si es opcional.
 */
const foreignKeys: ForeignKey[] = blocks.flatMap((block) =>
  block.body.split('\n').flatMap((line) => {
    const match = /^\s*(\w+)\s+(\w+)(\?)?\s+@relation\((.*)\)/.exec(line);
    if (!match || !modelNames.has(match[2]!) || !match[4]!.includes('fields:')) return [];
    const [, field, parent, optional, args] = match;
    const onDelete = /onDelete:\s*(\w+)/.exec(args!)?.[1] ?? (optional ? 'SetNull' : 'Restrict');
    const columns = (/fields:\s*\[([^\]]*)\]/.exec(args!)?.[1] ?? '').split(',').map((column) => column.trim()).filter(Boolean);
    return [{ name: `${block.name}_${field}_fkey`, child: block.name, parent: parent!, columns, onDelete: ON_DELETE[onDelete]!, nullable: Boolean(optional) }];
  })
);

const resolve = (requested: string[]) => resolveCategorySelection({ requested, tenantTables, foreignKeys });

describe('catálogo de categorías', () => {
  it('se leyeron todas las llaves foráneas del esquema (ninguna relación en varias líneas)', () => {
    const declared = schemaText.split('\n').filter((line) => /@relation\(/.test(line) && line.includes('fields:')).length;
    expect(declared).toBeGreaterThan(200);
    expect(foreignKeys.length).toBe(declared);
  });

  it('toda tabla con companyId está en una categoría o es protegida, y en una sola', () => {
    const placed = new Map<string, string[]>();
    for (const category of ERASURE_CATEGORIES) for (const table of category.tables) placed.set(table, [...(placed.get(table) ?? []), category.id]);
    for (const table of PROTECTED_TABLES) placed.set(table, [...(placed.get(table) ?? []), 'protegida']);
    const unplaced = tenantTables.filter((table) => !placed.has(table));
    expect(unplaced).toEqual([]);
    expect([...placed].filter(([, where]) => where.length > 1)).toEqual([]);
    // Nada apunta a una tabla que ya no existe (un modelo renombrado o borrado).
    expect([...placed.keys()].filter((table) => !tenantTables.includes(table))).toEqual([]);
  });

  it('lo que el reinicio conserva (usuarios, módulos, configuración…) nunca se borra por categoría', () => {
    for (const table of KEPT_TENANT_TABLES) expect(PROTECTED_TABLES).toContain(table);
    for (const table of KEPT_TENANT_TABLES) expect(categoryOfTable(table)).toBeNull();
  });

  it('los ids son únicos y legibles', () => {
    const ids = ERASURE_CATEGORIES.map((category) => category.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const category of ERASURE_CATEGORIES) {
      expect(category.id).toMatch(/^[a-z_]+$/);
      expect(category.label.length).toBeGreaterThan(5);
      expect(category.impact.length).toBeGreaterThan(20);
    }
    expect(categoryLabel('financiero')).toMatch(/Financiero/);
    expect(categoryLabel('ya-no-existe')).toBe('ya-no-existe');
  });

  it.each(ERASURE_CATEGORIES.map((category) => category.id))('pedir solo «%s» da un plan seguro: no arrastra nada protegido', (id) => {
    const selection = resolve([id]);
    expect(selection.requested).toEqual([id]);
    for (const table of selection.tables) expect(PROTECTED_TABLES).not.toContain(table);
    // El plan borra exactamente lo seleccionado, de las hijas a las madres.
    expect([...selection.plan.deleteOrder].sort()).toEqual(selection.tables);
  });
});

describe('alcance de una selección', () => {
  it('borrar financiero no toca los comprobantes, el catálogo ni los contactos', () => {
    const selection = resolve(['financiero']);
    expect(selection.categories).toEqual(['financiero']);
    expect(selection.dragged).toEqual([]);
    expect(selection.tables).toContain('JournalEntry');
    expect(selection.tables).not.toContain('SalesDocument');
    expect(selection.tables).not.toContain('Account');
    expect(selection.tables).not.toContain('BankAccount');
  });

  it('borrar clientes y proveedores arrastra lo que cuelga de ellos', () => {
    const selection = resolve(['contactos']);
    expect(selection.requested).toEqual(['contactos']);
    expect(selection.tables).toEqual(expect.arrayContaining(['Contact', 'SalesDocument', 'SalesDocumentItem', 'Payment', 'PurchaseDocument', 'FeeDocument']));
    expect(selection.draggedCategories).toEqual(expect.arrayContaining(['comprobantes', 'financiero']));
    expect(selection.dragged).toContain('SalesDocument');
    expect(selection.dragged).not.toContain('Contact');
    // Lo que arrastra se borra antes que lo que lo referencia.
    const order = selection.plan.deleteOrder;
    expect(order.indexOf('SalesDocument')).toBeLessThan(order.indexOf('Contact'));
    expect(order.indexOf('Payment')).toBeLessThan(order.indexOf('Contact'));
  });

  it('borrar el catálogo arrastra el inventario, que no tiene sentido sin productos', () => {
    const selection = resolve(['catalogo']);
    expect(selection.draggedCategories).toContain('inventario');
    expect(selection.tables).toEqual(expect.arrayContaining(['Product', 'Stock', 'InventoryMovement']));
  });

  it('pedir una categoría y la que arrastraría no la duplica ni la marca como arrastrada', () => {
    const selection = resolve(['contactos', 'comprobantes', 'financiero']);
    expect(selection.draggedCategories).not.toContain('comprobantes');
    expect(selection.draggedCategories).not.toContain('financiero');
    expect(selection.requested).toEqual(['comprobantes', 'financiero', 'contactos']);
  });

  it('el resultado es determinista aunque cambie el orden de lo pedido', () => {
    expect(resolve(['socios', 'mensajes']).tables).toEqual(resolve(['mensajes', 'socios', 'socios']).tables);
  });

  it('no deja a una tabla conservada bloqueando el borrado: los comprobantes salen sin arrastrar cajas ni bodegas', () => {
    const selection = resolve(['comprobantes']);
    expect(selection.tables).not.toContain('Warehouse');
    expect(selection.tables).not.toContain('CashShift');
  });
});

describe('selecciones inválidas', () => {
  it('rechaza una selección vacía y una categoría desconocida', () => {
    expect(() => resolve([])).toThrow(CategoryPlanError);
    expect(() => resolve(['no-existe'])).toThrow(/desconocida/);
  });

  it('rechaza lo que arrastraría una tabla protegida, sin borrar nada', () => {
    // Una llave que obliga: una tabla protegida (Warehouse) depende de Contact. Hoy no pasa en el esquema real;
    // si algún día pasa, la selección entera se niega en vez de borrar de más.
    const extra: ForeignKey = { name: 'Warehouse_Contact_fkey', child: 'Warehouse', parent: 'Contact', columns: ['contactId'], onDelete: 'r', nullable: false };
    expect(() => resolveCategorySelection({ requested: ['contactos'], tenantTables, foreignKeys: [...foreignKeys, extra] })).toThrow(/protegida/);
  });

  it('rechaza lo que arrastraría una tabla que no pertenece a ninguna categoría', () => {
    const extra: ForeignKey = { name: 'NewThing_Contact_fkey', child: 'NewThing', parent: 'Contact', columns: ['contactId'], onDelete: 'c', nullable: false };
    expect(() => resolveCategorySelection({ requested: ['contactos'], tenantTables: [...tenantTables, 'NewThing'], foreignKeys: [...foreignKeys, extra] })).toThrow(/no pertenece a ninguna categoría/);
  });
});

describe('resumen por categoría', () => {
  it('agrupa las filas por categoría, marca lo arrastrado y omite lo vacío', () => {
    const selection = resolve(['contactos']);
    const summary = summarizeByCategory(selection, { Contact: 10, SalesDocument: 40, SalesDocumentItem: 120, Payment: 5 });
    const byId = Object.fromEntries(summary.map((entry) => [entry.id, entry]));
    expect(byId.contactos).toMatchObject({ scope: 'requested', rows: 10 });
    expect(byId.comprobantes).toMatchObject({ scope: 'dragged', rows: 160, tables: { SalesDocument: 40, SalesDocumentItem: 120 } });
    expect(byId.financiero).toMatchObject({ scope: 'dragged', rows: 5 });
    // Una categoría arrastrada sin filas no asusta a nadie: no aparece.
    expect(byId.crm).toBeUndefined();
  });

  it('una categoría pedida aparece aunque no tenga filas (la persona la eligió)', () => {
    const summary = summarizeByCategory(resolve(['mensajes']), {});
    expect(summary).toEqual([expect.objectContaining({ id: 'mensajes', scope: 'requested', rows: 0 })]);
  });
});
