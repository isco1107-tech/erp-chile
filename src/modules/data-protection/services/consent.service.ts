import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { ConsentGiver, ConsentPurpose } from '@/lib/privacy/consent';
import { DataProtectionError } from './errors';

/**
 * Constancia de consentimientos (arts. 12 y 16 quáter). Se escribe en la misma
 * transacción que el registro que consintió, de modo que no exista un registro
 * sin su constancia ni una constancia de algo que no se guardó.
 */

export interface ConsentInput {
  companyId: string;
  email: string;
  rutClean?: string | null;
  purpose: ConsentPurpose;
  policyVersion: string;
  givenBy: ConsentGiver;
  guardianName?: string | null;
  source: string;
  sourceId?: string | null;
}

export async function recordConsentTx(tx: Prisma.TransactionClient, input: ConsentInput) {
  return tx.consentRecord.create({
    data: {
      companyId: input.companyId,
      subjectEmail: input.email.trim().toLowerCase(),
      subjectRutClean: input.rutClean ?? null,
      purpose: input.purpose,
      policyVersion: input.policyVersion,
      givenBy: input.givenBy,
      guardianName: input.guardianName ?? null,
      source: input.source,
      sourceId: input.sourceId ?? null,
    },
  });
}

/** Retira un consentimiento: la constancia queda, con la fecha y el motivo del retiro. */
export async function revokeConsent(companyId: string, id: string, reason: string): Promise<void> {
  const result = await prisma.consentRecord.updateMany({ where: { id, companyId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason.trim().slice(0, 500) || null } });
  if (result.count === 0) throw new DataProtectionError('El consentimiento no existe o ya estaba retirado');
}

export async function listConsents(companyId: string, email: string) {
  return prisma.consentRecord.findMany({ where: { companyId, subjectEmail: email.trim().toLowerCase() }, orderBy: [{ grantedAt: 'desc' }], take: 100 });
}
