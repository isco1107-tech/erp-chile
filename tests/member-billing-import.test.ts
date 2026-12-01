import { normalizeKey, parseClpAmount, parseSheetDate, planImport, type ExistingPeople } from '@/lib/member-billing/import';

const empty = (): ExistingPeople => ({ rutCleans: new Set(), emails: new Set(), bareNames: new Set(), groups: new Map() });

describe('Socios y Cobros — importar: montos y fechas', () => {
  it('lee montos en pesos como se escriben en Chile', () => {
    expect(parseClpAmount('35000')).toBe(35000);
    expect(parseClpAmount('35.000')).toBe(35000);
    expect(parseClpAmount('$ 1.250.000')).toBe(1250000);
    expect(parseClpAmount('35,000')).toBe(35000);
    expect(parseClpAmount('35000.0')).toBe(35000);
  });

  it('rechaza decimales, texto y montos que no caben', () => {
    expect(parseClpAmount('35000,5')).toBe('invalid');
    expect(parseClpAmount('35.5')).toBe('invalid');
    expect(parseClpAmount('treinta mil')).toBe('invalid');
    expect(parseClpAmount('99999999999')).toBe('invalid');
  });

  it('lee fechas de Excel, chilenas y números de serie', () => {
    expect(parseSheetDate('2027-01-05')).toBe('2027-01-05');
    expect(parseSheetDate('05-01-2027')).toBe('2027-01-05');
    expect(parseSheetDate('5/1/2027')).toBe('2027-01-05');
    expect(parseSheetDate('46392')).toBe('2027-01-05');
  });

  it('rechaza fechas que no existen o ambiguas', () => {
    expect(parseSheetDate('31-02-2027')).toBe('invalid');
    expect(parseSheetDate('05-01-27')).toBe('invalid');
    expect(parseSheetDate('mañana')).toBe('invalid');
  });

  it('normaliza tildes, mayúsculas y espacios para comparar', () => {
    expect(normalizeKey('  Categoría   SUB-12 ')).toBe('categoria sub-12');
  });
});

describe('Socios y Cobros — importar: plan', () => {
  it('crea personas con su mensualidad, grupo nuevo y deuda anterior', () => {
    const plan = planImport(
      [
        { name: 'Ana Pérez', rut: '12345678-5', email: 'ANA@example.com', group: 'Sub-12', monthly: '35.000', firstDue: '05-01-2027', previousDebt: '$70.000' },
        { name: 'Bruno Soto', group: 'sub-12' },
      ],
      empty(),
    );
    expect(plan.toCreate).toBe(2);
    expect(plan.errors).toBe(0);
    expect(plan.newGroups).toEqual(['Sub-12']);
    expect(plan.subscriptions).toBe(1);
    expect(plan.debts).toBe(1);
    expect(plan.debtTotal).toBe(70000);
    const ana = plan.rows[0]!;
    expect(ana).toMatchObject({ row: 2, status: 'OK' });
    expect(ana.person).toMatchObject({
      rut: { rut: '12.345.678-5', rutClean: '123456785' },
      email: 'ana@example.com',
      groupName: 'Sub-12',
      subscription: { concept: 'Mensualidad', amount: 35000, firstDueIso: '2027-01-05' },
      previousDebt: 70000,
    });
    // Mismo grupo con otra grafía: se usa la primera.
    expect(plan.rows[1]!.person?.groupName).toBe('Sub-12');
    expect(plan.rows[1]!.messages).toContain('Sin RUT ni correo: se reconoce solo por el nombre');
  });

  it('usa el grupo existente aunque el archivo lo escriba distinto', () => {
    const existing = empty();
    existing.groups.set('sede nunoa', 'Sede Ñuñoa');
    const plan = planImport([{ name: 'Carla Díaz', group: 'SEDE ÑUÑOA' }], existing);
    expect(plan.newGroups).toEqual([]);
    expect(plan.rows[0]!.person?.groupName).toBe('Sede Ñuñoa');
  });

  it('marca errores por fila sin frenar las demás', () => {
    const plan = planImport(
      [
        { name: 'X' },
        { name: 'Diego', rut: '11.111.111-2' },
        { name: 'Elena', email: 'no-es-correo' },
        { name: 'Felipe', monthly: '30000' },
        { name: 'Gabriela', monthly: '30000,5', firstDue: '05-01-2027' },
        { name: 'Hugo', rut: '11.111.111-1' },
      ],
      empty(),
    );
    expect(plan.rows.map((r) => r.status)).toEqual(['ERROR', 'ERROR', 'ERROR', 'ERROR', 'ERROR', 'OK']);
    expect(plan.rows[0]!.messages).toContain('Falta el nombre');
    expect(plan.rows[1]!.messages[0]).toMatch(/RUT inválido/);
    expect(plan.rows[3]!.messages).toContain('Falta el primer vencimiento de la mensualidad');
    expect(plan.rows[4]!.messages[0]).toMatch(/Mensualidad inválida/);
    expect(plan.toCreate).toBe(1);
  });

  it('importar dos veces el mismo archivo no duplica a nadie', () => {
    const existing = empty();
    existing.rutCleans.add('123456785');
    existing.emails.add('bruno@example.com');
    existing.bareNames.add('carla diaz');
    const plan = planImport(
      [
        { name: 'Ana Pérez', rut: '12.345.678-5' },
        { name: 'Bruno Soto', email: 'Bruno@Example.com' },
        { name: 'Carla  Díaz' },
        { name: 'Carla Díaz', email: 'carla@example.com' },
      ],
      existing,
    );
    expect(plan.rows.map((r) => r.status)).toEqual(['SKIP', 'SKIP', 'SKIP', 'OK']);
    expect(plan.skipped).toBe(3);
  });

  it('la misma persona dos veces en el archivo es error en la segunda', () => {
    const plan = planImport(
      [
        { name: 'Ana Pérez', rut: '12.345.678-5' },
        { name: 'Ana P.', rut: '123456785' },
        { name: 'Iván', email: 'ivan@example.com' },
        { name: 'Iván R.', email: 'IVAN@example.com' },
      ],
      empty(),
    );
    expect(plan.rows.map((r) => r.status)).toEqual(['OK', 'ERROR', 'OK', 'ERROR']);
    expect(plan.rows[1]!.messages).toEqual(['Repetida: es la misma persona de la fila 2']);
    expect(plan.rows[3]!.messages).toEqual(['Repetida: es la misma persona de la fila 4']);
  });
});
