import type ExcelJS from 'exceljs';
import { currencyDecimals, type CurrencyCode } from './codes';
import { minorFactor } from './minor';

/** Formato de número de Excel para dinero en la moneda base: `#,##0` en pesos, `#,##0.00` en dólares. */
export function moneyNumFmt(base: CurrencyCode, extraDecimals = 0): string {
  const decimals = currencyDecimals(base) + extraDecimals;
  return decimals > 0 ? `#,##0.${'0'.repeat(decimals)}` : '#,##0';
}

/**
 * Deja las columnas de dinero de una hoja en la unidad MAYOR de la moneda base.
 * Lo guardado está en la unidad menor (pesos, centavos…): en Excel una persona
 * espera ver 12,34 y no 1234. En pesos no cambia nada. Se llama DESPUÉS de
 * agregar las filas; las celdas que no son números (fórmulas, texto, vacías)
 * no se tocan.
 */
export function applyMoneyColumns(sheet: ExcelJS.Worksheet, columns: ReadonlyArray<string | number>, base: CurrencyCode, extraDecimals = 0): void {
  const factor = minorFactor(base);
  const fmt = moneyNumFmt(base, extraDecimals);
  for (const key of columns) {
    const column = sheet.getColumn(key);
    if (factor !== 1) {
      for (let row = 2; row <= sheet.rowCount; row++) {
        const cell = sheet.getCell(row, column.number);
        if (typeof cell.value === 'number') cell.value = cell.value / factor;
      }
    }
    column.numFmt = fmt;
  }
}
