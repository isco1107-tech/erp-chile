import 'dotenv/config';
import { prisma } from '../src/lib/prisma';
import { isProtected, protectField } from '../src/lib/security/field-crypto';
import { assertScriptCanRun } from './lib/guard-production';

/**
 * Cifra los datos sensibles que quedaron en claro antes de `field-crypto`
 * (hoy: `Candidate.condicionesMedicas`, art. 14 quáter Ley 21.719).
 *
 * Es seguro repetirlo: lo ya cifrado se salta. Las pantallas leen tanto lo
 * cifrado como lo antiguo en claro, así que no hay que correrlo para que el
 * sistema funcione; solo cierra el pendiente de lo histórico.
 *
 * Simulación por defecto (la base local es la MISMA que producción): sin
 * `--commit` solo cuenta. Antes de `--commit` hay que tener configurada la
 * llave del entorno de producción (`PERSONAL_DATA_ENCRYPTION_KEY` o
 * `TOTP_ENCRYPTION_KEY`) y un respaldo: perder la llave pierde el dato.
 *
 * Uso:
 *   npx tsx scripts/encrypt-personal-fields.ts                                (simulación, todas las empresas)
 *   npx tsx scripts/encrypt-personal-fields.ts --company=<companyId>          (simulación, una empresa)
 *   npx tsx scripts/encrypt-personal-fields.ts --company=<companyId> --commit (en firme, una empresa)
 */

const BATCH = 200;

async function main() {
  assertScriptCanRun('scripts/encrypt-personal-fields.ts');
  const args = process.argv.slice(2);
  const commit = args.includes('--commit');
  const companyId = args.find((a) => a.startsWith('--company='))?.split('=')[1];

  let pending = 0;
  let done = 0;
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.candidate.findMany({
      where: { condicionesMedicas: { not: null }, ...(companyId ? { companyId } : {}) },
      select: { id: true, companyId: true, condicionesMedicas: true },
      orderBy: { id: 'asc' },
      take: BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (rows.length === 0) break;
    cursor = rows[rows.length - 1].id;
    for (const row of rows) {
      const value = row.condicionesMedicas;
      if (!value || isProtected(value)) continue;
      pending += 1;
      if (commit) {
        const result = await prisma.candidate.updateMany({
          where: { id: row.id, companyId: row.companyId, condicionesMedicas: value },
          data: { condicionesMedicas: protectField(value) },
        });
        done += result.count;
      }
    }
    if (rows.length < BATCH) break;
  }

  console.log(`[encrypt-personal-fields] Candidatas con condiciones médicas en claro: ${pending}${companyId ? ` (empresa ${companyId})` : ' (todas las empresas)'}`);
  if (commit) console.log(`[encrypt-personal-fields] Cifradas: ${done}`);
  else console.log('[encrypt-personal-fields] Simulación — no se cambió nada. Ejecuta con --commit para aplicar.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
