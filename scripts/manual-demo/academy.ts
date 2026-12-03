import { prisma } from '../../src/lib/prisma';
import { addDays } from '../../src/lib/academy/calendar';
import { monthKey } from '../../src/lib/academy/billing';
import { attendanceSchema, groupSchema, monthPaymentSchema, sessionSchema, studentSchema } from '../../src/modules/academy/schema';
import { createStudent, saveAttendance, saveGroup, setMonthPaid } from '../../src/modules/academy/services/academy.service';
import { createSessions } from '../../src/modules/academy/services/academy-calendar.service';
import { formatRut } from '../../src/lib/chile/rut';
import { rutDv, seededRandom, type DemoContext } from './context';

const GROUPS = [
  { name: 'Modelaje juvenil', schedule: 'Lunes y miércoles, 16:00 a 17:30', monthlyFee: 35_000, weekdays: [0, 2], start: '16:00', end: '17:30' },
  { name: 'Pasarela infantil', schedule: 'Martes y jueves, 15:00 a 16:00', monthlyFee: 28_000, weekdays: [1, 3], start: '15:00', end: '16:00' },
];

const NAMES = [
  ['Antonella Rivas', 'Modelaje juvenil'], ['Bárbara Soto', 'Modelaje juvenil'], ['Constanza Leiva', 'Modelaje juvenil'], ['Dominga Fuentes', 'Modelaje juvenil'],
  ['Esperanza Núñez', 'Modelaje juvenil'], ['Florencia Araya', 'Modelaje juvenil'], ['Gabriela Pino', 'Modelaje juvenil'], ['Ignacia Torres', 'Modelaje juvenil'],
  ['Amanda Cortés', 'Pasarela infantil'], ['Blanca Orellana', 'Pasarela infantil'], ['Clara Ibáñez', 'Pasarela infantil'], ['Emma Salazar', 'Pasarela infantil'],
  ['Fernanda Gálvez', 'Pasarela infantil'], ['Isabella Mora', 'Pasarela infantil'],
] as const;

/** Grupos, alumnas, calendario del mes con listas pasadas y mensualidades. */
export async function stageAcademy(ctx: DemoContext): Promise<void> {
  const { companyId } = ctx;
  if ((await prisma.academyGroup.count({ where: { companyId } })) > 0) {
    console.log('ya cargado');
    return;
  }
  const rand = seededRandom(7);
  const today = ctx.isoDay(0);
  const month = monthKey(new Date(`${today}T12:00:00Z`));
  const groups = new Map<string, string>();
  for (const g of GROUPS) groups.set(g.name, (await saveGroup(companyId, null, groupSchema.parse({ name: g.name, schedule: g.schedule, monthlyFee: g.monthlyFee }))).id);

  const students: { id: string; group: string }[] = [];
  for (const [i, [fullName, group]] of NAMES.entries()) {
    const body = 24_100_000 + i * 137_251;
    const birthYear = group === 'Pasarela infantil' ? 2016 : 2010;
    const student = await createStudent(
      companyId,
      studentSchema.parse({
        rut: formatRut(`${body}${rutDv(body)}`),
        fullName,
        groupId: groups.get(group),
        birthDate: `${birthYear}-0${1 + (i % 9)}-1${i % 9}`,
        guardianName: `Apoderado de ${fullName.split(' ')[0]}`,
        guardianPhone: `+56 9 6${String(100 + i).padStart(3, '0')} 4421`,
        guardianEmail: `apoderado${i + 1}@example.com`,
        emergencyContactName: `Contacto de ${fullName.split(' ')[0]}`,
        emergencyContactPhone: `+56 9 7${String(200 + i).padStart(3, '0')} 5532`,
        photoConsent: i % 4 !== 0,
        startMonth: addMonths(month, -2),
      })
    );
    students.push({ id: student.id, group });
  }

  // Calendario: clases desde hace 4 semanas, repetidas cada semana.
  const monday = startOfWeekIso(addDays(today, -28));
  for (const g of GROUPS) {
    await createSessions(companyId, sessionSchema.parse({ groupId: groups.get(g.name), date: monday, startTime: g.start, endTime: g.end, location: 'Sala principal', repeat: { weeks: 10, weekdays: g.weekdays } }));
  }

  // Listas de las clases ya pasadas.
  const past = await prisma.academySession.findMany({ where: { companyId, date: { lt: new Date(`${today}T12:00:00Z`) } }, select: { groupId: true, date: true } });
  for (const session of past) {
    const day = session.date.toISOString().slice(0, 10);
    const group = [...groups].find(([, id]) => id === session.groupId)![0];
    const entries = students.filter((s) => s.group === group).map((s) => {
      const roll = rand();
      return { studentId: s.id, status: roll < 0.72 ? ('PRESENT' as const) : roll < 0.82 ? ('LATE' as const) : roll < 0.92 ? ('JUSTIFIED' as const) : ('ABSENT' as const) };
    });
    await saveAttendance(companyId, attendanceSchema.parse({ groupId: session.groupId, date: day, entries }));
  }

  // Mensualidades: casi todas al día; algunas deben el mes en curso o el anterior.
  for (const [i, s] of students.entries()) {
    for (const offset of [-2, -1, 0]) {
      const unpaid = (offset === 0 && i % 3 !== 0) || (offset === -1 && i % 7 === 0);
      if (unpaid) continue;
      await setMonthPaid(companyId, monthPaymentSchema.parse({ studentId: s.id, period: addMonths(month, offset), paid: true }));
    }
  }
  console.log(`${GROUPS.length} grupos, ${students.length} alumnas, ${past.length} listas pasadas`);
}

function addMonths(key: string, offset: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function startOfWeekIso(iso: string): string {
  const weekday = (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(iso, -weekday);
}
