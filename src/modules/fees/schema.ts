import { z } from 'zod';
import { calendarDateToInstant } from '@/lib/chile/timezone';

/** «2026-10-01» del formulario → mediodía UTC: el mismo día en Chile (ver `calendarDateToInstant`). */
const calendarDate = z.preprocess((value) => (typeof value === 'string' ? calendarDateToInstant(value) : value), z.date());

/**
 * Alta de una Boleta de Honorarios Electrónica (BHE) ya emitida por el
 * prestador ante el SII: este módulo solo la REGISTRA (folio + datos), no la
 * emite. `retentionRateBps` es opcional — si no viene, el service usa la tasa
 * por defecto de `CompanySettings.honorariumRetentionBps`.
 */
export const feeDocumentCreateSchema = z.object({
  contactId: z.string().min(1, 'Selecciona el prestador de servicios'),
  projectId: z.string().optional(),
  folioNumber: z.string().min(1, 'El folio es obligatorio'),
  issueDate: calendarDate,
  serviceDescription: z.string().min(1, 'Describe el servicio prestado'),
  grossAmount: z.number().int('El monto bruto debe ser un número entero').positive('El monto bruto debe ser mayor a cero'),
  retentionRateBps: z
    .number()
    .int('La tasa de retención debe ser un número entero')
    .nonnegative('La tasa de retención no puede ser negativa')
    .max(10000, 'La tasa de retención no puede superar el 100%')
    .optional(),
});

export type FeeDocumentCreateInput = z.infer<typeof feeDocumentCreateSchema>;

export const markFeeDocumentPaidSchema = z.object({
  paymentDate: calendarDate.optional(),
});

export type MarkFeeDocumentPaidInput = z.infer<typeof markFeeDocumentPaidSchema>;

export const listFeeDocumentsFilterSchema = z.object({
  paymentStatus: z.enum(['UNPAID', 'PARTIAL', 'PAID']).optional(),
  projectId: z.string().optional(),
  contactId: z.string().optional(),
});

export type ListFeeDocumentsFilter = z.infer<typeof listFeeDocumentsFilterSchema>;
