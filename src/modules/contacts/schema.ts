import { z } from 'zod';
import { resolveContactTaxId } from './tax-id';
import { BANK_ACCOUNT_TYPES, BANK_CODES } from '@/lib/treasury/banks';
import { sellerInvitationSchema } from '@/lib/supplier-portal/identity';
import { commissionBpsSchema } from '@/lib/consignment/commission';

/**
 * Campos del contacto SIN la validación cruzada del identificador. `.omit/.partial/.extend`
 * se aplican sobre esta base y luego se agrega `withContactTaxIdCheck` (Zod 4 no permite
 * recortar un objeto que ya tiene refinamientos).
 */
export const contactBaseSchema = z.object({
  /** Identificador tributario: RUT en Chile (obligatorio); el del país del contacto en el resto (opcional). Ver `tax-id.ts`. */
  rut: z.string().trim().max(40).optional(),
  /** País del contacto (ISO alfa-2). Sin valor, Chile. */
  countryCode: z.string().trim().toUpperCase().max(2).nullable().optional(),
  /** Tipo de identificador fuera de Chile (CUIT, CNPJ, RUC, EIN…). Sin valor, el principal del país. */
  taxIdType: z.string().trim().max(20).nullable().optional(),
  razonSocial: z.string().min(2, 'La razón social es obligatoria'),
  nombreFantasia: z.string().optional(),
  giro: z.string().optional(),
  email: z.string().email('Email inválido').optional().or(z.literal('')),
  phone: z.string().optional(),
  address: z.string().optional(),
  region: z.string().optional(),
  comuna: z.string().optional(),
  isCustomer: z.boolean().optional(),
  isSupplier: z.boolean().optional(),
  /** Seller de consignación: la mercadería es suya hasta que se vende (no es proveedor: a ese se le compra). */
  isConsignor: z.boolean().optional(),
  /**
   * Comisión de la empresa sobre lo que vende el seller, en puntos base (1500 = 15 %). Obligatoria
   * si `isConsignor`; el servicio lo exige porque el esquema se reutiliza parcial al editar.
   */
  consignmentCommissionBps: commissionBpsSchema.nullable().optional(),
  creditLimit: z.number().int().nonnegative('El límite de crédito no puede ser negativo').nullable().optional(),
  creditDays: z.number().int().nonnegative('Los días de crédito no pueden ser negativos').optional(),
  /** Lista de precios del cliente; `null` = precio del catálogo. */
  priceListId: z.string().min(1).nullable().optional(),
  /** Datos bancarios para pagarle (nómina de pago a proveedores). */
  bankCode: z.enum(BANK_CODES).nullable().optional(),
  bankAccountType: z.enum(BANK_ACCOUNT_TYPES).nullable().optional(),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^[\d-]{4,24}$/, 'Número de cuenta inválido (solo dígitos)')
    .nullable()
    .optional()
    .or(z.literal('')),
  paymentNoticeEmail: z.string().email('Correo de aviso inválido').nullable().optional().or(z.literal('')),
});

type TaxIdFields = { rut?: string; countryCode?: string | null; taxIdType?: string | null };

/** Valida el identificador según el país (mismo cálculo que el servicio). `partial`: solo si viene el RUT. */
export function withContactTaxIdCheck<T extends z.ZodType<TaxIdFields>>(schema: T, options: { partial?: boolean } = {}) {
  return schema.superRefine((data, ctx) => {
    if (options.partial && data.rut === undefined && data.countryCode === undefined) return;
    const result = resolveContactTaxId(data);
    if (!result.ok) ctx.addIssue({ code: 'custom', path: [result.field], message: result.error });
  });
}

export const contactCreateSchema = withContactTaxIdCheck(contactBaseSchema);

export const contactUpdateSchema = withContactTaxIdCheck(contactBaseSchema.partial(), { partial: true });

export type ContactCreateInput = z.infer<typeof contactBaseSchema>;
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>;

/** Access is explicit and authorized separately from creating an ordinary contact. */
export const contactCreateWithAccessSchema = withContactTaxIdCheck(contactBaseSchema.extend({ sellerCenterAccess: sellerInvitationSchema.optional() }));
