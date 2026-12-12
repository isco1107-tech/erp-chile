import { CLP_DENOMINATIONS, MAX_PIECES_PER_DENOMINATION, parsePieceCount, sumDenominations } from '@/lib/pos/cash';
import { MAX_DISPLAY_LINES, cartMessage, parseDisplayMessage } from '@/lib/pos/customer-display';
import { MAX_QUICK_PRODUCTS, parseQuickProducts, pickQuickProducts, serializeQuickProducts, toggleQuickProduct } from '@/lib/pos/quick-products';
import { POS_SHORTCUTS } from '@/components/pos/ShortcutsDialog';
import fs from 'node:fs';
import path from 'node:path';

describe('arqueo por billetes y monedas', () => {
  it('suma piezas por valor', () => {
    expect(sumDenominations({ 20000: 2, 10000: 1, 1000: 3, 100: 7, 10: 5 })).toBe(53_750);
    expect(sumDenominations({})).toBe(0);
  });

  it('ignora valores fuera de la lista y cantidades inválidas en vez de inflar el total', () => {
    expect(sumDenominations({ 3000: 5, 1000: -2, 500: 1.5, 100: MAX_PIECES_PER_DENOMINATION + 1, 50: 2 })).toBe(100);
  });

  it('no pide monedas de $1 ni $5 y va de mayor a menor', () => {
    expect(CLP_DENOMINATIONS).not.toContain(1);
    expect(CLP_DENOMINATIONS).not.toContain(5);
    expect([...CLP_DENOMINATIONS].sort((a, b) => b - a)).toEqual([...CLP_DENOMINATIONS]);
  });

  it('lee la cantidad de piezas: vacío es 0, solo dígitos y con tope', () => {
    expect(parsePieceCount('')).toBe(0);
    expect(parsePieceCount(' 12 ')).toBe(12);
    expect(parsePieceCount('1,5')).toBeNull();
    expect(parsePieceCount('-3')).toBeNull();
    expect(parsePieceCount('100000')).toBeNull();
  });
});

describe('pantalla del cliente', () => {
  const line = { name: 'Pan', quantity: '1', total: '$1.000' };

  it('sin productos queda en bienvenida', () => {
    expect(cartMessage({ companyName: 'Almacén', lines: [], units: '0 unidades', total: '$0' })).toEqual({ kind: 'idle', companyName: 'Almacén' });
  });

  it('con muchos productos muestra los últimos y cuenta los ocultos', () => {
    const lines = Array.from({ length: MAX_DISPLAY_LINES + 5 }, (_, i) => ({ ...line, name: `P${i}` }));
    const message = cartMessage({ companyName: 'A', lines, units: 'x', total: '$1' });
    expect(message.kind).toBe('cart');
    if (message.kind !== 'cart') return;
    expect(message.lines).toHaveLength(MAX_DISPLAY_LINES);
    expect(message.hiddenLines).toBe(5);
    expect(message.lines.at(-1)?.name).toBe(`P${MAX_DISPLAY_LINES + 4}`);
  });

  it('valida lo que llega por el canal y descarta lo que no tiene forma', () => {
    expect(parseDisplayMessage({ kind: 'hello' })).toEqual({ kind: 'hello' });
    expect(parseDisplayMessage({ kind: 'done', companyName: 'A', total: '$1', received: null, change: null, provisional: false })?.kind).toBe('done');
    expect(parseDisplayMessage({ kind: 'cart', companyName: 'A' })).toBeNull();
    expect(parseDisplayMessage('hola')).toBeNull();
    expect(parseDisplayMessage({ kind: 'otro' })).toBeNull();
  });

  it('el mensaje no tiene campos de RUT, fiado ni puntos', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src/lib/pos/customer-display.ts'), 'utf8');
    const schemaPart = source.slice(source.indexOf('const lineSchema'), source.indexOf('export type CustomerDisplayLine'));
    expect(schemaPart).not.toMatch(/rut|fiado|points|puntos/i);
  });
});

describe('productos rápidos', () => {
  it('agrega, quita y respeta el tope', () => {
    let ids: string[] = [];
    for (let i = 0; i < MAX_QUICK_PRODUCTS; i += 1) {
      const result = toggleQuickProduct(ids, `p${i}`);
      expect(result.added).toBe(true);
      ids = result.ids;
    }
    const full = toggleQuickProduct(ids, 'extra');
    expect(full.error).toBeDefined();
    expect(full.ids).toHaveLength(MAX_QUICK_PRODUCTS);
    const removed = toggleQuickProduct(ids, 'p0');
    expect(removed.added).toBe(false);
    expect(removed.ids).not.toContain('p0');
  });

  it('lee lo guardado con tolerancia y sin duplicados', () => {
    expect(parseQuickProducts(null)).toEqual([]);
    expect(parseQuickProducts('no-json')).toEqual([]);
    expect(parseQuickProducts('{"a":1}')).toEqual([]);
    expect(parseQuickProducts(JSON.stringify(['a', 'a', 3, 'b', 'mal id con espacios']))).toEqual(['a', 'b']);
    expect(parseQuickProducts(serializeQuickProducts(['x', 'y']))).toEqual(['x', 'y']);
  });

  it('solo muestra los que existen en el catálogo, en el orden fijado', () => {
    const products = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(pickQuickProducts(['c', 'gone', 'a'], products)).toEqual([{ id: 'c' }, { id: 'a' }]);
  });
});

describe('atajos del POS', () => {
  it('la ayuda lista los atajos que la caja realmente escucha', () => {
    const terminal = fs.readFileSync(path.join(__dirname, '..', 'src/components/pos/PosTerminal.tsx'), 'utf8');
    const actions = terminal.match(/latestActions\.current = \{([^}]+(?:\}[^}]*)*?)\};/)?.[1] ?? '';
    for (const key of ['F1', 'F3', 'F4', 'F6', 'F7', 'F8', 'F9']) {
      expect(actions).toContain(`${key}:`);
      expect(POS_SHORTCUTS.some((item) => item.keys.startsWith(key))).toBe(true);
    }
  });
});
