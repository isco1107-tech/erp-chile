import { z } from 'zod';
import { BANK_CODES } from '@/lib/treasury/banks';
import { validateRut } from '@/lib/chile/rut';

/**
 * Medios de pago aceptados en el mostrador. Todos son valores del enum
 * `PaymentMethodType` (sin migración). En un POS no existe el crédito a 30
 * días, y separar débito de crédito importa para el arqueo (ninguno entra al
 * cajón).
 * - `CHEQUE`: el cheque recibido queda en la cartera de Tesorería
 *   (`Cheque` RECEIVED) atado a su cobro, para depositarlo o protestarlo.
 * - `OTRO`: cualquier medio que se cobra fuera del POS y que el cajero nombra
 *   (billetera digital, gift card, vale de alimentación). El POS no se conecta
 *   con ninguno: solo deja escrito cuál fue.
 */
export const POS_PAYMENT_METHODS = ['EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'CHEQUE', 'OTRO'] as const;

export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number];

export const POS_PAYMENT_METHOD_LABELS: Record<PosPaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  TARJETA_DEBITO: 'Débito',
  TARJETA_CREDITO: 'Crédito',
  TRANSFERENCIA: 'Transferencia',
  CHEQUE: 'Cheque',
  OTRO: 'Otro medio',
};

/**
 * Medios con que se cobra una DEUDA en caja («Cobrar fiado»). Sin cheque ni
 * «otro medio»: esos piden datos propios que ese cobro no recoge.
 */
export const POS_DEBT_PAYMENT_METHODS = ['EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA'] as const;
export type PosDebtPaymentMethod = (typeof POS_DEBT_PAYMENT_METHODS)[number];

/** Medios que viajan SIEMPRE como parte de `payments` (llevan datos propios: el cheque o el nombre del medio). */
export const DETAILED_TENDER_METHODS: readonly string[] = ['CHEQUE', 'OTRO'];

/** Sugerencias para «Otro medio»: solo nombres, el POS no se conecta con ninguno. */
export const OTHER_TENDER_SUGGESTIONS = ['Mercado Pago', 'MACH', 'Tenpo', 'Gift card', 'Pluxee (Sodexo)', 'Edenred', 'Amipass', 'Junaeb'] as const;

/** Cuántos días hacia adelante se acepta un cheque a fecha (más que eso es casi siempre un error de tipeo). */
export const MAX_CHEQUE_DAYS_AHEAD = 366;

/** Solo el efectivo entra físicamente al cajón y por tanto afecta el arqueo. */
export const CASH_PAYMENT_METHODS: PosPaymentMethod[] = ['EFECTIVO'];

/**
 * `SalesDocument.paymentMethod` de una boleta pagada con dos o más medios
 * distintos. El detalle de cada parte vive en sus filas `Payment` (una por
 * medio); el documento solo dice que fue «varios medios».
 */
export const MIXED_PAYMENT_METHOD = 'MIXTO';

/**
 * Fiado: la parte que el cliente queda debiendo. No es un medio de pago (no
 * genera `Payment`): deja la boleta con saldo en Cuentas por Cobrar. Solo para
 * clientes con «límite de crédito» configurado en su ficha.
 */
export const POS_CREDIT_METHOD = 'FIADO';

/** Lo que puede pagar una parte de una venta de caja: los medios de pago y el fiado. */
export const POS_TENDER_METHODS = [...POS_PAYMENT_METHODS, POS_CREDIT_METHOD] as const;
export type PosTenderMethod = (typeof POS_TENDER_METHODS)[number];

export const POS_TENDER_METHOD_LABELS: Record<PosTenderMethod, string> = { ...POS_PAYMENT_METHOD_LABELS, FIADO: 'Fiado' };

