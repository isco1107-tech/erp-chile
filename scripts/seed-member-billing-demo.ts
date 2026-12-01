/**
 * Demo de «Socios y Cobros»: un club deportivo ficticio con SOLO ese módulo
 * encendido y un único usuario con acceso a él (rol Contador).
 *
 * Un usuario no puede ver módulos sin empresa (los módulos se activan por
 * empresa), así que la «cuenta demo» es esta empresa ficticia de un usuario.
 * Trae grupos, 12 meses de mensualidades con pagos (al día, atrasados y
 * morosos), un plan de cuotas, un cobro único y una persona de baja, para que
 * la lista, la ficha y los reportes se vean con datos.
 *
 * Se corre a mano, DESPUÉS de aplicar las migraciones de Socios y Cobros
 * (`20261201120000_member_billing`, `20261202120000_member_billing_monthly_report` y
 * `20261202120100_member_billing_groups`). La `DATABASE_URL` del `.env` es la de
 * producción: simula por defecto y solo escribe con `--commit`. Crea la
 * empresa una sola vez (si el RUT existe, aborta).
 *
 * Los recordatorios por correo quedan APAGADOS: las personas de la demo tienen
 * correos @example.com que rebotarían. Para probarlos, anota una persona con tu
 * correo y enciéndelos en «Recordatorios».
 *
 * Uso:
 *   npx tsx --conditions=react-server scripts/seed-member-billing-demo.ts --email demo@tudominio.cl            (simulación)
 *   npx tsx --conditions=react-server scripts/seed-member-billing-demo.ts --email demo@tudominio.cl --commit   (crea y muestra la contraseña UNA vez)
 *   … --rut 76.543.210-3   (otra empresa demo si ya existe una con el RUT por defecto)
 *
 * (`--conditions=react-server` permite importar servicios marcados `server-only`, como el mailer.)
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { DEFAULT_FEATURES } from '../src/lib/auth/modules';
import { cleanRut, formatRut, validateRut } from '../src/lib/chile/rut';
import { addMonthsKeepingDay, diffDays, dueDateToIso, todayIso } from '../src/lib/member-billing/calc';
import {
  createCharges,
  createGroup,
  createPerson,
  createSubscription,
  registerPayment,
  saveSettings,
  setPersonActive,
} from '../src/modules/member-billing/services/member-billing.service';
import { PAYMENT_METHODS } from '../src/modules/member-billing/schema';
import { assertScriptCanRun } from './lib/guard-production';

assertScriptCanRun('seed-member-billing-demo');

/** RUT por defecto de la empresa demo; `--rut` usa otro (p. ej. si ya existe una demo con este). */
const DEFAULT_COMPANY_RUT = '76.123.987-2';
const COMPANY_NAME = 'Club Deportivo Los Aromos (Demo)';

/** Cómo paga cada persona: al día, a veces tarde, dejó de pagar N meses, o adelanta. */
type Habit = 'ON_TIME' | 'LATE' | { stoppedMonths: number } | 'PREPAYS';

interface DemoPerson {
  name: string;
  rut?: string;
  group: 'Escuela Sub-10' | 'Escuela Sub-14' | 'Adultos';
  email?: string;
  phone?: string;
  /** Meses atrás de su primera mensualidad (11 = hace casi un año). */
  since: number;
  habit: Habit;
}

const FEE: Record<DemoPerson['group'], number> = { 'Escuela Sub-10': 28_000, 'Escuela Sub-14': 32_000, Adultos: 38_000 };

