import { prisma } from '../../src/lib/prisma';
import { cleanRut, formatRut } from '../../src/lib/chile/rut';
import { addMonthsKeepingDay, dueDateToIso, todayIso } from '../../src/lib/member-billing/calc';
import { PAYMENT_METHODS } from '../../src/modules/member-billing/schema';
import { createCharges, createGroup, createPerson, createSubscription, registerPayment, saveSettings } from '../../src/modules/member-billing/services/member-billing.service';
import type { DemoContext } from './context';

type Habit = 'ON_TIME' | 'LATE' | 'PREPAYS' | { stoppedMonths: number };
type Group = 'Escuela Sub-10' | 'Escuela Sub-14' | 'Adultos';

const FEE: Record<Group, number> = { 'Escuela Sub-10': 28_000, 'Escuela Sub-14': 32_000, Adultos: 38_000 };

const PEOPLE: { name: string; rut?: string; group: Group; since: number; habit: Habit }[] = [
  { name: 'Agustina Rojas', rut: '21.456.789-K', group: 'Escuela Sub-10', since: 8, habit: 'ON_TIME' },
  { name: 'Benjamín Fuentes', group: 'Escuela Sub-10', since: 8, habit: 'ON_TIME' },
  { name: 'Catalina Muñoz', group: 'Escuela Sub-10', since: 7, habit: 'LATE' },
  { name: 'Diego Contreras', group: 'Escuela Sub-10', since: 8, habit: { stoppedMonths: 3 } },
  { name: 'Emilia Vargas', group: 'Escuela Sub-10', since: 5, habit: 'ON_TIME' },
  { name: 'Felipe Araya', group: 'Escuela Sub-10', since: 4, habit: 'PREPAYS' },
  { name: 'Joaquín Tapia', group: 'Escuela Sub-14', since: 8, habit: 'ON_TIME' },
  { name: 'Josefa Reyes', group: 'Escuela Sub-14', since: 8, habit: 'LATE' },
  { name: 'Martina Silva', group: 'Escuela Sub-14', since: 8, habit: { stoppedMonths: 2 } },
  { name: 'Matías Pizarro', group: 'Escuela Sub-14', since: 6, habit: 'ON_TIME' },
  { name: 'Valentina Herrera', group: 'Escuela Sub-14', since: 8, habit: { stoppedMonths: 4 } },
  { name: 'Andrés Morales', rut: '15.234.567-4', group: 'Adultos', since: 8, habit: 'ON_TIME' },
  { name: 'Camila Guzmán', group: 'Adultos', since: 8, habit: 'PREPAYS' },
  { name: 'Cristián Lagos', group: 'Adultos', since: 7, habit: 'LATE' },
  { name: 'Daniela Bravo', group: 'Adultos', since: 6, habit: 'ON_TIME' },
  { name: 'Francisco Vega', group: 'Adultos', since: 8, habit: { stoppedMonths: 2 } },
  { name: 'Javiera Peña', group: 'Adultos', since: 5, habit: 'ON_TIME' },
  { name: 'Paula Saavedra', group: 'Adultos', since: 4, habit: 'LATE' },
];

const fakeEmail = (name: string) =>
  `${name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '.')}@example.com`;
const addDays = (iso: string, days: number) => dueDateToIso(new Date(Date.parse(`${iso}T00:00:00.000Z`) + days * 86_400_000));
const jitter = (seed: number, min: number, max: number) => min + (((seed * 7919) % 97) % (max - min + 1));

/**
 * Personas con mensualidades, cuotas y pagos reales (con los servicios de
 * «Socios y Cobros»). Los recordatorios por correo quedan APAGADOS: los
 * correos son @example.com y rebotarían.
 */
