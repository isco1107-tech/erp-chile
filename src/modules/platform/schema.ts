import { z } from 'zod';
import { CHILE, isCountryCode } from '@/lib/country';
import { isCurrencyCode } from '@/lib/currency/codes';
import { defaultDocumentKind, validateIdentity } from '@/lib/identity/documents';
import { MODULE_KEYS, type FeatureKey } from '@/lib/auth/modules';
import { passwordPolicySchema } from '@/lib/auth/password-policy';
import { MAX_WAREHOUSES, PLAN_NAMES } from '@/lib/pricing/presets';
import { MAX_WEB_SITES_CEILING } from '@/lib/web-sites/constants';
import { parseDefaultDomain } from '@/lib/hosting/default-domain';

/** Tope de sitios web de la empresa: opcional para no obligar a los llamadores anteriores; sin valor no se toca. */
const maxWebSites = z.number().int().min(1, 'Debe permitir al menos 1 sitio web').max(MAX_WEB_SITES_CEILING, `El máximo de sitios web es ${MAX_WEB_SITES_CEILING}`).optional();

export const TENANT_STATUSES = ['ACTIVE', 'TRIAL', 'SUSPENDED', 'CANCELLED'] as const;

/**
 * Dominio que la empresa ya compró (opcional): con él nacen sus páginas nuevas. Vacío = ninguno.
 * Sale normalizado ("https://www.MiEmpresa.cl/" → "miempresa.cl") o el alta se rechaza con el motivo.
 */
const defaultDomain = z
  .string()
  .trim()
  .transform((value, ctx): string | undefined => {
    if (!value) return undefined;
    const parsed = parseDefaultDomain(value);
    if ('problem' in parsed) {
      ctx.addIssue({ code: 'custom', message: parsed.problem });
      return z.NEVER;
    }
    return parsed.domain;
  })
  .optional();

const featureShape = Object.fromEntries(MODULE_KEYS.map((key) => [key, z.boolean()])) as Record<FeatureKey, z.ZodBoolean>;

export const companyFeaturesSchema: z.ZodType<Record<FeatureKey, boolean>> = z.object(featureShape);

const companyCreateBase = z.object({
  /** Identificador tributario de la empresa: RUT en Chile, CUIT en Argentina, etc. (se valida con el país más abajo). */
  rut: z.string().trim().min(1, 'Ingrese el identificador tributario de la empresa'),
  /** País de la empresa (ISO). Sin valor = Chile, como siempre. */
  countryCode: z.string().refine(isCountryCode, 'País no reconocido').optional(),
  /** Tipo del identificador (`RUT`, `CUIT`…); sin valor, el principal del país. */
  taxIdType: z.string().trim().max(20).optional(),
  /** Moneda base (ISO 4217). Fuera de Chile es obligatoria: no se adivina desde el país. */
  baseCurrency: z.string().refine(isCurrencyCode, 'Moneda no reconocida').optional(),
  /** Nombre del impuesto al consumo del país (IVA, VAT…). */
  taxName: z.string().trim().min(1).max(20, 'Máximo 20 caracteres').optional(),
  /** Tasa en basis points (2100 = 21%). Fuera de Chile es obligatoria: nunca hay una tasa escrita en código. */
  taxRateBps: z.number().int().min(0, 'La tasa no puede ser negativa').max(10000, 'La tasa no puede superar 100%').optional(),
  businessName: z.string().min(1, 'Ingrese la razón social'),
  email: z.string().email('Correo de la empresa inválido').optional().or(z.literal('')),
  // Al crear solo se ofrecen los planes vigentes. Al editar (más abajo) se
  // acepta cualquier nombre: las empresas con un plan anterior lo conservan.
  planName: z.string().refine((name) => PLAN_NAMES.includes(name), 'Selecciona uno de los planes disponibles'),
  maxUsers: z.number().int().min(1, 'Debe permitir al menos 1 usuario'),
  maxWarehouses: z.number().int().min(1, 'Debe permitir al menos 1 bodega').max(MAX_WAREHOUSES, `El máximo de bodegas es ${MAX_WAREHOUSES}`),
  maxWebSites,
  status: z.enum(TENANT_STATUSES, 'Selecciona un estado de cuenta'),
  features: companyFeaturesSchema,
  defaultDomain,
  // Primer usuario administrador del tenant. Sin él la empresa nace inaccesible.
  adminName: z.string().min(1, 'Ingrese el nombre del administrador'),
  adminEmail: z.string().email('Correo del administrador inválido'),
  // Opcional solo porque un correo que ya tiene cuenta se vincula con su
  // contraseña actual; para una cuenta nueva `createTenant` la exige.
  adminPassword: passwordPolicySchema.optional().or(z.literal('').transform(() => undefined)),
});

/** El país decide qué identificador vale y qué datos fiscales hay que traer: fuera de Chile, moneda e impuesto vienen explícitos. */
export const companyCreateSchema = companyCreateBase.superRefine((data, ctx) => {
  const country = data.countryCode ?? CHILE;
  const type = data.taxIdType ?? defaultDocumentKind(country, 'COMPANY').type;
  const taxId = validateIdentity(country, 'COMPANY', type, data.rut);
  if (!taxId.ok) ctx.addIssue({ code: 'custom', path: ['rut'], message: country === CHILE ? 'El RUT de la empresa no es válido' : taxId.error });

  if (country === CHILE) {
    if (data.taxName !== undefined || data.taxRateBps !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['taxRateBps'], message: 'En Chile el impuesto es el IVA de siempre: no se configura al crear la empresa' });
    }
    return;
  }
  if (!data.baseCurrency) ctx.addIssue({ code: 'custom', path: ['baseCurrency'], message: 'Indica la moneda base de la empresa (por ejemplo ARS)' });
  if (!data.taxName) ctx.addIssue({ code: 'custom', path: ['taxName'], message: 'Indica cómo se llama el impuesto del país (IVA, VAT…)' });
  if (data.taxRateBps === undefined) ctx.addIssue({ code: 'custom', path: ['taxRateBps'], message: 'Indica la tasa del impuesto: Aether no trae una tasa escrita para otros países' });
});

export type CompanyCreateInput = z.infer<typeof companyCreateSchema>;

export const companyPlanUpdateSchema = z.object({
  planName: z.string().min(1, 'Seleccione un plan'),
  maxUsers: z.number().int().min(1, 'Debe permitir al menos 1 usuario'),
  maxWarehouses: z.number().int().min(1, 'Debe permitir al menos 1 bodega').max(MAX_WAREHOUSES, `El máximo de bodegas es ${MAX_WAREHOUSES}`),
  maxWebSites,
  features: companyFeaturesSchema,
  /** Pantallas del menú apagadas para la empresa (se sanean contra el registro al guardar). */
  disabledNavItems: z.array(z.string().max(80)).max(300).optional(),
});

export type CompanyPlanUpdateInput = z.infer<typeof companyPlanUpdateSchema>;

/** Confirmación del borrado permanente de un tenant: solo el código TOTP de 6 dígitos del propio superadmin. */
export const deleteTenantSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Debe ser un código de 6 dígitos'),
});

export type DeleteTenantInput = z.infer<typeof deleteTenantSchema>;
