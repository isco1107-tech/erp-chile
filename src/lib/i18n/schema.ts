import { z } from 'zod';
import { SUPPORTED_LOCALES } from './locales';
import { isTimeZone } from './timezones';

export const localeSchema = z.enum(SUPPORTED_LOCALES, { message: 'Idioma no disponible' });

export const companyLanguageRegionSchema = z.object({
  locale: localeSchema,
  timeZone: z.string().refine(isTimeZone, 'Zona horaria inválida'),
});

/** `null` = volver al idioma de la empresa. */
export const myLocaleSchema = z.object({ locale: localeSchema.nullable() });
