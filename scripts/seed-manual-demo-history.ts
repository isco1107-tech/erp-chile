/**
 * Historial y datos de apoyo para las capturas del Manual de Usuario
 * (`scripts/capture-manual-screenshots.ts`). Se corre DESPUÉS de
 * `seed-manual-demo.ts` y `seed-manual-demo-data.ts`: la empresa de demo trae
 * un solo día de movimiento, y pantallas como «Retail en vivo», «Stock
 * muerto», «Mapa de calor», «Data Science» o «Socios y Cobros» solo muestran
 * algo útil con semanas de historia o con datos propios.
 *
 *   npx tsx --conditions=react-server scripts/seed-manual-demo-history.ts [etapa …]
 *
 * Etapas (por defecto, todas): ventas, merma, lotes, consignacion, socios,
 * academia, tesoreria. Cada una se salta sola si ya corrió.
 *
 * Los datos nacen con los MISMOS servicios que usan las pantallas cuando eso es
 * posible. El historial de ventas es la excepción deliberada: para que haya
 * semanas de movimiento se crean los movimientos de kardex y las boletas y se
 * les pone la fecha de cada día (igual que las pruebas `tests/retail-*-db`),
 * porque ningún servicio emite con fecha pasada. Por eso, igual que sus
 * hermanos, SOLO corre contra una base local (`assertLocalDatabase`).
 */
import 'dotenv/config';
import { prisma } from '../src/lib/prisma';
import { santiagoDateParts, santiagoMidnightUtc } from '../src/lib/chile/timezone';
import { MANUAL_DEMO_ADMIN_EMAIL } from './manual-demo-constants';
import { assertLocalDatabase } from './lib/guard-production';
import { stageSales, stageShrinkage, stageLots } from './manual-demo/inventory-history';
import { stageConsignment } from './manual-demo/consignment';
import { stageMembers } from './manual-demo/members';
import { stageAcademy } from './manual-demo/academy';
import { stageTreasury } from './manual-demo/treasury';
import type { DemoContext } from './manual-demo/context';

const DEMO_COMPANY_RUT = '99.999.999-9';

const STAGES: Record<string, (ctx: DemoContext) => Promise<void>> = {
  ventas: stageSales,
  merma: stageShrinkage,
  lotes: stageLots,
  consignacion: stageConsignment,
  socios: stageMembers,
  academia: stageAcademy,
  tesoreria: stageTreasury,
};

async function main() {
  assertLocalDatabase('scripts/seed-manual-demo-history.ts');
  const company = await prisma.company.findUnique({ where: { rut: DEMO_COMPANY_RUT } });
  const owner = await prisma.user.findUnique({ where: { email: MANUAL_DEMO_ADMIN_EMAIL } });
  if (!company || !owner) throw new Error('Primero corre scripts/seed-manual-demo.ts y seed-manual-demo-data.ts');
  const central = await prisma.warehouse.findFirstOrThrow({ where: { companyId: company.id, code: 'CENTRAL' } });

  const now = new Date();
  const today = santiagoDateParts(now);
  /** Mediodía (Santiago) de hace `daysAgo` días. */
  const at = (daysAgo: number, hour = 12): Date => {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day - daysAgo));
    return new Date(santiagoMidnightUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()).getTime() + hour * 3_600_000);
  };
  /** `YYYY-MM-DD` de hoy ± `offset` días (Santiago). */
  const isoDay = (offset: number): string => new Date(Date.UTC(today.year, today.month - 1, today.day + offset)).toISOString().slice(0, 10);

  const ctx: DemoContext = { companyId: company.id, userId: owner.id, userName: owner.name ?? 'Admin Demo', centralId: central.id, now, at, isoDay };

  const wanted = process.argv.slice(2);
  const names = wanted.length > 0 ? wanted : Object.keys(STAGES);
  for (const name of names) {
    const stage = STAGES[name];
    if (!stage) throw new Error(`Etapa desconocida: ${name} (valen: ${Object.keys(STAGES).join(', ')})`);
    console.log(`── ${name}`);
    await stage(ctx);
  }
  console.log('Historial de demo listo.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
