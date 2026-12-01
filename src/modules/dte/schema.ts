import { z } from 'zod';

export const RECEIVED_DTE_FILTERS = ['ALL', 'ATTENTION', 'PENDING', 'ACCEPTED', 'CLAIMED', 'REGISTERED'] as const;

export const receivedDteDecisionSchema = z
  .object({
    status: z.enum(['PENDING', 'ACCEPTED', 'CLAIMED']),
    note: z.string().trim().max(500, 'El motivo no puede superar 500 caracteres').optional(),
  })
  .refine((value) => value.status !== 'CLAIMED' || Boolean(value.note), {
    path: ['note'],
    message: 'Indica el motivo del reclamo',
  });

export const rcvPeriodSchema = z.object({
  kind: z.enum(['PURCHASES', 'SALES']),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

export const rcvDraftSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  key: z.string().min(3).max(80),
});

/** Motivos de reclamo que contempla la Ley 19.983 (se registran en sii.cl). */
export const CLAIM_REASONS = [
  { code: 'RCD', label: 'Reclamo al contenido del documento' },
  { code: 'RFP', label: 'Falta parcial de mercaderías' },
  { code: 'RFT', label: 'Falta total de mercaderías' },
] as const;

export const RECEIVED_STATUS_LABELS = {
  PENDING: 'Por revisar',
  ACCEPTED: 'Aceptado',
  CLAIMED: 'Reclamado',
  REGISTERED: 'En Compras',
} as const;

export const TED_STATUS_LABELS: Record<string, string> = {
  VALID: 'Timbre íntegro',
  INVALID: 'Timbre no cuadra',
  MISSING: 'Sin timbre',
};

/** Un .pfx real pesa 3-10 KB; el tope solo evita parsear un archivo enorme. */
export const MAX_CERTIFICATE_BYTES = 64 * 1024;

export const SII_ENVIRONMENT_LABELS = {
  CERTIFICACION: 'Certificación (pruebas, maullin.sii.cl)',
  PRODUCCION: 'Producción (validez tributaria, palena.sii.cl)',
} as const;

export const siiConfigSchema = z
  .object({
    environment: z.enum(['CERTIFICACION', 'PRODUCCION'], { message: 'Elige el ambiente del SII' }),
    resolutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de resolución debe tener formato AAAA-MM-DD'),
    resolutionNumber: z.number().int('El número de resolución es un entero').min(0, 'El número de resolución no puede ser negativo').max(999999),
    autoSend: z.boolean(),
  })
  .refine((value) => !Number.isNaN(Date.parse(`${value.resolutionDate}T12:00:00Z`)) && new Date(`${value.resolutionDate}T12:00:00Z`).toISOString().startsWith(value.resolutionDate), {
    path: ['resolutionDate'],
    message: 'La fecha de resolución no existe',
  })
  .refine((value) => (value.environment === 'CERTIFICACION' ? value.resolutionNumber === 0 : value.resolutionNumber > 0), {
    path: ['resolutionNumber'],
    message: 'En certificación el número de resolución es 0; en producción, el que asignó el SII',
  });

export const resolveUnconfirmedSchema = z.object({
  documentId: z.string().min(1).max(64),
  resolution: z.enum(['IN_SII', 'NOT_IN_SII']),
});

export const SII_STATUS_LABELS = {
  PENDING: 'Pendiente de envío',
  SENT: 'Enviado, esperando respuesta',
  ACCEPTED: 'Aceptado por el SII',
  ACCEPTED_WITH_OBJECTIONS: 'Aceptado con reparos',
  REJECTED: 'Rechazado por el SII',
  UNCONFIRMED: 'Envío sin confirmar',
} as const;
