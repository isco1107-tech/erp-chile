/**
 * Club de clientes: reglas puras (sin base de datos).
 *
 * Los puntos se calculan sobre el total de la compra con impuesto y se
 * redondean hacia abajo: una compra de $9.990 con 1 punto cada $1.000 da 9.
 * La tasa (`spendPerPoint`) y el texto del consentimiento los define la
 * empresa; el código no trae valores por defecto para ninguno de los dos.
 */
import { z } from 'zod';
import { santiagoDateParts, santiagoMidnightUtc } from '@/lib/chile/timezone';

/** Puntos que da una compra. Sin tasa configurada (o compra en cero) no hay puntos. */
export function pointsForPurchase(totalAmount: number, spendPerPoint: number | null | undefined): number {
  if (!spendPerPoint || spendPerPoint <= 0 || !Number.isFinite(totalAmount) || totalAmount <= 0) return 0;
  return Math.floor(totalAmount / spendPerPoint);
}

export const LOYALTY_CONSENT_MIN = 40;

export const loyaltySettingsSchema = z
  .object({
    enabled: z.boolean(),
    spendPerPoint: z
      .number({ error: 'Indica cuánto hay que comprar por cada punto' })
      .int('Debe ser un monto entero')
      .min(1, 'Debe ser mayor a cero')
      .max(100_000_000, 'El monto es demasiado alto')
      .nullable(),
    consentText: z
      .string()
      .trim()
      .max(2000, 'El texto del consentimiento es muy largo (máximo 2.000 caracteres)')
      .nullable(),
  })
  .superRefine((value, ctx) => {
    if (!value.enabled) return;
    if (!value.spendPerPoint) ctx.addIssue({ code: 'custom', path: ['spendPerPoint'], message: 'Para activar el club indica cuánto hay que comprar por cada punto' });
    if (!value.consentText || value.consentText.length < LOYALTY_CONSENT_MIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['consentText'],
        message: `Para activar el club escribe el texto que acepta el cliente para recibir ofertas (al menos ${LOYALTY_CONSENT_MIN} caracteres): quién envía, qué envía y cómo darse de baja`,
      });
    }
  });

export type LoyaltySettingsInput = z.infer<typeof loyaltySettingsSchema>;

/** Inscripción: el correo solo hace falta si acepta recibir ofertas (es por donde llegan). */
export const loyaltyEnrollSchema = z
  .object({
    rut: z.string().trim().min(3, 'Ingresa el RUT del cliente').max(20),
    name: z.string().trim().max(160).optional().or(z.literal('')),
    email: z.string().trim().toLowerCase().email('Correo inválido').max(254).optional().or(z.literal('')),
    marketingConsent: z.boolean(),
  })
  .refine((value) => !value.marketingConsent || Boolean(value.email), { path: ['email'], message: 'Para recibir ofertas el cliente debe dar un correo' });

export type LoyaltyEnrollInput = z.infer<typeof loyaltyEnrollSchema>;

export const loyaltyAdjustSchema = z.object({
  memberId: z.string().min(1).max(100),
  points: z
    .number()
    .int('Los puntos son enteros')
    .refine((value) => value !== 0, 'Indica cuántos puntos sumar (positivo) o restar (negativo)')
    .refine((value) => Math.abs(value) <= 10_000_000, 'Cantidad de puntos demasiado alta'),
  reason: z.string().trim().min(5, 'Explica el motivo del ajuste').max(300),
});

/** Segmento de una campaña: filtros que se suman (todos deben cumplirse). */
export const campaignSegmentSchema = z.object({
  /** Sin compras en los últimos N días (o sin compras). */
  inactiveDays: z.number().int().min(7).max(730).optional(),
  /** Compró algo de esta categoría en los últimos `categoryWithinDays` días. */
  categoryId: z.string().min(1).max(100).optional(),
  categoryWithinDays: z.number().int().min(1).max(365).optional(),
  /** Con al menos este saldo de puntos. */
  minPoints: z.number().int().min(1).max(100_000_000).optional(),
});

export type CampaignSegment = z.infer<typeof campaignSegmentSchema>;

export const MAX_CAMPAIGN_PRODUCTS = 6;
/** Sin fecha de término, la medición mira esta cantidad de días desde el envío. */
export const DEFAULT_MEASURE_DAYS = 7;

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida')
  .optional()
  .or(z.literal(''));

export const campaignDraftSchema = z.object({
  name: z.string().trim().min(3, 'Ponle un nombre a la campaña').max(120),
  subject: z.string().trim().min(5, 'El asunto debe decir de qué trata el correo').max(150),
  intro: z.string().trim().min(10, 'Escribe el mensaje de la campaña').max(3000),
  productIds: z.array(z.string().min(1).max(100)).max(MAX_CAMPAIGN_PRODUCTS, `Máximo ${MAX_CAMPAIGN_PRODUCTS} productos destacados`).default([]),
  validUntil: dateOnly,
  segment: campaignSegmentSchema.default({}),
});

export type CampaignDraftInput = z.input<typeof campaignDraftSchema>;

/** Fin del día (Santiago) de una fecha AAAA-MM-DD, como instante UTC. */
export function endOfSantiagoDay(dateText: string): Date {
  const [year, month, day] = dateText.split('-').map(Number) as [number, number, number];
  const nextMidnight = santiagoMidnightUtc(year, month, day + 1);
  return new Date(nextMidnight.getTime() - 1);
}

/** Si la oferta ya venció (la fecha de término es anterior a hoy en Santiago). */
export function isPastValidity(validUntil: Date | null, now: Date): boolean {
  return validUntil !== null && validUntil.getTime() < now.getTime();
}

/** Ventana en que se miden las compras de quienes recibieron la campaña. */
export function measurementWindow(startedAt: Date, validUntil: Date | null): { from: Date; to: Date } {
  const to = validUntil && validUntil.getTime() > startedAt.getTime() ? validUntil : new Date(startedAt.getTime() + DEFAULT_MEASURE_DAYS * 86_400_000);
  return { from: startedAt, to };
}

/** Texto del segmento para la pantalla y el resumen de la campaña. */
export function describeSegment(segment: CampaignSegment, categoryName?: string | null): string {
  const parts: string[] = ['Socios que aceptaron recibir ofertas y tienen correo'];
  if (segment.inactiveDays) parts.push(`sin compras en los últimos ${segment.inactiveDays} días`);
  if (segment.categoryId) parts.push(`que compraron ${categoryName ? `«${categoryName}»` : 'la categoría elegida'} en los últimos ${segment.categoryWithinDays ?? 90} días`);
  if (segment.minPoints) parts.push(`con ${segment.minPoints.toLocaleString('es-CL')} puntos o más`);
  return parts.join(', ');
}

/** Primer nombre para el saludo; vacío si la ficha no tiene un nombre de persona. */
export function greetingName(razonSocial: string): string {
  const trimmed = razonSocial.trim();
  // Fichas creadas por la caja con solo el RUT («Cliente 12.345.678-9»): sin nombre.
  if (!trimmed || /^Cliente\s+[\d.]+-[\dkK]$/.test(trimmed)) return '';
  const first = trimmed.split(/\s+/)[0] ?? '';
  return first.length <= 30 ? first : '';
}

/** Día de hoy en Santiago (AAAA-MM-DD), para el mínimo del selector de fecha. */
export function santiagoTodayText(now: Date): string {
  const { year, month, day } = santiagoDateParts(now);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
