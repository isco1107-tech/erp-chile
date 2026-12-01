import ExcelJS from 'exceljs';
import { analyzeImport, buildImportTemplate } from '@/modules/member-billing/services/import.service';
import { buildJournalTemplate } from '@/modules/accounting/services/journal-import.service';
import { readWorkbook } from '@/modules/import/services/parse.service';

async function workbook(build: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  build(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('Importar desde una planilla propia (Excel real)', () => {
  it('detecta el encabezado bajo los títulos, la hoja correcta y las columnas de una planilla de club', async () => {
    const buffer = await workbook((wb) => {
      wb.addWorksheet('Portada').addRow(['Solo una portada']);
      const sheet = wb.addWorksheet('Socios 2026');
      sheet.addRow(['Club Deportivo Los Aromos']);
      sheet.addRow(['Planilla de socios']);
      sheet.addRow([]);
      sheet.addRow(['Nombre y apellido', 'RUT', 'Curso', 'Cuota mensual', 'Vencimiento', 'Saldo pendiente']);
      sheet.addRow(['Ana Pérez', '12.345.678-5', 'Sub-12', 35000, '05-01-2027', 70000]);
      sheet.addRow([]);
      sheet.addRow(['Bruno Soto', '', 'Adultos', 45000, '10-01-2027', '']);
    });
    const a = await analyzeImport({ name: 'planilla.xlsx', buffer }, { sheet: 1 });
    expect(a.sheets.map((s) => s.name)).toEqual(['Portada', 'Socios 2026']);
    expect(a.sheetIndex).toBe(1);
    expect(a.headerRow).toBe(3);
    expect(a.headers).toEqual(['Nombre y apellido', 'RUT', 'Curso', 'Cuota mensual', 'Vencimiento', 'Saldo pendiente']);
    expect(a.suggestedKind).toBe('people');
    expect(a.suggestions.people).toMatchObject({ name: 0, rut: 1, group: 2, monthly: 3, firstDue: 4, previousDebt: 5 });
    expect(a.sample).toHaveLength(2); // la fila vacía del medio no cuenta
  });

  it('sugiere «historial de pagos» cuando la hoja trae fecha y monto de pago y no mensualidad', async () => {
    const buffer = await workbook((wb) => {
      const sheet = wb.addWorksheet('Pagos');
      sheet.addRow(['RUT', 'Fecha de pago', 'Monto pagado', 'Medio de pago']);
      sheet.addRow(['12.345.678-5', '05-01-2027', 35000, 'Transferencia']);
    });
    const a = await analyzeImport({ name: 'pagos.xlsx', buffer });
    expect(a.suggestedKind).toBe('payments');
    expect(a.suggestions.payments).toMatchObject({ rut: 0, paidOn: 1, amount: 2, method: 3 });
  });

  it('la plantilla de Socios y Cobros trae las hojas Personas, Pagos e Instrucciones y se lee de vuelta', async () => {
    const template = await buildImportTemplate();
    const sheets = await readWorkbook({ name: 't.xlsx', buffer: template });
    expect(sheets.map((s) => s.name)).toEqual(['Personas', 'Pagos', 'Instrucciones']);
    const a = await analyzeImport({ name: 't.xlsx', buffer: template });
    expect(a.suggestions.people.name).toBe(0);
    expect(a.suggestions.people.monthly).not.toBeNull();
    const pagos = await analyzeImport({ name: 't.xlsx', buffer: template }, { sheet: 1, kind: 'payments' });
    expect(pagos.suggestions.payments).toMatchObject({ paidOn: 3, amount: 4 });
  });

  it('la plantilla de asientos se lee de vuelta', async () => {
    const sheets = await readWorkbook({ name: 'a.xlsx', buffer: await buildJournalTemplate() });
    expect(sheets[0]!.name).toBe('Asientos');
    expect(sheets[0]!.rows[0]).toContain('Debe');
  });

  it('lee un CSV como una sola hoja', async () => {
    const csv = Buffer.from('Nombre,Correo\nAna,ana@x.cl\n');
    const a = await analyzeImport({ name: 'x.csv', buffer: csv });
    expect(a.sheets).toHaveLength(1);
    expect(a.suggestions.people).toMatchObject({ name: 0, email: 1 });
  });

  it('rechaza un archivo que no es una planilla con un mensaje legible', async () => {
    await expect(analyzeImport({ name: 'x.xlsx', buffer: Buffer.from('no soy un excel') })).rejects.toThrow(/No se pudo leer el archivo/);
  });
});