export async function stageMembers(ctx: DemoContext): Promise<void> {
  const { companyId } = ctx;
  if ((await prisma.billingPerson.count({ where: { companyId } })) > 0) {
    console.log('ya cargado');
    return;
  }
  const today = todayIso();
  const thisMonth5 = `${today.slice(0, 7)}-05`;
  await saveSettings(companyId, {
    remindersEnabled: false,
    daysBefore: 3,
    remindOnDueDay: true,
    overdueEveryDays: 7,
    overdueMaxReminders: 4,
    monthlyReportEnabled: true,
    paymentInstructions: 'Transferencia a Empresa Demo Aether SpA\nBanco de Chile, cuenta corriente 00-123-45678-09\nRUT 99.999.999-9 · cobranza@example.com',
  });

  const groupIds = new Map<string, string>();
  for (const [name, description] of [
    ['Escuela Sub-10', 'Niñas y niños de 7 a 10 años, martes y jueves'],
    ['Escuela Sub-14', 'De 11 a 14 años, lunes, miércoles y viernes'],
    ['Adultos', 'Socios adultos, acceso libre a canchas'],
  ] as const) {
    groupIds.set(name, (await createGroup(companyId, { name, description })).id);
  }

  let payments = 0;
  for (const [i, p] of PEOPLE.entries()) {
    const person = await createPerson(companyId, {
      name: p.name,
      rut: p.rut ? { rut: formatRut(p.rut), rutClean: cleanRut(p.rut) } : undefined,
      email: fakeEmail(p.name),
      phone: undefined,
      notes: undefined,
      remindersEnabled: true,
      groupId: groupIds.get(p.group) ?? null,
    });
    const firstDue = addMonthsKeepingDay(thisMonth5, -p.since, 5);
    await createSubscription(companyId, person.id, { concept: 'Mensualidad', amount: FEE[p.group], firstDueDate: firstDue });
    const charges = await prisma.billingCharge.findMany({ where: { companyId, personId: person.id }, orderBy: { dueDate: 'asc' } });
    const due = charges.map((c) => ({ id: c.id, amount: c.amount, dueIso: dueDateToIso(c.dueDate) }));
    const pastOrToday = due.filter((c) => c.dueIso <= today);
    const stopped = typeof p.habit === 'object' ? p.habit.stoppedMonths : 0;
    const toPay = p.habit === 'PREPAYS' ? due : pastOrToday.slice(0, Math.max(0, pastOrToday.length - stopped));
    for (const [k, c] of toPay.entries()) {
      const seed = i * 31 + k;
      const offset = p.habit === 'LATE' && k % 3 !== 0 ? jitter(seed, 8, 24) : p.habit === 'PREPAYS' ? -jitter(seed, 2, 6) : jitter(seed, -3, 2);
      let paidOn = addDays(c.dueIso, offset);
      if (paidOn > today) paidOn = c.dueIso > today ? addDays(today, -1) : today;
      const method = PAYMENT_METHODS[(i + k) % 3 === 0 ? 1 : (i + k) % 3 === 1 ? 0 : 2]!;
      await registerPayment(companyId, ctx.userId, c.id, { amount: c.amount, method, paidOn, note: undefined });
      payments += 1;
    }
  }

  const torneo = await createPerson(companyId, { name: 'Sebastián Ortiz', rut: undefined, email: undefined, phone: '+56 9 5555 0101', notes: 'Sin correo: no recibe recordatorios', remindersEnabled: true, groupId: groupIds.get('Adultos') ?? null });
  await createCharges(companyId, torneo.id, { kind: 'ONE', concept: 'Inscripción torneo de verano', amount: 25_000, dueDate: addDays(today, 10) });
  await createSubscription(companyId, torneo.id, { concept: 'Mensualidad', amount: FEE.Adultos, firstDueDate: addMonthsKeepingDay(thisMonth5, 0, 5) });

  const renata = await createPerson(companyId, { name: 'Renata Olivares', rut: undefined, email: fakeEmail('Renata Olivares'), phone: undefined, notes: 'Ingresó en octubre', remindersEnabled: true, groupId: groupIds.get('Escuela Sub-14') ?? null });
  await createCharges(companyId, renata.id, { kind: 'INSTALLMENTS', concept: 'Matrícula anual', totalAmount: 180_000, count: 6, firstDueDate: addMonthsKeepingDay(thisMonth5, -2, 10) });
  const renataCharges = await prisma.billingCharge.findMany({ where: { companyId, personId: renata.id }, orderBy: { dueDate: 'asc' } });
  for (const c of renataCharges.filter((c) => dueDateToIso(c.dueDate) <= addDays(today, -20))) {
    await registerPayment(companyId, ctx.userId, c.id, { amount: c.amount, method: 'TRANSFERENCIA', paidOn: dueDateToIso(c.dueDate), note: undefined });
    payments += 1;
  }
  console.log(`${PEOPLE.length + 2} personas, 3 grupos, ${payments} pagos`);
}
