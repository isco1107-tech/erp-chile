import type { DataSubjectBlock } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { DataProtectionError } from './errors';

/**
 * Bloqueo temporal de los datos de una persona (art. 8 ter, Ley 21.719).
 * Mientras esté vigente no se le envían correos no transaccionales, ni se usan
 * sus datos en IA, exportaciones masivas o webhooks. No borra nada: solo
 * suspende el uso. Siempre filtrado por empresa; el correo se guarda en
 * minúsculas y el RUT sin formato.
 */

export interface BlockSubject {
  email?: string | null;
  rutClean?: string | null;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

function subjectWhere(subject: BlockSubject) {
  const or: Array<Record<string, unknown>> = [];
  if (subject.email?.trim()) or.push({ email: normalizeEmail(subject.email) });
  if (subject.rutClean?.trim()) or.push({ rutClean: subject.rutClean.trim() });
  return or;
}

/** ¿Hay un bloqueo vigente para esta persona en esta empresa? Falla cerrado: ante un error de lectura, el llamador decide. */
export async function isSubjectBlocked(companyId: string, subject: BlockSubject): Promise<boolean> {
  const or = subjectWhere(subject);
  if (or.length === 0) return false;
  const found = await prisma.dataSubjectBlock.findFirst({ where: { companyId, releasedAt: null, OR: or }, select: { id: true } });
  return Boolean(found);
}

/** De una lista de correos, cuáles están bloqueados (para envíos masivos). */
export async function blockedEmails(companyId: string, emails: readonly string[]): Promise<Set<string>> {
  const normalized = Array.from(new Set(emails.map(normalizeEmail).filter(Boolean)));
  if (normalized.length === 0) return new Set();
  const rows = await prisma.dataSubjectBlock.findMany({ where: { companyId, releasedAt: null, email: { in: normalized } }, select: { email: true } });
  return new Set(rows.map((r) => r.email));
}

export async function startBlock(
  companyId: string,
  input: { email: string; rutClean?: string | null; reason: string; requestId?: string | null; userId?: string | null }
): Promise<DataSubjectBlock> {
  const email = normalizeEmail(input.email);
  const existing = await prisma.dataSubjectBlock.findFirst({ where: { companyId, email, releasedAt: null } });
  if (existing) return existing;
  return prisma.dataSubjectBlock.create({
    data: {
      companyId,
      email,
      rutClean: input.rutClean ?? null,
      reason: input.reason.trim().slice(0, 500) || 'Solicitud de bloqueo del titular',
      requestId: input.requestId ?? null,
      createdById: input.userId ?? null,
    },
  });
}

export async function releaseBlock(companyId: string, id: string, userId: string): Promise<void> {
  const result = await prisma.dataSubjectBlock.updateMany({ where: { id, companyId, releasedAt: null }, data: { releasedAt: new Date(), releasedById: userId } });
  if (result.count === 0) throw new DataProtectionError('El bloqueo no existe o ya estaba levantado');
}

export async function listBlocks(companyId: string, filter: { activeOnly?: boolean } = {}): Promise<DataSubjectBlock[]> {
  return prisma.dataSubjectBlock.findMany({
    where: { companyId, ...(filter.activeOnly ? { releasedAt: null } : {}) },
    orderBy: [{ startedAt: 'desc' }],
    take: 200,
  });
}

/** Identificadores (correo y RUT) de las personas con un bloqueo vigente: para excluirlas de perfiles y puntajes. */
export async function activeBlockIdentifiers(companyId: string): Promise<{ emails: Set<string>; ruts: Set<string> }> {
  const rows = await prisma.dataSubjectBlock.findMany({ where: { companyId, releasedAt: null }, select: { email: true, rutClean: true } });
  return { emails: new Set(rows.map((r) => r.email)), ruts: new Set(rows.flatMap((r) => (r.rutClean ? [r.rutClean] : []))) };
}
