import { isCurrencyCode } from '@/lib/currency/codes';
import { z } from 'zod';
import { MAX_SPLIT_PARTS } from '@/lib/payments/split';
import { BANK_ACCOUNT_TYPES, BANK_CODES } from '@/lib/treasury/banks';

export const PAYMENT_METHOD_TYPES = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'CHEQUE', 'OTRO'] as const;

export const PAYMENT_METHOD_TYPE_LABELS: Record<(typeof PAYMENT_METHOD_TYPES)[number], string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  TARJETA_DEBITO: 'Tarjeta de Débito',
  TARJETA_CREDITO: 'Tarjeta de Crédito',
  CHEQUE: 'Cheque',
  OTRO: 'Otro',
};

export const registerPaymentSchema = z.object({
  /** Monto en la unidad menor de la moneda base. Se omite cuando se paga en otra moneda (`currency` + `foreignAmount`). */
  amount: z.number().int('El monto debe ser un número entero').positive('El monto debe ser mayor a cero').optional(),
  /** Moneda en que se paga si NO es la base; el servidor valoriza el monto y fija el tipo de cambio. */
  currency: z.string().refine(isCurrencyCode, 'Moneda no reconocida').optional(),
  /** Monto pagado en la unidad menor de `currency`. */
  foreignAmount: z.number().int('El monto debe ser un número entero').positive('El monto debe ser mayor a cero').optional(),
  paymentMethod: z.enum(PAYMENT_METHOD_TYPES, 'Selecciona una forma de pago'),
  paymentDate: z.string().optional(),
  referenceNumber: z.string().optional(),
  bankAccount: z.string().optional(),
  /** Cuenta bancaria propia por la que entra o sale (para conciliar). */
  bankAccountId: z.string().optional(),
  /**
   * Línea de presupuesto (módulo `hasBudgets`) a la que se carga un pago a
   * proveedor. Los cobros la ignoran: una línea es siempre de gasto.
   */
  budgetLineId: z.string().trim().min(1).max(40).optional(),
  notes: z.string().optional(),
}).superRefine((value, ctx) => {
  if (value.currency) {
    if (!value.foreignAmount) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['foreignAmount'], message: 'Ingrese el monto en esa moneda' });
  } else if (value.amount === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['amount'], message: 'Ingrese un monto válido' });
  }
});

export type RegisterPaymentInput = z.infer<typeof registerPaymentSchema>;

/** Una parte de un pago con varios medios. Siempre en la moneda base. */
export const splitPaymentPartSchema = z.object({
  amount: z.number().int('El monto debe ser un número entero').positive('Cada medio de pago debe tener un monto mayor a cero').max(100_000_000_000, 'Monto demasiado alto'),
  paymentMethod: z.enum(PAYMENT_METHOD_TYPES, 'Selecciona una forma de pago'),
  referenceNumber: z.string().trim().max(60).optional(),
  /** Cuenta propia por la que entra o sale esta parte (no aplica al efectivo). */
  bankAccountId: z.string().optional(),
});

/**
 * Cobro o pago de UN documento con varios medios: cada parte se registra como
 * su propio `Payment` (con su asiento) y todas en una sola transacción.
 */
export const registerSplitPaymentSchema = z.object({
  parts: z.array(splitPaymentPartSchema).min(2, 'Indica al menos dos medios de pago').max(MAX_SPLIT_PARTS, `Máximo ${MAX_SPLIT_PARTS} medios de pago en un mismo pago`),
  paymentDate: z.string().optional(),
  bankAccount: z.string().optional(),
  budgetLineId: z.string().trim().min(1).max(40).optional(),
  notes: z.string().optional(),
});

export type RegisterSplitPaymentInput = z.infer<typeof registerSplitPaymentSchema>;

// ─── Ola 3: bancos, cheques, nóminas y cobranza ──────────────────────────────


const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const clpAmount = z.number().int('El monto debe ser un número entero').positive('El monto debe ser mayor a cero').max(100_000_000_000, 'Monto demasiado alto');