/** Etiqueta para mostrar el medio guardado en una boleta, incluido el pago con varios medios. */
export function posPaymentMethodLabel(method: string): string {
  if (method === MIXED_PAYMENT_METHOD) return 'Varios medios';
  if (method === POS_CREDIT_METHOD) return 'Fiado';
  return (POS_PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
}

/** Etiqueta de UNA parte del cobro: «Otro medio» muestra el nombre que escribió el cajero. */
export function posTenderLabel(tender: { method: string; detail?: string | null }): string {
  const detail = tender.detail?.trim();
  if (tender.method === 'OTRO' && detail) return detail;
  return posPaymentMethodLabel(tender.method);
}

/** Máximo de partes en un mismo cobro: suficiente para «efectivo + dos tarjetas + transferencia». */
export const MAX_TENDERS = 5;

export const openShiftSchema = z.object({
  cashRegisterId: z.string().min(1, 'Seleccione una caja'),
  initialAmount: z
    .number()
    .int('El monto inicial debe ser un número entero')
    .min(0, 'El monto inicial no puede ser negativo').max(2_147_483_647, 'El monto supera el máximo permitido'),
  openingNotes: z.string().max(300).optional().or(z.literal('')),
});

export type OpenShiftInput = z.infer<typeof openShiftSchema>;

export const closeShiftSchema = z.object({
  // Lo que el cajero cuenta físicamente. El esperado NO lo envía el cliente: se
  // recalcula en el servidor, o el descuadre sería declarable por quien lo causa.
  actualAmount: z
    .number()
    .int('El monto contado debe ser un número entero')
    .min(0, 'El monto contado no puede ser negativo').max(2_147_483_647, 'El monto supera el máximo permitido'),
  closingNotes: z.string().trim().max(500).optional().or(z.literal('')),
  /**
   * Lo que dice el cierre del terminal de pagos o la cartola, por medio que no
   * entra al cajón. Opcional y solo informativo: se compara con lo registrado
   * en el turno y queda en el comprobante, pero no genera asiento (el banco se
   * concilia aparte).
   */
  declaredTenders: z
    .object({
      TARJETA_DEBITO: z.number().int().min(0).max(2_147_483_647).optional(),
      TARJETA_CREDITO: z.number().int().min(0).max(2_147_483_647).optional(),
      TRANSFERENCIA: z.number().int().min(0).max(2_147_483_647).optional(),
      /** Suma de los cheques que hay en el cajón. */
      CHEQUE: z.number().int().min(0).max(2_147_483_647).optional(),
      /** Lo que informan las otras plataformas (billeteras, vales, gift cards). */
      OTRO: z.number().int().min(0).max(2_147_483_647).optional(),
    })
    .optional(),
});

export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const cashMovementSchema = z.object({
  type: z.enum(['INFLOW', 'OUTFLOW']),
  amount: z.number().int('El monto debe ser un número entero').positive('El monto debe ser mayor a cero').max(2_147_483_647, 'El monto supera el máximo permitido'),
  reason: z.string().trim().min(3, 'Indique el motivo del movimiento').max(200),
  idempotencyKey: z.string().min(1).max(100).optional(),
});

export type CashMovementInput = z.infer<typeof cashMovementSchema>;

// `unitPrice`/`discountPercent` quedan opcionales a propósito: el terminal
// (`PosTerminal.tsx`) no los envía, y `pos.service.ts` los ignora siempre —
// el precio y el descuento los pone el servidor desde el catálogo, nunca el
// cliente (evitaría vender a $1 desde la consola del navegador). Exigirlos
// aquí bloqueaba toda venta de mostrador con "Datos inválidos" antes de
// llegar al servicio.
export const posSaleItemSchema = z.object({
  productId: z.string().min(1, 'Producto inválido'),
  quantity: z.number().positive('La cantidad debe ser mayor a cero'),
  unitPrice: z.number().int('El precio debe ser un número entero').min(0, 'El precio no puede ser negativo').optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  /** Series de las unidades vendidas (una por unidad) si el producto se controla por serie. */
  serials: z.array(z.string().trim().min(1).max(64)).max(500).optional(),
});

/**
 * Datos del cheque que entrega el cliente. Quedan en la cartera de Tesorería:
 * el número y el banco para depositarlo, la fecha de cobro (hoy si es «al
 * día») y quién lo giró, porque a ESA persona se le cobra si el banco lo
 * protesta. El RUT del girador es obligatorio y se valida (Módulo 11).
 */
export const posChequeSchema = z.object({
  number: z.string().trim().regex(/^\d{1,12}$/, 'El N° de cheque son solo dígitos (hasta 12)'),
  bankCode: z.enum(BANK_CODES, 'Elige el banco del cheque'),
  /** Fecha desde la que se puede cobrar (AAAA-MM-DD). */
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de cobro del cheque inválida'),
  drawerRut: z
    .string()
    .trim()
    .min(3, 'Indica el RUT de quien gira el cheque')
    .max(20, 'RUT inválido')
    .refine((value) => validateRut(value), 'El RUT de quien gira el cheque no es válido'),
  drawerName: z.string().trim().max(120, 'El nombre es muy largo').optional().or(z.literal('')),
});

export type PosChequeInput = z.infer<typeof posChequeSchema>;

/** Una parte del cobro: cuánto se pagó con un medio. */
export const posTenderSchema = z
  .object({
    method: z.enum(POS_TENDER_METHODS, 'Medio de pago inválido'),
    amount: z.number().int('El monto debe ser un número entero').positive('Cada parte del pago debe ser mayor a cero').max(2_147_483_647, 'El monto supera el máximo permitido'),
    /** N° de operación o código de autorización del voucher (opcional), para cuadrar con el terminal. */
    authCode: z.string().trim().max(40, 'El código de autorización es muy largo').optional().or(z.literal('')),
    /** Solo con «Otro medio»: cuál fue (p. ej. «Mercado Pago», «Gift card»). */
    detail: z.string().trim().max(40, 'El nombre del medio es muy largo').optional().or(z.literal('')),
    /** Solo con «Cheque»: sus datos para la cartera. */
    cheque: posChequeSchema.optional(),
  })
  .superRefine((tender, ctx) => {
    if (tender.method === 'CHEQUE' && !tender.cheque) {
      ctx.addIssue({ code: 'custom', message: 'Completa los datos del cheque', path: ['cheque'] });
    }
    if (tender.method !== 'CHEQUE' && tender.cheque) {
      ctx.addIssue({ code: 'custom', message: 'Los datos de un cheque solo van con el medio Cheque', path: ['cheque'] });
    }
    if (tender.method === 'OTRO' && !tender.detail?.trim()) {
      ctx.addIssue({ code: 'custom', message: 'Indica qué medio usó el cliente (por ejemplo, Mercado Pago)', path: ['detail'] });
    }
  });

export type PosTender = z.infer<typeof posTenderSchema>;

export const posSaleSchema = z
  .object({
    items: z.array(posSaleItemSchema).min(1, 'Agregue al menos un producto'),
    /** Un solo medio por el total. Se omite cuando el cobro viene en `payments`. */
    paymentMethod: z.enum(POS_TENDER_METHODS, 'Selecciona una forma de pago').optional(),
    /**
     * Cobro con varios medios (p. ej. parte en efectivo y el resto con débito).
     * Las partes deben sumar exactamente el total que calcula el servidor; si
     * el precio cambió entretanto, la venta se rechaza para no registrar un
     * cobro distinto al que pasó por el terminal.
     */
    payments: z.array(posTenderSchema).min(1).max(MAX_TENDERS, `Máximo ${MAX_TENDERS} medios de pago por venta`).optional(),
    /** Efectivo entregado por el cliente; sirve para calcular el vuelto. */
    cashReceived: z.number().int().min(0).optional(),
    /** RUT opcional del cliente. Sin él la boleta va al receptor genérico del SII. */
    customerRut: z.string().optional().or(z.literal('')),
    idempotencyKey: z.string().min(1).max(100).optional(),
    /**
     * Venta cobrada SIN CONEXIÓN que la caja sube después (ADR 0022): cuándo
     * se cobró y el total que vio el cajero. Si el total del catálogo ya no
     * coincide, se rechaza en vez de registrar un monto distinto al cobrado.
     */
    offline: z
      .object({
        capturedAt: z.string().datetime({ message: 'Hora de la venta sin conexión inválida' }),
        expectedTotal: z.number().int().min(0).max(2_147_483_647),
      })
      .optional(),
  })
  .refine((data) => !data.offline || data.idempotencyKey !== undefined, {
    message: 'Una venta sin conexión necesita su clave para no duplicarse',
    path: ['idempotencyKey'],
  })
  .refine((data) => data.paymentMethod !== undefined || (data.payments?.length ?? 0) > 0, {
    message: 'Selecciona una forma de pago',
    path: ['paymentMethod'],
  })
  .refine((data) => data.paymentMethod === undefined || data.payments === undefined, {
    message: 'Indica un medio de pago o el detalle del pago, no ambos',
    path: ['payments'],
  })
  // Cheque y «otro medio» llevan sus datos en la parte del cobro: sin ellos no
  // hay cheque que dejar en cartera ni medio que nombrar en la boleta.
  .refine((data) => data.paymentMethod === undefined || !DETAILED_TENDER_METHODS.includes(data.paymentMethod), {
    message: 'Completa los datos de este medio de pago',
    path: ['paymentMethod'],
  })
  // Sin este refinamiento, omitir `cashReceived` saltaba por completo la
  // comprobación de "efectivo suficiente" del servicio y la venta se registraba
  // como pagada en efectivo sin que nadie hubiera entregado dinero.
  .refine(
    (data) => data.cashReceived !== undefined || !(data.paymentMethod === 'EFECTIVO' || data.payments?.some((tender) => tender.method === 'EFECTIVO')),
    { message: 'Indique el efectivo recibido para una venta en efectivo', path: ['cashReceived'] },
  );

export type PosSaleInput = z.infer<typeof posSaleSchema>;

/**
 * Cobro en caja de lo que un cliente debe (fiado y otras ventas a crédito). Se
 * aplica a sus documentos pendientes del más antiguo al más nuevo; el efectivo
 * entra al arqueo del turno donde se cobra.
 */
export const posDebtCollectionSchema = z
  .object({
    customerRut: z.string().trim().min(3, 'Indica el RUT del cliente').max(20, 'RUT inválido'),
    payments: z
      .array(
        z.object({
          method: z.enum(POS_DEBT_PAYMENT_METHODS, 'Medio de pago inválido'),
          amount: z.number().int('El monto debe ser un número entero').positive('Cada parte del pago debe ser mayor a cero').max(2_147_483_647, 'El monto supera el máximo permitido'),
          authCode: z.string().trim().max(40, 'El código de autorización es muy largo').optional().or(z.literal('')),
        }),
      )
      .min(1, 'Indica cuánto paga')
      .max(MAX_TENDERS, `Máximo ${MAX_TENDERS} medios de pago por cobro`),
    cashReceived: z.number().int().min(0).max(2_147_483_647).optional(),
    idempotencyKey: z.string().min(1).max(100).optional(),
  })
  .refine((data) => data.cashReceived !== undefined || !data.payments.some((tender) => tender.method === 'EFECTIVO'), {
    message: 'Indique el efectivo recibido',
    path: ['cashReceived'],
  });

export type PosDebtCollectionInput = z.infer<typeof posDebtCollectionSchema>;

export const cashRegisterCreateSchema = z.object({
  name: z.string().trim().min(2, 'El nombre de la caja es obligatorio').max(60),
  warehouseId: z.string().min(1, 'Seleccione la bodega desde la que descuenta stock'),
});

export type CashRegisterCreateInput = z.infer<typeof cashRegisterCreateSchema>;

/** Motivos habituales para abrir el cajón sin una venta; el cajero también puede escribir otro. */
export const DRAWER_OPEN_REASONS = ['Dar cambio', 'Error de cobro', 'Ingreso o retiro de efectivo'] as const;

/**
 * Abrir el cajón sin vender es la forma clásica de sacar efectivo sin rastro,
 * por eso exige un motivo y queda en la bitácora con la caja y el cajero.
 */
export const drawerOpenSchema = z.object({
  reason: z.string().trim().min(3, 'Indica el motivo para abrir el cajón').max(120, 'El motivo es muy largo'),
});

export type DrawerOpenInput = z.infer<typeof drawerOpenSchema>;

/**
 * Descartar una venta cobrada sin conexión (ADR 0022): el dinero ya entró al
 * cajón, así que borrarla del equipo queda en la bitácora con lo que se cobró.
 */
export const offlineDiscardSchema = z.object({
  saleKey: z.string().trim().min(1).max(100),
  originalShiftId: z.string().trim().min(1).max(100),
  capturedAt: z.string().datetime({ message: 'Hora de la venta sin conexión inválida' }),
  total: z.number().int().min(0).max(2_147_483_647),
  methodLabel: z.string().max(200),
  problem: z.string().max(500).optional(),
});

export type OfflineDiscardInput = z.infer<typeof offlineDiscardSchema>;
