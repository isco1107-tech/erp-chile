import { Prisma, type SiiEnvironment as SiiEnvironmentDb } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { CertificateError, isCertificateCurrent, loadPkcs12 } from '@/lib/chile/dte/certificate';
import { decryptCertificateKey, encryptCertificateKey } from '@/lib/chile/dte/crypto';
import type { SigningCredentials } from '@/lib/chile/dte/signature';
import type { SiiEnvironment } from '@/lib/chile/dte/sii-client';
import { cleanRut, validateRut } from '@/lib/chile/rut';

/**
 * Certificado digital de cada empresa y configuración del envío al SII.
 *
 * El .pfx se abre una sola vez, al cargarlo: lo que queda en la base es la
 * llave privada CIFRADA y el certificado público, nunca el archivo ni su
 * contraseña. Descifrar la llave solo ocurre en `loadSubmissionContext`, en el
 * servidor y justo antes de firmar; jamás viaja al navegador.
 */

export class SiiSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SiiSetupError';
  }
}

export interface CertificateSummary {
  id: string;
  holderRut: string;
  holderName: string;
  issuerName: string;
  notBefore: Date;
  notAfter: Date;
  fingerprintSha1: string;
  isCurrent: boolean;
  createdAt: Date;
}

export interface SiiSetup {
  certificate: CertificateSummary | null;
  environment: SiiEnvironmentDb | null;
  resolutionDate: string | null;
  resolutionNumber: number | null;
  autoSend: boolean;
  /** Lo que falta para poder enviar, en palabras para el usuario. Vacío = listo. */
  missing: string[];
}

const certificateSelect = {
  id: true,
  holderRut: true,
  holderName: true,
  issuerName: true,
  notBefore: true,
  notAfter: true,
  fingerprintSha1: true,
  createdAt: true,
} as const;

function toSiiRut(raw: string): string | null {
  const clean = cleanRut(raw);
  if (clean.length < 2 || !validateRut(clean)) return null;
  return `${clean.slice(0, -1)}-${clean.slice(-1).toUpperCase()}`;
}

/** Lo que falta para enviar. Puro: lo usan la pantalla y el envío con la misma regla. */
export function missingForSubmission(setup: Omit<SiiSetup, 'missing'>, now: Date = new Date()): string[] {
  const missing: string[] = [];
  if (!setup.certificate) missing.push('Carga el certificado digital de quien envía');
  else if (!isCertificateCurrent(setup.certificate, now)) missing.push('El certificado digital está vencido o aún no es válido: carga uno vigente');
  if (!setup.environment) missing.push('Elige el ambiente del SII (certificación o producción)');
  if (!setup.resolutionDate || setup.resolutionNumber === null) missing.push('Ingresa la fecha y el número de la resolución del SII');
  return missing;
}

export async function getSiiSetup(companyId: string): Promise<SiiSetup> {
  const [certificate, settings] = await Promise.all([
    prisma.dteCertificate.findFirst({
      where: { companyId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: certificateSelect,
    }),
    prisma.companySettings.findFirst({
      where: { companyId },
      select: { siiEnvironment: true, siiResolutionDate: true, siiResolutionNumber: true, siiAutoSend: true },
    }),
  ]);
  const base = {
    certificate: certificate ? { ...certificate, isCurrent: isCertificateCurrent(certificate) } : null,
    environment: settings?.siiEnvironment ?? null,
    resolutionDate: settings?.siiResolutionDate ?? null,
    resolutionNumber: settings?.siiResolutionNumber ?? null,
    autoSend: settings?.siiAutoSend ?? false,
  };
  return { ...base, missing: missingForSubmission(base) };
}

/**
 * Carga un certificado nuevo. El anterior queda revocado (no se borra): el
 * historial dice quién firmó cada envío. Si el certificado no trae el RUT del
 * titular, se exige escribirlo.
 */
export async function uploadCertificate(
  companyId: string,
  userId: string,
  input: { pfx: Buffer; password: string; holderRut?: string }
): Promise<CertificateSummary> {
  let loaded;
  try {
    loaded = loadPkcs12(input.pfx, input.password);
  } catch (error) {
    if (error instanceof CertificateError) throw new SiiSetupError(error.message);
    throw error;
  }

  const typedRut = input.holderRut?.trim() ? toSiiRut(input.holderRut) : null;
  if (input.holderRut?.trim() && !typedRut) throw new SiiSetupError('El RUT del titular no es válido');
  if (typedRut && loaded.holderRut && typedRut !== loaded.holderRut) {
    throw new SiiSetupError(`El certificado es de ${loaded.holderRut}, no de ${typedRut}`);
  }
  const holderRut = loaded.holderRut ?? typedRut;
  if (!holderRut) throw new SiiSetupError('Este certificado no trae el RUT de su titular: escríbelo para continuar');
  if (loaded.notAfter.getTime() < Date.now()) throw new SiiSetupError('El certificado está vencido');

  try {
    return await saveCertificate(companyId, userId, loaded, holderRut);
  } catch (error) {
    // Índice único parcial: un solo vigente por empresa. Dos cargas a la vez
    // chocan acá en vez de dejar dos certificados vigentes.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new SiiSetupError('Se cargó otro certificado al mismo tiempo. Recarga la página y revisa cuál quedó vigente');
    }
    throw error;
  }
}