export const bankAccountSchema = z.object({
  name: z.string().trim().min(2, 'Ponle un nombre (ej. Cuenta corriente Santander)').max(80, 'Máximo 80 caracteres'),
  bankCode: z.enum(BANK_CODES, 'Selecciona el banco'),
  accountType: z.enum(BANK_ACCOUNT_TYPES, 'Selecciona el tipo de cuenta'),
  accountNumber: z.string().trim().regex(/^[\d-]{4,24}$/, 'Número de cuenta inválido (solo dígitos)'),
  openingBalance: z.number().int('El saldo debe ser un número entero').min(-100_000_000_000).max(100_000_000_000),
  openingDate: z.union([z.literal(''), isoDate]).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export type BankAccountFormInput = z.infer<typeof bankAccountSchema>;

export const BANK_LINE_IGNORE_REASONS = ['Comisión bancaria', 'Intereses', 'Impuesto (ITE/timbres)', 'Traspaso entre cuentas propias', 'Aporte o retiro de socios', 'Otro'] as const;

export const bankLineIgnoreSchema = z.object({
  reason: z.string().trim().min(3, 'Indica el motivo').max(200, 'Máximo 200 caracteres'),
});

export const bankLineMatchSchema = z.object({
  paymentIds: z.array(z.string().min(1)).min(1, 'Selecciona al menos un cobro o pago').max(50),
});

export const bankLineRegisterSchema = z.object({
  allocations: z
    .array(z.object({ documentId: z.string().min(1), amount: clpAmount }))
    .min(1, 'Elige al menos un documento')
    .max(50),
});

export const CHEQUE_STATUS_LABELS = {
  RECEIVED: { PORTFOLIO: 'En cartera', DEPOSITED: 'Depositado', CLEARED: 'Cobrado', BOUNCED: 'Protestado', VOIDED: 'Anulado' },
  ISSUED: { PORTFOLIO: 'Girado', DEPOSITED: 'Girado', CLEARED: 'Cobrado', BOUNCED: 'Protestado', VOIDED: 'Anulado' },
} as const;

export const chequeSchema = z
  .object({
    direction: z.enum(['RECEIVED', 'ISSUED']),
    number: z.string().trim().regex(/^\d{1,12}$/, 'N° de cheque inválido (solo dígitos)'),
    bankCode: z.enum(BANK_CODES, 'Selecciona el banco del cheque'),
    drawerName: z.string().trim().max(120).optional(),
    drawerRut: z.string().trim().max(20).optional(),
    contactId: z.string().optional(),
    amount: clpAmount,
    issueDate: isoDate,
    dueDate: isoDate,
    documentId: z.string().optional(),
    bankAccountId: z.string().optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((value) => value.dueDate >= value.issueDate, { message: 'La fecha de cobro no puede ser anterior a la de emisión', path: ['dueDate'] })
  .refine((value) => value.direction === 'RECEIVED' || !!value.bankAccountId, { message: 'Indica de qué cuenta se giró', path: ['bankAccountId'] })
  .refine((value) => !!value.documentId || !!value.contactId, { message: 'Indica el documento que paga o, al menos, el cliente/proveedor', path: ['contactId'] });

export type ChequeFormInput = z.infer<typeof chequeSchema>;

export const chequeReasonSchema = z.object({ reason: z.string().trim().min(3, 'Indica el motivo').max(200, 'Máximo 200 caracteres') });

export const PAYMENT_BATCH_STATUS_LABELS = { DRAFT: 'Por pagar', PAID: 'Pagada', CANCELLED: 'Anulada' } as const;

export const paymentBatchSchema = z.object({
  bankAccountId: z.string().min(1, 'Selecciona la cuenta de origen'),
  paymentDate: isoDate,
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(z.object({ purchaseDocumentId: z.string().min(1), amount: clpAmount }))
    .min(1, 'Elige al menos una factura')
    .max(500, 'Máximo 500 facturas por nómina')
    .refine((items) => new Set(items.map((item) => item.purchaseDocumentId)).size === items.length, 'Una factura aparece dos veces'),
});

export const COLLECTION_NOTE_KINDS = ['CALL', 'EMAIL', 'VISIT', 'WHATSAPP', 'PROMISE', 'NOTE'] as const;

export const COLLECTION_NOTE_LABELS: Record<(typeof COLLECTION_NOTE_KINDS)[number], string> = {
  CALL: 'Llamado',
  EMAIL: 'Correo',
  VISIT: 'Visita',
  WHATSAPP: 'WhatsApp',
  PROMISE: 'Promesa de pago',
  NOTE: 'Nota',
};

export const collectionNoteSchema = z
  .object({
    contactId: z.string().min(1),
    salesDocumentId: z.string().optional(),
    kind: z.enum(COLLECTION_NOTE_KINDS),
    note: z.string().trim().min(3, 'Describe la gestión').max(1000, 'Máximo 1000 caracteres'),
    promiseDate: z.union([z.literal(''), isoDate]).optional(),
    promiseAmount: z.number().int().positive().optional(),
  })
  .refine((value) => value.kind !== 'PROMISE' || !!value.promiseDate, { message: 'Indica la fecha comprometida', path: ['promiseDate'] });

export const collectionSettingsSchema = z.object({
  enabled: z.boolean(),
  days: z.array(z.number().int().min(-30, 'Máximo 30 días antes').max(180, 'Máximo 180 días después')).max(8, 'Máximo 8 recordatorios'),
});

// ─── Egresos de Tesorería ────────────────────────────────────────────────────

const outflowId = z
  .string()
  .trim()
  .max(40)
  .nullable()
  .optional()
  .transform((v) => (v ? v : null));
const outflowText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const outflowSchema = z.object({
  kind: z.enum(['EXPENSE', 'TRANSFER'], { message: 'Elige el tipo de egreso' }),
  /** Día calendario "YYYY-MM-DD". */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
  amount: z.number({ message: 'Escribe el monto' }).int('El monto debe ser un número entero').min(1, 'El monto debe ser mayor a 0').max(2_147_483_647, 'Monto demasiado alto'),
  concept: z.string().trim().min(3, 'Escribe el motivo del egreso').max(160),
  method: z.enum(PAYMENT_METHOD_TYPES).default('TRANSFERENCIA'),
  fromBankAccountId: outflowId,
  toBankAccountId: outflowId,
  expenseAccountId: outflowId,
  counterpartyName: outflowText(120),
  counterpartyRut: outflowText(20),
  /** Trazabilidad opcional. */
  operationRef: outflowText(60),
  traceNote: outflowText(300),
  sources: z
    .array(z.object({ billingPaymentId: z.string().trim().min(1).max(40), amount: z.number().int().min(1).max(2_147_483_647) }))
    .max(200, 'Máximo 200 cobros por egreso')
    .default([]),
});
export type OutflowInput = z.input<typeof outflowSchema>;
export type OutflowData = z.output<typeof outflowSchema>;

export const voidOutflowSchema = z.object({ reason: z.string().trim().min(3, 'Cuenta brevemente por qué se anula').max(200) });
