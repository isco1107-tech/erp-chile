import { z } from 'zod';
import { isCurrencyCode } from '@/lib/currency/codes';

export const currencyCodeSchema = z.string().refine(isCurrencyCode, 'Moneda no reconocida');

export const manualRateSchema = z.object({
  currency: currencyCodeSchema,
  clpPerUnit: z.number().positive('El tipo de cambio debe ser mayor que cero').max(1e9, 'El tipo de cambio es demasiado grande'),
});
