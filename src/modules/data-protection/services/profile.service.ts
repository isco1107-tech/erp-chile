import { prisma } from '@/lib/prisma';
import { buildCompanyPolicy, type CompanyPolicy, type CompanyPolicyProfile } from '@/lib/privacy/company-policy';
import { MODULE_BY_FLAG } from '@/lib/privacy/module-flags';
import { PROCESSING_ACTIVITIES } from '@/lib/privacy/processing-activities';
import { SUBPROCESSORS } from '@/lib/privacy/subprocessors';
import { PROCESSING_AGREEMENT_VERSION } from '@/lib/privacy/constants';
import { DataProtectionError } from './errors';

/**
 * Perfil de privacidad de cada empresa (art. 14 ter) y aceptación del contrato de encargo
 * (art. 15 bis). Todo filtrado por empresa; la política pública se resuelve por el token del
 * portal de derechos, nunca por un id que pase el visitante.
 */

export interface PrivacyProfileInput {
  rightsEmail?: string;
  rightsAddress?: string;
  representativeName?: string;
  dpoName?: string;
  dpoEmail?: string;
  usesAi: boolean;
  aiProviders?: string;
  usesProfiling: boolean;
  profilingLogic?: string;
  retentionNotes?: string;
}

const nullable = (value: string | undefined) => (value?.trim() ? value.trim() : null);

export async function getPrivacyProfile(companyId: string): Promise<CompanyPolicyProfile | null> {
  return prisma.companyPrivacyProfile.findUnique({
    where: { companyId },
    select: { rightsEmail: true, rightsAddress: true, representativeName: true, dpoName: true, dpoEmail: true, usesAi: true, aiProviders: true, usesProfiling: true, profilingLogic: true, retentionNotes: true, version: true },
  });
}

export async function savePrivacyProfile(companyId: string, userId: string, input: PrivacyProfileInput) {
  const data = {
    rightsEmail: nullable(input.rightsEmail),
    rightsAddress: nullable(input.rightsAddress),
    representativeName: nullable(input.representativeName),
    dpoName: nullable(input.dpoName),
    dpoEmail: nullable(input.dpoEmail),
    usesAi: input.usesAi,
    aiProviders: nullable(input.aiProviders),
    usesProfiling: input.usesProfiling,
    profilingLogic: nullable(input.profilingLogic),
    retentionNotes: nullable(input.retentionNotes),
    updatedById: userId,
  };
  return prisma.companyPrivacyProfile.upsert({
    where: { companyId },
    create: { companyId, ...data },
    update: { ...data, version: { increment: 1 } },
  });
}

/** Política pública de la empresa dueña del token del portal de derechos (404 si el enlace no vale). */
export async function loadCompanyPolicyByCompany(companyId: string, rightsUrl: string): Promise<(CompanyPolicy & { companyName: string; version: number }) | null> {
  const [company, profile, features] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { businessName: true, rut: true, address: true, email: true } }),
    getPrivacyProfile(companyId),
    prisma.companyFeatures.findUnique({ where: { companyId } }),
  ]);
  if (!company) return null;
  const contracted = new Set<string>(Object.entries(MODULE_BY_FLAG).filter(([flag]) => features?.[flag as keyof typeof MODULE_BY_FLAG]).map(([, key]) => key as string));
  const activities = PROCESSING_ACTIVITIES.filter((a) => a.module === 'always' || contracted.has(a.module));
  const policy = buildCompanyPolicy({ company, profile, activities, subprocessors: SUBPROCESSORS, rightsUrl });
  return { ...policy, companyName: company.businessName, version: profile?.version ?? 0 };
}

export async function getAgreementStatus(companyId: string) {
  const accepted = await prisma.companyProcessingAgreement.findFirst({ where: { companyId, version: PROCESSING_AGREEMENT_VERSION }, orderBy: { acceptedAt: 'desc' } });
  return { currentVersion: PROCESSING_AGREEMENT_VERSION, acceptedAt: accepted?.acceptedAt ?? null, acceptedByEmail: accepted?.acceptedByEmail ?? null };
}

export async function acceptProcessingAgreement(companyId: string, user: { id: string; email: string }) {
  const existing = await prisma.companyProcessingAgreement.findFirst({ where: { companyId, version: PROCESSING_AGREEMENT_VERSION } });
  if (existing) throw new DataProtectionError('La empresa ya aceptó esta versión del contrato');
  return prisma.companyProcessingAgreement.create({ data: { companyId, version: PROCESSING_AGREEMENT_VERSION, acceptedById: user.id, acceptedByEmail: user.email.toLowerCase() } });
}
