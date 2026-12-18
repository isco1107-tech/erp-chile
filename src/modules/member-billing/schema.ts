import { z } from 'zod';
import { validateRut, cleanRut, formatRut } from '@/lib/chile/rut';
import { ISO_DAY } from '@/lib/member-billing/calc';

/** Máximo de una columna `Int` de Postgres: un monto mayor pasaría Zod y fallaría al guardar. */
export const MAX_INT4 = 2_147_483_647;

const isoDay = z.string().regex(ISO_DAY, 'Fecha inválida');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const amount = z.number({ message: 'Escribe un monto' }).int('Monto en pesos enteros').min(1, 'El monto debe ser mayor a 0').max(MAX_INT4, 'Monto demasiado alto');

export const personSchema = z.object({
  name: z.string().trim().min(2, 'Escribe el nombre').max(120),
  rut: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || validateRut(v), 'RUT inválido')
    .transform((v) => (v ? { rut: formatRut(v), rutClean: cleanRut(v) } : undefined)),
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => (v ? v.toLowerCase() : undefined))
    .refine((v) => v === undefined || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Correo inválido'),
  phone: optionalText(40),
  notes: optionalText(500),
  remindersEnabled: z.boolean().default(true),
  /** Grupo de la empresa; vacío = sin grupo. Que sea de la empresa lo comprueba el servicio. */
  groupId: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
});
export type PersonInput = z.input<typeof personSchema>;
export type PersonData = z.output<typeof personSchema>;

export const oneChargeSchema = z.object({
  kind: z.literal('ONE'),
  concept: z.string().trim().min(2, 'Escribe el concepto').max(120),
  amount,
  dueDate: isoDay,
});
export const installmentsSchema = z.object({
  kind: z.literal('INSTALLMENTS'),
  concept: z.string().trim().min(2, 'Escribe el concepto').max(120),
  totalAmount: amount,
  count: z.number().int().min(2, 'Mínimo 2 cuotas').max(60, 'Máximo 60 cuotas'),
  firstDueDate: isoDay,
});
export const chargesSchema = z
  .discriminatedUnion('kind', [oneChargeSchema, installmentsSchema])
  .refine((v) => v.kind !== 'INSTALLMENTS' || v.totalAmount >= v.count, { message: 'El total no alcanza para esa cantidad de cuotas', path: ['totalAmount'] });
export type ChargesInput = z.infer<typeof chargesSchema>;

export const subscriptionSchema = z
  .object({
    concept: z.string().trim().min(2, 'Escribe el concepto').max(120),
    amount,
    firstDueDate: isoDay,
    endsOn: isoDay.nullable().optional(),
  })
  .refine((v) => !v.endsOn || v.endsOn >= v.firstDueDate, { message: 'El término no puede ser anterior al primer vencimiento', path: ['endsOn'] });
export type SubscriptionInput = z.infer<typeof subscriptionSchema>;

export const groupSchema = z.object({
  name: z.string().trim().min(1, 'Escribe el nombre del grupo').max(60, 'Máximo 60 caracteres'),
  description: optionalText(200),
});
export type GroupInput = z.input<typeof groupSchema>;
export type GroupData = z.output<typeof groupSchema>;

export const PAYMENT_METHODS = ['TRANSFERENCIA', 'EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'CHEQUE', 'OTRO'] as const;
export const PAYMENT_METHOD_LABELS: Record<(typeof PAYMENT_METHODS)[number], string> = {
  TRANSFERENCIA: 'Transferencia',
  EFECTIVO: 'Efectivo',
  TARJETA_DEBITO: 'Tarjeta de débito',
  TARJETA_CREDITO: 'Tarjeta de crédito',
  CHEQUE: 'Cheque',
  OTRO: 'Otro',
};
export const paymentSchema = z.object({
  amount,
  method: z.enum(PAYMENT_METHODS).default('TRANSFERENCIA'),
  paidOn: isoDay,
  note: optionalText(200),
  /** Trazabilidad opcional: cuenta bancaria donde cayó el dinero (la comprueba el servicio) y N° de operación. */
  bankAccountId: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  operationRef: optionalText(60),
});
export type PaymentInput = z.input<typeof paymentSchema>;
export type PaymentData = z.output<typeof paymentSchema>;

/**
 * Un pago repartido en varios cobros de la persona, del más antiguo al más nuevo.
 * `allowAdvance`: lo que sobre después de saldar todo puede ir a mensualidades futuras.
 * Sin él, un monto mayor a la deuda se rechaza (la vista previa pudo quedar vieja).
 */
export const bulkPaymentSchema = paymentSchema.extend({
  allowAdvance: z.boolean().default(false),
});
export type BulkPaymentInput = z.input<typeof bulkPaymentSchema>;
export type BulkPaymentData = z.output<typeof bulkPaymentSchema>;

export const settingsSchema = z.object({
  remindersEnabled: z.boolean(),
  daysBefore: z.number().int().min(0, 'No puede ser negativo').max(30, 'Máximo 30 días'),
  remindOnDueDay: z.boolean(),
  overdueEveryDays: z.number().int().min(0).max(60, 'Máximo 60 días'),
  overdueMaxReminders: z.number().int().min(1).max(12, 'Máximo 12 avisos'),
  paymentInstructions: optionalText(600),
  monthlyReportEnabled: z.boolean().default(true),
});
export type SettingsInput = z.output<typeof settingsSchema>;
