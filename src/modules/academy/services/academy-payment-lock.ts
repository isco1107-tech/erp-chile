import type { Prisma } from '@prisma/client';

export async function lockAcademyPaymentStudent(tx: Prisma.TransactionClient, companyId: string, studentId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "AcademyStudent" WHERE "id" = ${studentId} AND "companyId" = ${companyId} FOR UPDATE
  `;
  return rows.length > 0;
}