const PEOPLE: DemoPerson[] = [
  { name: 'Agustina Rojas', rut: '21.456.789-K', group: 'Escuela Sub-10', since: 11, habit: 'ON_TIME' },
  { name: 'Benjamín Fuentes', group: 'Escuela Sub-10', since: 11, habit: 'ON_TIME' },
  { name: 'Catalina Muñoz', group: 'Escuela Sub-10', since: 9, habit: 'LATE' },
  { name: 'Diego Contreras', group: 'Escuela Sub-10', since: 11, habit: { stoppedMonths: 3 } },
  { name: 'Emilia Vargas', group: 'Escuela Sub-10', since: 6, habit: 'ON_TIME' },
  { name: 'Felipe Araya', group: 'Escuela Sub-10', since: 4, habit: 'PREPAYS' },
  { name: 'Isidora Castro', group: 'Escuela Sub-10', since: 2, habit: { stoppedMonths: 1 } },
  { name: 'Joaquín Tapia', group: 'Escuela Sub-14', since: 11, habit: 'ON_TIME' },
  { name: 'Josefa Reyes', group: 'Escuela Sub-14', since: 11, habit: 'LATE' },
  { name: 'Lucas Soto', group: 'Escuela Sub-14', since: 10, habit: 'ON_TIME' },
  { name: 'Martina Silva', group: 'Escuela Sub-14', since: 8, habit: { stoppedMonths: 2 } },
  { name: 'Matías Pizarro', group: 'Escuela Sub-14', since: 11, habit: 'ON_TIME' },
  { name: 'Sofía Espinoza', group: 'Escuela Sub-14', since: 5, habit: 'LATE' },
  { name: 'Tomás Navarro', group: 'Escuela Sub-14', since: 3, habit: 'ON_TIME' },
  { name: 'Valentina Herrera', group: 'Escuela Sub-14', since: 11, habit: { stoppedMonths: 4 } },
  { name: 'Andrés Morales', rut: '15.234.567-4', group: 'Adultos', since: 11, habit: 'ON_TIME' },
  { name: 'Camila Guzmán', group: 'Adultos', since: 11, habit: 'PREPAYS' },
  { name: 'Cristián Lagos', group: 'Adultos', since: 9, habit: 'LATE' },
  { name: 'Daniela Bravo', group: 'Adultos', since: 7, habit: 'ON_TIME' },
  { name: 'Francisco Vega', group: 'Adultos', since: 11, habit: { stoppedMonths: 2 } },
  { name: 'Javiera Peña', group: 'Adultos', since: 6, habit: 'ON_TIME' },
  { name: 'Nicolás Carrasco', group: 'Adultos', since: 11, habit: 'ON_TIME' },
  { name: 'Paula Saavedra', group: 'Adultos', since: 4, habit: 'LATE', phone: '+56 9 8765 4321' },
  { name: 'Rodrigo Cáceres', group: 'Adultos', since: 1, habit: 'ON_TIME' },
];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Correo ficticio a partir del nombre: «agustina.rojas@example.com». */
const fakeEmail = (name: string) =>
  `${name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '.')}@example.com`;

/** Desfase determinista (sin azar): el mismo demo cada vez. */
const jitter = (seed: number, min: number, max: number) => min + (((seed * 7919) % 97) % (max - min + 1));
const addDays = (iso: string, days: number) => dueDateToIso(new Date(Date.parse(`${iso}T00:00:00.000Z`) + days * 86_400_000));