async function saveCertificate(
  companyId: string,
  userId: string,
  loaded: ReturnType<typeof loadPkcs12>,
  holderRut: string
): Promise<CertificateSummary> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.dteCertificate.findFirst({
      where: { companyId, fingerprintSha1: loaded.fingerprintSha1 },
      select: { id: true },
    });
    await tx.dteCertificate.updateMany({ where: { companyId, revokedAt: null }, data: { revokedAt: new Date() } });

    const data = {
      encryptedPrivateKey: encryptCertificateKey(loaded.privateKeyPem),
      certificateBase64: loaded.certificateBase64,
      modulusBase64: loaded.modulusBase64,
      exponentBase64: loaded.exponentBase64,
      holderRut,
      holderName: loaded.holderName,
      issuerName: loaded.issuerName,
      notBefore: loaded.notBefore,
      notAfter: loaded.notAfter,
      revokedAt: null,
      uploadedById: userId,
    };
    let id: string;
    if (existing) {
      // El mismo certificado otra vez (p. ej. tras quitarlo): se reactiva.
      await tx.dteCertificate.updateMany({ where: { id: existing.id, companyId }, data });
      id = existing.id;
    } else {
      id = (await tx.dteCertificate.create({ data: { ...data, companyId, fingerprintSha1: loaded.fingerprintSha1 }, select: { id: true } })).id;
    }
    const saved = await tx.dteCertificate.findFirstOrThrow({ where: { id, companyId }, select: certificateSelect });
    return { ...saved, isCurrent: isCertificateCurrent(saved) };
  });
}

/** Deja de usar el certificado vigente. No borra la fila. */
export async function revokeCertificate(companyId: string): Promise<string | null> {
  const current = await prisma.dteCertificate.findFirst({ where: { companyId, revokedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true } });
  if (!current) return null;
  await prisma.dteCertificate.updateMany({ where: { companyId, revokedAt: null }, data: { revokedAt: new Date() } });
  return current.id;
}

export async function updateSiiConfig(
  companyId: string,
  input: { environment: SiiEnvironmentDb; resolutionDate: string; resolutionNumber: number; autoSend: boolean }
): Promise<void> {
  const data = {
    siiEnvironment: input.environment,
    siiResolutionDate: input.resolutionDate,
    siiResolutionNumber: input.resolutionNumber,
    siiAutoSend: input.autoSend,
  };
  await prisma.companySettings.upsert({
    where: { companyId },
    update: data,
    create: { companyId, ...data },
  });
}

export interface SubmissionContext {
  environment: SiiEnvironment;
  companyRut: string;
  senderRut: string;
  resolutionDate: string;
  resolutionNumber: number;
  autoSend: boolean;
  credentials: SigningCredentials;
}

/**
 * Todo lo necesario para firmar y enviar, con la llave ya descifrada. Lanza
 * `SiiSetupError` con lo que falta si la empresa no está lista.
 */
export async function loadSubmissionContext(companyId: string): Promise<SubmissionContext> {
  const [certificate, settings, company] = await Promise.all([
    prisma.dteCertificate.findFirst({ where: { companyId, revokedAt: null }, orderBy: { createdAt: 'desc' } }),
    prisma.companySettings.findFirst({
      where: { companyId },
      select: { siiEnvironment: true, siiResolutionDate: true, siiResolutionNumber: true, siiAutoSend: true },
    }),
    prisma.company.findFirst({ where: { id: companyId }, select: { rut: true } }),
  ]);
  if (!company) throw new SiiSetupError('La empresa no existe');

  const missing = missingForSubmission({
    certificate: certificate ? { ...certificate, isCurrent: isCertificateCurrent(certificate) } : null,
    environment: settings?.siiEnvironment ?? null,
    resolutionDate: settings?.siiResolutionDate ?? null,
    resolutionNumber: settings?.siiResolutionNumber ?? null,
    autoSend: settings?.siiAutoSend ?? false,
  });
  if (missing.length > 0 || !certificate || !settings?.siiEnvironment || !settings.siiResolutionDate || settings.siiResolutionNumber === null) {
    throw new SiiSetupError(`Falta configurar el envío al SII: ${missing.join('; ').toLowerCase()}`);
  }

  return {
    environment: settings.siiEnvironment === 'PRODUCCION' ? 'produccion' : 'certificacion',
    companyRut: company.rut ?? '',
    senderRut: certificate.holderRut,
    resolutionDate: settings.siiResolutionDate,
    resolutionNumber: settings.siiResolutionNumber,
    autoSend: settings.siiAutoSend,
    credentials: {
      privateKeyPem: decryptCertificateKey(certificate.encryptedPrivateKey),
      certificateBase64: certificate.certificateBase64,
      modulusBase64: certificate.modulusBase64,
      exponentBase64: certificate.exponentBase64,
    },
  };
}
