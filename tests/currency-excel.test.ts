import ExcelJS from 'exceljs';
import { applyMoneyColumns, moneyNumFmt } from '@/lib/currency/excel';

function sheet() {
  const ws = new ExcelJS.Workbook().addWorksheet('Datos');
  ws.columns = [{ header: 'Texto', key: 'name' }, { header: 'Neto', key: 'net' }, { header: 'Cantidad', key: 'qty' }];
  ws.addRow({ name: 'A', net: 123456, qty: 3 });
  ws.addRow({ name: 'B', net: null, qty: 2 });
  return ws;
}

describe('dinero en Excel según la moneda base', () => {
  it('los formatos usan los decimales de la moneda', () => {
    expect(moneyNumFmt('CLP')).toBe('#,##0');
    expect(moneyNumFmt('USD')).toBe('#,##0.00');
    expect(moneyNumFmt('USD', 2)).toBe('#,##0.0000');
    expect(moneyNumFmt('KWD')).toBe('#,##0.000');
  });

  it('en dólares pasa de centavos a dólares y solo toca las columnas indicadas', () => {
    const ws = sheet();
    applyMoneyColumns(ws, ['net'], 'USD');
    expect(ws.getCell(2, 2).value).toBe(1234.56);
    expect(ws.getCell(3, 2).value).toBeNull();
    expect(ws.getCell(2, 3).value).toBe(3);
    expect(ws.getColumn('net').numFmt).toBe('#,##0.00');
  });

  it('en pesos no cambia ningún valor', () => {
    const ws = sheet();
    applyMoneyColumns(ws, ['net'], 'CLP');
    expect(ws.getCell(2, 2).value).toBe(123456);
    expect(ws.getColumn('net').numFmt).toBe('#,##0');
  });
});