async function main() {
  const email = arg('email')?.trim().toLowerCase();
  const rutArg = arg('rut');
  if (rutArg && !validateRut(rutArg)) {
    console.error(`RUT inválido: ${rutArg}`);
    process.exit(1);
  }
  const COMPANY_RUT = rutArg ? formatRut(rutArg) : DEFAULT_COMPANY_RUT;
  const commit = process.argv.includes('--commit');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Falta --email con un correo válido para la cuenta demo.');
    process.exit(1);
  }
  if (await prisma.company.findUnique({ where: { rut: COMPANY_RUT }, select: { id: true } })) {
    console.error(`Ya existe la empresa demo (RUT ${COMPANY_RUT}). No se crea nada.`);
    process.exit(1);
  }
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    console.error(`El correo ${email} ya tiene una cuenta. Usa otro.`);
    process.exit(1);
  }
  if (!commit) {
    console.log(`SIMULACIÓN: crearía la empresa "${COMPANY_NAME}" (solo Socios y Cobros), el usuario ${email} y ${PEOPLE.length + 3} personas de ejemplo con 12 meses de cobros. Agrega --commit para ejecutarlo.`);
    return;
  }

  const password = randomBytes(9).toString('base64url');
  const company = await prisma.company.create({
    data: {
      rut: COMPANY_RUT,
      businessName: COMPANY_NAME,
      planName: 'Demo',
      maxUsers: 1,
      features: { create: { ...DEFAULT_FEATURES, hasMemberBilling: true } },
      settings: { create: {} },
      users: { create: { email, name: 'Cuenta Demo', role: 'ACCOUNTANT', passwordHash: await bcrypt.hash(password, 12) } },
    },
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const companyId = company.id;
  const today = todayIso();
  const thisMonth5 = `${today.slice(0, 7)}-05`;

  await saveSettings(companyId, {
    remindersEnabled: false,
    daysBefore: 3,
    remindOnDueDay: true,
    overdueEveryDays: 7,
    overdueMaxReminders: 4,
    monthlyReportEnabled: true,
    paymentInstructions: `Transferencia a Club Deportivo Los Aromos (Demo)\nBanco Ejemplo, cuenta corriente 00-000-00000-0\nRUT ${COMPANY_RUT} · tesoreria@example.com`,
  });

  // Datos de ejemplo por los mismos servicios que usa la pantalla (nunca filas a mano).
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
      email: p.email ?? fakeEmail(p.name),
      phone: p.phone,
      notes: undefined,
      remindersEnabled: true,
      groupId: groupIds.get(p.group) ?? null,
    });
    const firstDue = addMonthsKeepingDay(thisMonth5, -p.since, 5);
    await createSubscription(companyId, person.id, { concept: 'Mensualidad', amount: FEE[p.group], firstDueDate: firstDue });
    // Anotada cuando empezó a pagar (solo para que «anotadas en el mes» se vea realista).
    await prisma.billingPerson.updateMany({ where: { id: person.id, companyId }, data: { createdAt: new Date(`${addDays(firstDue, -10)}T15:00:00.000Z`) } });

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
      if (diffDays(paidOn, today) < 0) continue;
      const method = PAYMENT_METHODS[(i + k) % 3 === 0 ? 1 : (i + k) % 3 === 1 ? 0 : 2]!;
      await registerPayment(companyId, user.id, c.id, { amount: c.amount, method, paidOn, note: undefined });
      payments++;
    }
  }

  // Un plan de cuotas a medio pagar, un cobro único y una persona sin correo.
  const matricula = await createPerson(companyId, { name: 'Renata Olivares', rut: undefined, email: fakeEmail('Renata Olivares'), phone: undefined, notes: 'Ingresó en septiembre', remindersEnabled: true, groupId: groupIds.get('Escuela Sub-14') ?? null });
  await createCharges(companyId, matricula.id, { kind: 'INSTALLMENTS', concept: 'Matrícula anual', totalAmount: 180_000, count: 6, firstDueDate: addMonthsKeepingDay(thisMonth5, -2, 10) });
  await createSubscription(companyId, matricula.id, { concept: 'Mensualidad', amount: FEE['Escuela Sub-14'], firstDueDate: addMonthsKeepingDay(thisMonth5, -2, 5) });
  const renataCharges = await prisma.billingCharge.findMany({ where: { companyId, personId: matricula.id }, orderBy: { dueDate: 'asc' } });
  for (const c of renataCharges.filter((c) => dueDateToIso(c.dueDate) <= addDays(today, -20))) {
    await registerPayment(companyId, user.id, c.id, { amount: c.amount, method: 'TRANSFERENCIA', paidOn: dueDateToIso(c.dueDate), note: undefined });
    payments++;
  }

  const torneo = await createPerson(companyId, { name: 'Sebastián Ortiz', rut: undefined, email: undefined, phone: '+56 9 5555 0101', notes: 'Sin correo: no recibe recordatorios', remindersEnabled: true, groupId: groupIds.get('Adultos') ?? null });
  await createCharges(companyId, torneo.id, { kind: 'ONE', concept: 'Inscripción torneo de verano', amount: 25_000, dueDate: addDays(today, 10) });
  await createSubscription(companyId, torneo.id, { concept: 'Mensualidad', amount: FEE.Adultos, firstDueDate: addMonthsKeepingDay(thisMonth5, 0, 5) });

  const baja = await createPerson(companyId, { name: 'Ignacio Riquelme', rut: undefined, email: fakeEmail('Ignacio Riquelme'), phone: undefined, notes: 'Se retiró en agosto', remindersEnabled: true, groupId: groupIds.get('Adultos') ?? null });
  await createSubscription(companyId, baja.id, { concept: 'Mensualidad', amount: FEE.Adultos, firstDueDate: addMonthsKeepingDay(thisMonth5, -9, 5), endsOn: addMonthsKeepingDay(thisMonth5, -4, 5) });
  const bajaCharges = await prisma.billingCharge.findMany({ where: { companyId, personId: baja.id }, orderBy: { dueDate: 'asc' } });
  for (const c of bajaCharges.slice(0, -1)) {
    await registerPayment(companyId, user.id, c.id, { amount: c.amount, method: 'EFECTIVO', paidOn: dueDateToIso(c.dueDate), note: undefined });
    payments++;
  }
  await setPersonActive(companyId, baja.id, false);

  console.log(
    `\nDemo creada (${PEOPLE.length + 3} personas, 3 grupos, ${payments} pagos).\n  Empresa:     ${COMPANY_NAME} (${COMPANY_RUT})\n  Usuario:     ${email}\n  Contraseña:  ${password}\n  Ruta:        /dashboard/member-billing\n\nGuarda la contraseña: no se vuelve a mostrar. Los recordatorios por correo quedaron apagados.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
