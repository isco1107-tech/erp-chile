/**
 * Demo de «Socios y Cobros»: una empresa ficticia mínima con SOLO ese módulo
 * encendido y un único usuario con acceso a él (rol Contador).
 *
 * Un usuario no puede ver módulos sin empresa (los módulos se activan por
 * empresa), así que la «cuenta demo» es esta empresa ficticia de un usuario.
 *
 * Se corre a mano, DESPUÉS de aplicar la migración `20261201120000_member_billing`.
 * La `DATABASE_URL` del `.env` es la de producción: simula por defecto y solo
 * escribe con `--commit`. Crea la empresa una sola vez (si el RUT existe, aborta).
 *
 * Uso:
 *   npx tsx scripts/seed-member-billing-demo.ts --email demo@tudominio.cl            (simulación)
 *   npx tsx scripts/seed-member-billing-demo.ts --email demo@tudominio.cl --commit   (crea y muestra la contraseña UNA vez)
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { DEFAULT_FEATURES } from '../src/lib/auth/modules';
import { todayIso, addMonthsKeepingDay } from '../src/lib/member-billing/calc';
import { createCharges, createPerson, createSubscription, registerPayment } from '../src/modules/member-billing/services/member-billing.service';
import { assertScriptCanRun } from './lib/guard-production';

assertScriptCanRun('seed-member-billing-demo');

const COMPANY_RUT = '76.123.987-2';
const COMPANY_NAME = 'Demo Socios y Cobros';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg('email')?.trim().toLowerCase();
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
    console.log(`SIMULACIÓN: crearía la empresa "${COMPANY_NAME}" (solo Socios y Cobros) y el usuario ${email} con datos de ejemplo. Agrega --commit para ejecutarlo.`);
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

  // Datos de ejemplo por los mismos servicios que usa la pantalla (nunca filas a mano).
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-05`;
  const prev = addMonthsKeepingDay(monthStart, -2, 5);
  const [ana, bruno, carla, diego] = await Promise.all(
    [
      { name: 'Ana Rojas', email: 'ana.demo@example.com' },
      { name: 'Bruno Silva', email: 'bruno.demo@example.com' },
      { name: 'Carla Muñoz', email: 'carla.demo@example.com' },
      { name: 'Diego Pérez', email: undefined },
    ].map((p) => createPerson(company.id, { ...p, rut: undefined, phone: undefined, notes: undefined, remindersEnabled: true })),
  );
  await createSubscription(company.id, ana!.id, { concept: 'Mensualidad', amount: 35000, firstDueDate: prev });
  await createSubscription(company.id, bruno!.id, { concept: 'Mensualidad', amount: 35000, firstDueDate: prev });
  await createCharges(company.id, carla!.id, { kind: 'INSTALLMENTS', concept: 'Matrícula 2027', totalAmount: 240000, count: 6, firstDueDate: monthStart });
  await createCharges(company.id, diego!.id, { kind: 'ONE', concept: 'Arriendo de sala', amount: 80000, dueDate: addMonthsKeepingDay(today, 0, Number(today.slice(8, 10))) });

  // Ana al día: paga sus mensualidades ya generadas. Bruno queda moroso.
  const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const anaCharges = await prisma.billingCharge.findMany({ where: { companyId: company.id, personId: ana!.id }, orderBy: { dueDate: 'asc' } });
  for (const c of anaCharges.filter((c) => c.dueDate.toISOString().slice(0, 10) <= today)) {
    await registerPayment(company.id, user.id, c.id, { amount: c.amount, method: 'TRANSFERENCIA', paidOn: today, note: undefined });
  }

  console.log(`\nDemo creada.\n  Empresa:     ${COMPANY_NAME} (${COMPANY_RUT})\n  Usuario:     ${email}\n  Contraseña:  ${password}\n  Ruta:        /dashboard/member-billing\n\nGuarda la contraseña: no se vuelve a mostrar.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
