import { z } from 'zod';
import { isCurrencyCode } from '@/lib/currency/codes';
import { isCountryCode } from '@/lib/country';

export const currencyCodeSchema = z.string().refine(isCurrencyCode, 'Moneda no reconocida');

export const manualRateSchema = z.object({
  currency: currencyCodeSchema,
  ratePerUnit: z.number().positive('El tipo de cambio debe ser mayor que cero').max(1e9, 'El tipo de cambio es demasiado grande'),
});

export const countryCurrencySchema = z.object({
  countryCode: z.string().refine(isCountryCode, 'País no reconocido'),
  baseCurrency: currencyCodeSchema,
  taxName: z.string().trim().min(1, 'Escribe cómo se llama el impuesto (IVA, VAT…)').max(20, 'Máximo 20 caracteres'),
  /** Tasa en porcentaje con hasta 2 decimales (19 = 19%); se guarda en basis points. */
  taxRatePercent: z.number().min(0, 'La tasa no puede ser negativa').max(100, 'La tasa no puede superar 100%'),
  /** Confirmó que, al cambiar la moneda base con datos, el historial queda en la moneda anterior (sin convertir). */
  acceptFrozenHistory: z.boolean().optional(),
});
