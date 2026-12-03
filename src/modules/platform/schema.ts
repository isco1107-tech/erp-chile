import { z } from 'zod';
import { CHILE, isCountryCode } from '@/lib/country';
import { isCurrencyCode } from '@/lib/currency/codes';
import { resolveCompanyTaxId } from './tax-id';
import { MODULE_KEYS, type FeatureKey } from '@/lib/auth/modules';
import { passwordPolicySchema } from '@/lib/auth/password-policy';
import { MAX_WAREHOUSES, PLAN_NAMES } from '@/lib/pricing/presets';
import { MAX_WEB_SITES_CEILING } from '@/lib/web-sites/constants';
import { parseDefaultDomain } from '@/lib/hosting/default-domain';
import { LEGAL_ENTITY_TYPES } from '@/lib/legal-entity';
import { accountEmailSchema } from '@/lib/auth/account-email';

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

export const companyCreateSchema = z
  .object({
  // Identificador tributario: RUT en Chile; el de su país en el resto. Puede faltar en cualquier país (la empresa nace sin él); si viene, se valida abajo.
  rut: z.string().trim().optional(),
  /** País de la empresa (ISO alfa-2). Sin valor, Chile. */
  countryCode: z.string().trim().toUpperCase().optional(),
  /** Tipo del identificador (RUT, CUIT, CNPJ…). Sin valor, el principal del país. */
  taxIdType: z.string().trim().max(20).optional(),
  /** Moneda base. Obligatoria fuera de Chile (nunca se adivina); en Chile, CLP. */
  baseCurrency: z.string().trim().toUpperCase().optional(),
  /** Nombre y tasa (%) del impuesto del país. Obligatorios fuera de Chile: la tasa nunca se escribe en código. */
  taxName: z.string().trim().max(20).optional(),
  taxRatePercent: z.number().min(0, 'La tasa no puede ser negativa').max(100, 'La tasa no puede superar 100%').optional(),
  businessName: z.string().min(1, 'Ingrese la razón social'),
  /** Forma jurídica (persona natural, sociedad, ONG, fundación…). Opcional y sin efecto tributario. */
  legalEntityType: z.enum(LEGAL_ENTITY_TYPES, 'Forma jurídica no reconocida').optional(),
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
  adminEmail: accountEmailSchema('Correo del administrador inválido'),
  // Opcional solo porque un correo que ya tiene cuenta se vincula con su
  // contraseña actual; para una cuenta nueva `createTenant` la exige.
  adminPassword: passwordPolicySchema.optional().or(z.literal('').transform(() => undefined)),
  })
  .superRefine((data, ctx) => {
    const country = data.countryCode || CHILE;
    if (!isCountryCode(country)) {
      ctx.addIssue({ code: 'custom', path: ['countryCode'], message: 'País de la empresa no reconocido' });
      return;
    }
    const taxId = resolveCompanyTaxId({ countryCode: country, taxIdType: data.taxIdType, rut: data.rut });
    if (!taxId.ok) ctx.addIssue({ code: 'custom', path: ['rut'], message: taxId.error });
    if (data.baseCurrency && !isCurrencyCode(data.baseCurrency)) {
      ctx.addIssue({ code: 'custom', path: ['baseCurrency'], message: 'Moneda no reconocida' });
    }
    if (country === CHILE) return;
    // Fuera de Chile no hay valores por omisión: un IVA del 19 % o pesos chilenos en otro país serían montos mal guardados.
    if (!data.baseCurrency) ctx.addIssue({ code: 'custom', path: ['baseCurrency'], message: 'Indica la moneda base de la empresa (ej. USD, ARS, BRL)' });
    if (!data.taxName) ctx.addIssue({ code: 'custom', path: ['taxName'], message: 'Indica cómo se llama el impuesto del país (IVA, VAT…)' });
    if (data.taxRatePercent === undefined) ctx.addIssue({ code: 'custom', path: ['taxRatePercent'], message: 'Indica la tasa del impuesto en porcentaje (0 si no aplica)' });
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
