import 'dotenv/config';
import { prisma } from '../src/lib/prisma';
import { assertScriptCanRun } from './lib/guard-production';

/**
 * SOLO LECTURA. Informa las cuentas (`User`) cuyo correo coincide con otra si se ignoran
 * mayúsculas y espacios ("Ana@x.cl" y "ana@x.cl"). Mientras exista alguna, la migración
 * `20261203200000_tenant_lifecycle_core` NO crea el índice único `User_email_lower_key`
 * (solo avisa con un NOTICE) y el inicio de sesión resuelve esos correos por coincidencia
 * exacta (`findAccountIdByEmail`).
 *
 * Cómo resolver cada grupo (a mano, con el dueño del proyecto): decidir qué cuenta queda,
 * suspender o reasignar la otra, y dejar todos los correos en minúsculas. Después, volver a
 * aplicar el bloque del índice de esa migración (es idempotente) o crear el índice con:
 *   CREATE UNIQUE INDEX IF NOT EXISTS "User_email_lower_key" ON "User" (lower("email"));
 *
 * Los correos se muestran enmascarados: el informe se puede pegar en un ticket sin exponerlos.
 *
 * Uso: npx tsx scripts/report-duplicate-emails.ts
 */

function mask(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

async function main() {
  assertScriptCanRun('report-duplicate-emails');
  const groups = await prisma.$queryRaw<{ normalized: string; total: bigint }[]>`
    SELECT lower(trim("email")) AS normalized, COUNT(*) AS total
    FROM "User"
    GROUP BY lower(trim("email"))
    HAVING COUNT(*) > 1
    ORDER BY COUNT(*) DESC
  `;
  if (groups.length === 0) {
    console.log('Sin correos duplicados (ignorando mayúsculas): el índice User_email_lower_key se puede crear.');
    return;
  }
  console.log(`${groups.length} correo(s) con más de una cuenta:\n`);
  for (const group of groups) {
    const users = await prisma.user.findMany({
      where: { email: { equals: group.normalized, mode: 'insensitive' } },
      select: { id: true, email: true, isActive: true, companyId: true, role: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    console.log(`• ${mask(group.normalized)} — ${Number(group.total)} cuentas`);
    for (const user of users) {
      console.log(`    ${user.id}  ${mask(user.email)}  empresa=${user.companyId}  rol=${user.role}  ${user.isActive ? 'activa' : 'suspendida'}  creada=${user.createdAt.toISOString().slice(0, 10)}`);
    }
  }
  process.exitCode = 2;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
