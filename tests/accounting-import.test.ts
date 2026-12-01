import { buildAccountIndex, planJournalImport, resolveAccount, type AccountRef } from '@/lib/accounting/import';

const acc = (id: string, code: string, name: string, over: Partial<AccountRef> = {}): AccountRef => ({ id, code, name, isPostable: true, isActive: true, ...over });
const index = buildAccountIndex([
  acc('a1', '1101', 'Caja'),
  acc('a2', '1102', 'Banco'),
  acc('a3', '3101', 'Capital'),
  acc('a4', '1', 'Activo', { isPostable: false }),
  acc('a5', '6103', 'Servicios básicos'),
  acc('a6', '6200', 'Inactiva', { isActive: false }),
]);

describe('Contabilidad — importar asientos', () => {
  it('resuelve la cuenta por código, nombre o «código nombre»', () => {
    expect(resolveAccount('1101', index)).toMatchObject({ id: 'a1' });
    expect(resolveAccount('caja', index)).toMatchObject({ id: 'a1' });
    expect(resolveAccount('Servicios Basicos', index)).toMatchObject({ id: 'a5' });
    expect(resolveAccount('1102 - Banco', index)).toMatchObject({ id: 'a2' });
    expect(resolveAccount('1.1.0.2', index)).toMatchObject({ id: 'a2' });
    expect(resolveAccount('9999', index)).toHaveProperty('error');
    expect(resolveAccount('', index)).toHaveProperty('error');
  });

  it('agrupa por comprobante y deja entrar solo los asientos que cuadran', () => {
    const plan = planJournalImport(
      [
        { date: '31-12-2026', voucher: '1', account: '1102', debit: '2.500.000', credit: '', description: 'Saldo inicial' },
        { date: '31-12-2026', voucher: '1', account: '3101', debit: '', credit: '2.500.000' },
        { date: '05-01-2027', voucher: '2', account: '6103', debit: '48000', credit: '' },
        { date: '05-01-2027', voucher: '2', account: '1102', debit: '', credit: '40000' },
      ],
      index,
    );
    expect(plan.entries.map((e) => e.key)).toEqual(['1']);
    expect(plan.entries[0]).toMatchObject({ dateIso: '2026-12-31', description: 'Saldo inicial', totalDebit: 2500000, totalCredit: 2500000 });
    expect(plan.rows.map((r) => r.status)).toEqual(['OK', 'OK', 'ERROR', 'ERROR']);
    expect(plan.rows[2]!.messages.join(' ')).toMatch(/no cuadra/);
    expect(plan.totalDebit).toBe(2500000);
  });

  it('sin columna de comprobante agrupa por día', () => {
    const plan = planJournalImport(
      [
        { date: '05-01-2027', account: 'Caja', debit: '1000' },
        { date: '05-01-2027', account: 'Banco', credit: '1000' },
        { date: '06-01-2027', account: 'Caja', debit: '500' },
        { date: '06-01-2027', account: 'Banco', credit: '500' },
      ],
      index,
    );
    expect(plan.entries.map((e) => e.key)).toEqual(['2027-01-05', '2027-01-06']);
  });

  it('rechaza el asiento ENTERO si una línea tiene error', () => {
    const plan = planJournalImport(
      [
        { date: '05-01-2027', voucher: '7', account: 'Caja', debit: '1000' },
        { date: '05-01-2027', voucher: '7', account: '1', credit: '1000' }, // cuenta agrupadora
      ],
      index,
    );
    expect(plan.entries).toHaveLength(0);
    expect(plan.rows.map((r) => r.status)).toEqual(['ERROR', 'ERROR']);
    expect(plan.rows[0]!.messages.join(' ')).toMatch(/ninguna de sus líneas/);
    expect(plan.rows[1]!.messages.join(' ')).toMatch(/agrupadora/);
  });

  it('valida montos, fechas, líneas en debe y haber a la vez, cuentas inactivas y asientos descuadrados', () => {
    const plan = planJournalImport(
      [
        { date: 'ayer', voucher: 'a', account: 'Caja', debit: '1000' },
        { date: '05-01-2027', voucher: 'b', account: 'Caja', debit: '10,5' },
        { date: '05-01-2027', voucher: 'c', account: 'Caja', debit: '10', credit: '10' },
        { date: '05-01-2027', voucher: 'd', account: 'Caja' },
        { date: '05-01-2027', voucher: 'e', account: '6200', debit: '10' },
        { date: '05-01-2027', voucher: 'f', account: 'Caja', debit: '10' },
      ],
      index,
    );
    expect(plan.rows.every((r) => r.status === 'ERROR')).toBe(true);
    expect(plan.rows[1]!.messages.join(' ')).toMatch(/Debe inválido/);
    expect(plan.rows[4]!.messages.join(' ')).toMatch(/inactiva/);
    expect(plan.rows[5]!.messages.join(' ')).toMatch(/no cuadra/);
  });

  it('exige la misma fecha dentro de un comprobante', () => {
    const plan = planJournalImport(
      [
        { date: '05-01-2027', voucher: '1', account: 'Caja', debit: '10' },
        { date: '06-01-2027', voucher: '1', account: 'Banco', credit: '10' },
      ],
      index,
    );
    expect(plan.rows[1]!.status).toBe('ERROR');
    expect(plan.entries).toHaveLength(0);
  });

  it('omite lo ya importado y conserva los N° de fila reales', () => {
    const plan = planJournalImport(
      [
        { date: '05-01-2027', voucher: '1', account: 'Caja', debit: '10' },
        { date: '05-01-2027', voucher: '1', account: 'Banco', credit: '10' },
      ],
      index,
      { alreadyImported: new Set(['1']), rowNumbers: [8, 12] },
    );
    expect(plan.entries).toHaveLength(0);
    expect(plan.skippedEntries).toBe(1);
    expect(plan.rows.map((r) => [r.row, r.status])).toEqual([[8, 'SKIP'], [12, 'SKIP']]);
  });
});
