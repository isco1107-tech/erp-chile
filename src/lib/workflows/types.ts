import type { WorkflowActionType, WorkflowTriggerEvent } from '@prisma/client';

export type { WorkflowActionType, WorkflowTriggerEvent } from '@prisma/client';

/**
 * Contrato compartido del motor de automatizaciones: el schema de Prisma
 * guarda `conditions`/`actions` como `Json` (ver prisma/schema.prisma), estos
 * tipos son la forma que la aplicación exige adentro de ese JSON. Zod
 * (`src/modules/automation/schema.ts`) valida contra estos mismos tipos al
 * guardar; el motor (`engine.ts`) confía en que lo que lee ya pasó por Zod.
 */

export type WorkflowEventPayloadValue = string | number | boolean | null;
export type WorkflowEventPayload = Record<string, WorkflowEventPayloadValue>;

export type WorkflowConditionOperator = 'equals' | 'not_equals' | 'greater_than' | 'greater_or_equal' | 'less_than' | 'less_or_equal' | 'contains';

export interface WorkflowCondition {
  field: string;
  operator: WorkflowConditionOperator;
  /** Siempre texto en el formulario — el evaluador decide si compara como número. */
  value: string;
}

export interface WorkflowActionSendEmail {
  type: 'SEND_EMAIL';
  /** Dirección literal o plantilla `{{campo}}` resuelta contra el payload (ej. `{{buyerEmail}}`). */
  to: string;
  subject: string;
  body: string;
}

export interface WorkflowActionCreateNotification {
  type: 'CREATE_NOTIFICATION';
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  /** Ruta interna opcional a la que apunta la notificación en la campanita. */
  href?: string;
}

export interface WorkflowActionCallWebhook {
  type: 'CALL_WEBHOOK';
  url: string;
}

export type WorkflowActionConfig = WorkflowActionSendEmail | WorkflowActionCreateNotification | WorkflowActionCallWebhook;

export interface WorkflowActionResult {
  type: WorkflowActionType;
  success: boolean;
  detail: string;
}

export interface WorkflowTriggerFieldDefinition {
  field: string;
  label: string;
  /** Orienta al evaluador y a la UI (número vs texto) — no cambia cómo se guarda el valor de la condición. */
  kind: 'string' | 'number' | 'boolean';
}

export interface WorkflowTriggerDefinition {
  event: WorkflowTriggerEvent;
  label: string;
  description: string;
  fields: WorkflowTriggerFieldDefinition[];
}

/**
 * Metadata de cada disparador: alimenta tanto el selector de condiciones en
 * la UI (qué campos existen para ese evento) como la documentación en
 * pantalla. Si se agrega un disparador nuevo al enum de Prisma, agregarlo
 * aquí también — si no, el motor lo emite pero la UI no deja crear reglas
 * para él.
 */
export const WORKFLOW_TRIGGER_DEFINITIONS: Record<WorkflowTriggerEvent, WorkflowTriggerDefinition> = {
  SALE_ISSUED: {
    event: 'SALE_ISSUED',
    label: 'Venta emitida',
    description: 'Se emitió un documento de venta (factura, boleta, guía, nota de crédito o débito).',
    fields: [
      { field: 'documentId', label: 'ID del documento', kind: 'string' },
      { field: 'dteType', label: 'Tipo de documento', kind: 'string' },
      { field: 'folio', label: 'Folio', kind: 'number' },
      { field: 'contactId', label: 'ID del cliente', kind: 'string' },
      { field: 'contactName', label: 'Nombre del cliente', kind: 'string' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
      { field: 'paymentMethod', label: 'Forma de pago', kind: 'string' },
      { field: 'isDte', label: 'Tiene timbre SII', kind: 'boolean' },
    ],
  },
  SALE_CANCELLED: {
    event: 'SALE_CANCELLED',
    label: 'Venta anulada',
    description: 'Se anuló un documento de venta previamente emitido.',
    fields: [
      { field: 'documentId', label: 'ID del documento', kind: 'string' },
      { field: 'dteType', label: 'Tipo de documento', kind: 'string' },
      { field: 'folio', label: 'Folio', kind: 'number' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
      { field: 'reason', label: 'Motivo', kind: 'string' },
    ],
  },
  PURCHASE_PENDING_APPROVAL: {
    event: 'PURCHASE_PENDING_APPROVAL',
    label: 'Compra pendiente de aprobación',
    description: 'Una compra superó el monto configurado para requerir aprobación.',
    fields: [
      { field: 'documentId', label: 'ID del documento', kind: 'string' },
      { field: 'contactName', label: 'Proveedor', kind: 'string' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
    ],
  },
  STOCK_BELOW_MINIMUM: {
    event: 'STOCK_BELOW_MINIMUM',
    label: 'Stock bajo el mínimo',
    description: 'El stock total de un producto cayó a su mínimo configurado o por debajo.',
    fields: [
      { field: 'sku', label: 'SKU', kind: 'string' },
      { field: 'productName', label: 'Producto', kind: 'string' },
      { field: 'totalStock', label: 'Stock actual', kind: 'number' },
      { field: 'minStock', label: 'Mínimo configurado', kind: 'number' },
    ],
  },
  RECEIVABLE_OVERDUE: {
    event: 'RECEIVABLE_OVERDUE',
    label: 'Cuenta por cobrar vencida',
    description: 'Un documento de venta a crédito venció sin pagarse.',
    fields: [
      { field: 'folio', label: 'Folio', kind: 'string' },
      { field: 'contactName', label: 'Cliente', kind: 'string' },
      { field: 'pendingAmount', label: 'Monto pendiente', kind: 'number' },
      { field: 'daysOverdue', label: 'Días de atraso', kind: 'number' },
    ],
  },
  DTE_FOLIOS_LOW: {
    event: 'DTE_FOLIOS_LOW',
    label: 'Folios del SII por agotarse',
    description: 'Un rango de folios autorizados (CAF) quedó con pocos folios disponibles.',
    fields: [
      { field: 'dteType', label: 'Tipo de documento', kind: 'string' },
      { field: 'remaining', label: 'Folios restantes', kind: 'number' },
    ],
  },
  CANDIDATE_REGISTERED: {
    event: 'CANDIDATE_REGISTERED',
    label: 'Candidata inscrita',
    description: 'Se recibió una nueva postulación en el formulario público de candidatas.',
    fields: [
      { field: 'candidateId', label: 'ID de la candidata', kind: 'string' },
      { field: 'fullName', label: 'Nombre completo', kind: 'string' },
      { field: 'projectId', label: 'ID del proyecto', kind: 'string' },
      { field: 'projectName', label: 'Proyecto', kind: 'string' },
    ],
  },
  TICKET_PURCHASE_CONFIRMED: {
    event: 'TICKET_PURCHASE_CONFIRMED',
    label: 'Compra de entradas confirmada',
    description: 'Se confirmó el pago de una orden de compra de entradas.',
    fields: [
      { field: 'saleId', label: 'ID de la venta', kind: 'string' },
      { field: 'buyerName', label: 'Comprador', kind: 'string' },
      { field: 'buyerEmail', label: 'Correo del comprador', kind: 'string' },
      { field: 'ticketTypeName', label: 'Tipo de entrada', kind: 'string' },
      { field: 'quantity', label: 'Cantidad', kind: 'number' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
    ],
  },
  VOTE_ORDER_PAID: {
    event: 'VOTE_ORDER_PAID',
    label: 'Votación pagada',
    description: 'Se confirmó el pago de una orden de votos del público.',
    fields: [
      { field: 'orderId', label: 'ID de la orden', kind: 'string' },
      { field: 'candidateName', label: 'Candidata votada', kind: 'string' },
      { field: 'voteCount', label: 'Cantidad de votos', kind: 'number' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
    ],
  },
  SPONSORSHIP_SIGNED: {
    event: 'SPONSORSHIP_SIGNED',
    label: 'Auspicio firmado',
    description: 'Un contrato de auspicio quedó con la firma completa.',
    fields: [
      { field: 'contractId', label: 'ID del contrato', kind: 'string' },
      { field: 'sponsorName', label: 'Auspiciador', kind: 'string' },
      { field: 'totalAmount', label: 'Monto del contrato', kind: 'number' },
    ],
  },
  OPPORTUNITY_WON: {
    event: 'OPPORTUNITY_WON',
    label: 'Oportunidad ganada (CRM)',
    description: 'Una oportunidad del embudo comercial se marcó como ganada.',
    fields: [
      { field: 'opportunityId', label: 'ID de la oportunidad', kind: 'string' },
      { field: 'title', label: 'Oportunidad', kind: 'string' },
      { field: 'clientName', label: 'Cliente', kind: 'string' },
      { field: 'amount', label: 'Monto', kind: 'number' },
      { field: 'ownerName', label: 'Vendedor', kind: 'string' },
    ],
  },
  EXPENSE_REPORT_SUBMITTED: {
    event: 'EXPENSE_REPORT_SUBMITTED',
    label: 'Rendición de gastos enviada',
    description: 'Un colaborador envió una rendición de gastos para aprobación.',
    fields: [
      { field: 'reportId', label: 'ID de la rendición', kind: 'string' },
      { field: 'title', label: 'Rendición', kind: 'string' },
      { field: 'submitterName', label: 'Rendida por', kind: 'string' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
      { field: 'itemCount', label: 'Cantidad de gastos', kind: 'number' },
    ],
  },
  LEAVE_REQUESTED: {
    event: 'LEAVE_REQUESTED',
    label: 'Solicitud de vacaciones o permiso',
    description: 'Se registró una solicitud de vacaciones, licencia o permiso que espera aprobación.',
    fields: [
      { field: 'requestId', label: 'ID de la solicitud', kind: 'string' },
      { field: 'employeeName', label: 'Trabajador', kind: 'string' },
      { field: 'type', label: 'Tipo', kind: 'string' },
      { field: 'businessDays', label: 'Días hábiles', kind: 'number' },
      { field: 'startDate', label: 'Desde', kind: 'string' },
    ],
  },
  PAYROLL_CLOSED: {
    event: 'PAYROLL_CLOSED',
    label: 'Remuneraciones del mes cerradas',
    description: 'Se cerró un período de remuneraciones y sus liquidaciones quedaron congeladas.',
    fields: [
      { field: 'periodLabel', label: 'Período', kind: 'string' },
      { field: 'employeeCount', label: 'Trabajadores', kind: 'number' },
      { field: 'totalNetPay', label: 'Total líquido a pagar', kind: 'number' },
      { field: 'totalEmployerCost', label: 'Costo empresa', kind: 'number' },
    ],
  },
  CRM_LEAD_RECEIVED: {
    event: 'CRM_LEAD_RECEIVED',
    label: 'Prospecto de auspicio desde el sitio del certamen',
    description: 'Una marca completó el formulario "Quiero auspiciar" del micrositio público y quedó como oportunidad en el CRM.',
    fields: [
      { field: 'opportunityId', label: 'ID de la oportunidad', kind: 'string' },
      { field: 'projectName', label: 'Certamen', kind: 'string' },
      { field: 'companyName', label: 'Marca / empresa', kind: 'string' },
      { field: 'contactName', label: 'Nombre de contacto', kind: 'string' },
      { field: 'contactEmail', label: 'Correo de contacto', kind: 'string' },
      { field: 'packageName', label: 'Plan de interés', kind: 'string' },
    ],
  },
  INSTALLMENT_PAID: {
    event: 'INSTALLMENT_PAID',
    label: 'Cuota pagada',
    description: 'Se aplicó un pago a cuotas de un plan de pago, en línea (Khipu) o registrado a mano.',
    fields: [
      { field: 'paymentPlanId', label: 'ID del plan de pago', kind: 'string' },
      { field: 'candidateName', label: 'Beneficiaria', kind: 'string' },
      { field: 'amount', label: 'Monto pagado', kind: 'number' },
      { field: 'channel', label: 'Canal (ONLINE o MANUAL)', kind: 'string' },
      { field: 'payerEmail', label: 'Correo del pagador (solo en línea)', kind: 'string' },
    ],
  },
  PROMISSORY_NOTE_PAID: {
    event: 'PROMISSORY_NOTE_PAID',
    label: 'Pagaré pagado',
    description: 'Un pagaré quedó pagado por completo.',
    fields: [
      { field: 'noteId', label: 'ID del pagaré', kind: 'string' },
      { field: 'contactName', label: 'Deudor', kind: 'string' },
      { field: 'amount', label: 'Monto', kind: 'number' },
    ],
  },
  FEE_DOCUMENT_PAID: {
    event: 'FEE_DOCUMENT_PAID',
    label: 'Boleta de honorarios pagada',
    description: 'Se marcó como pagada una boleta de honorarios.',
    fields: [
      { field: 'feeDocumentId', label: 'ID de la boleta', kind: 'string' },
      { field: 'folioNumber', label: 'Folio', kind: 'string' },
      { field: 'contactName', label: 'Prestador', kind: 'string' },
      { field: 'netToPay', label: 'Líquido pagado', kind: 'number' },
    ],
  },
  CASH_SHIFT_CLOSED: {
    event: 'CASH_SHIFT_CLOSED',
    label: 'Turno de caja cerrado',
    description: 'Se cerró un turno de caja con su arqueo. Para avisar solo descuadres, agrega la condición "Diferencia distinto de 0".',
    fields: [
      { field: 'shiftId', label: 'ID del turno', kind: 'string' },
      { field: 'cashRegisterName', label: 'Caja', kind: 'string' },
      { field: 'expectedAmount', label: 'Esperado', kind: 'number' },
      { field: 'actualAmount', label: 'Contado', kind: 'number' },
      { field: 'difference', label: 'Diferencia', kind: 'number' },
    ],
  },
  PURCHASE_REVIEWED: {
    event: 'PURCHASE_REVIEWED',
    label: 'Compra aprobada o rechazada',
    description: 'Una compra que esperaba aprobación fue aprobada o rechazada.',
    fields: [
      { field: 'documentId', label: 'ID de la compra', kind: 'string' },
      { field: 'folio', label: 'Folio', kind: 'string' },
      { field: 'contactName', label: 'Proveedor', kind: 'string' },
      { field: 'totalAmount', label: 'Total', kind: 'number' },
      { field: 'decision', label: 'Decisión (APPROVED o REJECTED)', kind: 'string' },
    ],
  },
  GOODS_RECEIPT_CREATED: {
    event: 'GOODS_RECEIPT_CREATED',
    label: 'Mercadería recibida',
    description: 'Se registró una recepción de mercadería contra una orden de compra.',
    fields: [
      { field: 'receiptId', label: 'ID de la recepción', kind: 'string' },
      { field: 'folio', label: 'Folio de la recepción', kind: 'number' },
      { field: 'orderId', label: 'ID de la orden de compra', kind: 'string' },
      { field: 'itemCount', label: 'Líneas recibidas', kind: 'number' },
      { field: 'fullyReceived', label: 'Orden completa', kind: 'boolean' },
    ],
  },
  LEAVE_REQUEST_REVIEWED: {
    event: 'LEAVE_REQUEST_REVIEWED',
    label: 'Vacaciones o permiso revisados',
    description: 'Una solicitud de vacaciones o permiso fue aprobada o rechazada.',
    fields: [
      { field: 'requestId', label: 'ID de la solicitud', kind: 'string' },
      { field: 'employeeName', label: 'Trabajador', kind: 'string' },
      { field: 'employeeEmail', label: 'Correo del trabajador', kind: 'string' },
      { field: 'decision', label: 'Decisión', kind: 'string' },
      { field: 'businessDays', label: 'Días hábiles', kind: 'number' },
    ],
  },
  LOT_EXPIRING: {
    event: 'LOT_EXPIRING',
    label: 'Lote por vencer',
    description: 'Un lote con saldo vence en 30 días, en 7, hoy, o venció ayer (se avisa en esos hitos, no a diario).',
    fields: [
      { field: 'sku', label: 'SKU', kind: 'string' },
      { field: 'productName', label: 'Producto', kind: 'string' },
      { field: 'lotNumber', label: 'Lote', kind: 'string' },
      { field: 'warehouseName', label: 'Bodega', kind: 'string' },
      { field: 'quantity', label: 'Saldo del lote', kind: 'number' },
      { field: 'daysToExpiry', label: 'Días para vencer (negativo = vencido)', kind: 'number' },
    ],
  },
  INVENTORY_COUNT_POSTED: {
    event: 'INVENTORY_COUNT_POSTED',
    label: 'Toma de inventario contabilizada',
    description: 'Se contabilizó una toma de inventario y el stock quedó ajustado a lo contado.',
    fields: [
      { field: 'countId', label: 'ID del conteo', kind: 'string' },
      { field: 'folio', label: 'N° de toma', kind: 'number' },
      { field: 'warehouseName', label: 'Bodega', kind: 'string' },
      { field: 'adjusted', label: 'Productos ajustados', kind: 'number' },
      { field: 'surplusValue', label: 'Sobrante valorizado', kind: 'number' },
      { field: 'shortageValue', label: 'Faltante valorizado', kind: 'number' },
    ],
  },
  PRODUCTION_ORDER_COMPLETED: {
    event: 'PRODUCTION_ORDER_COMPLETED',
    label: 'Orden de producción terminada',
    description: 'Se completó una orden de producción: los insumos se consumieron y el producto terminado entró a bodega.',
    fields: [
      { field: 'orderId', label: 'ID de la orden', kind: 'string' },
      { field: 'folio', label: 'N° de orden', kind: 'number' },
      { field: 'productName', label: 'Producto', kind: 'string' },
      { field: 'quantity', label: 'Cantidad producida', kind: 'number' },
      { field: 'totalCost', label: 'Costo total', kind: 'number' },
      { field: 'unitCost', label: 'Costo unitario', kind: 'number' },
    ],
  },
  SERVICE_TICKET_STATUS_CHANGED: {
    event: 'SERVICE_TICKET_STATUS_CHANGED',
    label: 'Orden de servicio cambió de estado',
    description: 'Una orden de servicio técnico avanzó de estado (por ejemplo, quedó lista para retiro). Útil para avisar al cliente con su enlace de seguimiento.',
    fields: [
      { field: 'ticketId', label: 'ID de la orden', kind: 'string' },
      { field: 'folio', label: 'N° de orden', kind: 'number' },
      { field: 'status', label: 'Estado nuevo', kind: 'string' },
      { field: 'statusLabel', label: 'Estado (texto)', kind: 'string' },
      { field: 'customerName', label: 'Cliente', kind: 'string' },
      { field: 'customerEmail', label: 'Correo del cliente', kind: 'string' },
      { field: 'equipment', label: 'Equipo', kind: 'string' },
      { field: 'trackingUrl', label: 'Enlace de seguimiento', kind: 'string' },
    ],
  },
  SERVICE_ESTIMATE_DECIDED: {
    event: 'SERVICE_ESTIMATE_DECIDED',
    label: 'Cliente respondió un presupuesto',
    description: 'El cliente aprobó o rechazó el presupuesto de su orden de servicio desde el enlace de seguimiento.',
    fields: [
      { field: 'folio', label: 'N° de orden', kind: 'number' },
      { field: 'approved', label: 'Aprobado', kind: 'boolean' },
    ],
  },
  WEB_SITE_MESSAGE_RECEIVED: {
    event: 'WEB_SITE_MESSAGE_RECEIVED',
    label: 'Mensaje o formulario desde un sitio web',
    description: 'Alguien completó un formulario (contacto, cotización, inscripción, reserva…) de un sitio web publicado. Útil para avisar al equipo o responder al instante; filtra por formulario o propósito con las condiciones.',
    fields: [
      { field: 'siteId', label: 'ID del sitio', kind: 'string' },
      { field: 'siteName', label: 'Sitio', kind: 'string' },
      { field: 'formTitle', label: 'Formulario', kind: 'string' },
      { field: 'purpose', label: 'Propósito (Contacto, Cotización, Inscripción…)', kind: 'string' },
      { field: 'destination', label: 'Dónde quedó en el ERP', kind: 'string' },
      { field: 'tag', label: 'Etiqueta del formulario', kind: 'string' },
      { field: 'senderName', label: 'Nombre de quien escribe', kind: 'string' },
      { field: 'senderEmail', label: 'Correo de quien escribe', kind: 'string' },
      { field: 'senderPhone', label: 'Teléfono', kind: 'string' },
      { field: 'message', label: 'Respuestas', kind: 'string' },
    ],
  },
  DEAD_STOCK_DETECTED: {
    event: 'DEAD_STOCK_DETECTED',
    label: 'Stock muerto detectado',
    description: 'Un producto con stock cumplió los días sin venderse configurados en Métricas de retail → Stock muerto (se avisa al cumplirlos y luego cada otro tanto, no a diario).',
    fields: [
      { field: 'sku', label: 'SKU', kind: 'string' },
      { field: 'productName', label: 'Producto', kind: 'string' },
      { field: 'warehouseName', label: 'Bodega', kind: 'string' },
      { field: 'stock', label: 'Stock detenido', kind: 'number' },
      { field: 'daysStopped', label: 'Días sin rotar', kind: 'number' },
      { field: 'neverSold', label: 'Nunca se ha vendido', kind: 'boolean' },
    ],
  },
  STORE_ORDER_PAID: {
    event: 'STORE_ORDER_PAID',
    label: 'Pedido de la tienda en línea pagado',
    description: 'Se confirmó el pago de un pedido de la tienda (por la pasarela o por tu equipo). Útil para avisar a bodega o crear una tarea de despacho; filtra por medio de pago, forma de entrega o monto con las condiciones.',
    fields: [
      { field: 'orderId', label: 'ID del pedido', kind: 'string' },
      { field: 'orderNumber', label: 'N° de pedido', kind: 'number' },
      { field: 'siteName', label: 'Sitio', kind: 'string' },
      { field: 'customerName', label: 'Comprador', kind: 'string' },
      { field: 'customerEmail', label: 'Correo del comprador', kind: 'string' },
      { field: 'totalAmount', label: 'Total pagado', kind: 'number' },
      { field: 'paymentProvider', label: 'Medio de pago (KHIPU, WEBPAY, TRANSFER, PAY_ON_PICKUP)', kind: 'string' },
      { field: 'deliveryMethod', label: 'Entrega (SHIPPING o PICKUP)', kind: 'string' },
      { field: 'itemCount', label: 'Unidades', kind: 'number' },
    ],
  },
  BUDGET_LINE_EXCEEDED: {
    event: 'BUDGET_LINE_EXCEEDED',
    label: 'Línea de presupuesto sobreejecutada',
    description: 'El gasto real cargado a una línea de presupuesto (pagos y rendiciones) pasó lo planificado. Se avisa una vez por línea; vuelve a avisar si baja de lo planificado (o se edita su monto) y lo vuelve a pasar.',
    fields: [
      { field: 'budgetId', label: 'ID del presupuesto', kind: 'string' },
      { field: 'budgetName', label: 'Presupuesto', kind: 'string' },
      { field: 'budgetLineId', label: 'ID de la línea', kind: 'string' },
      { field: 'category', label: 'Categoría de la línea', kind: 'string' },
      { field: 'plannedAmount', label: 'Planificado', kind: 'number' },
      { field: 'actualAmount', label: 'Gasto real', kind: 'number' },
      { field: 'overAmount', label: 'Exceso sobre lo planificado', kind: 'number' },
      { field: 'executionPercent', label: '% ejecutado', kind: 'number' },
    ],
  },
};

export const WORKFLOW_ACTION_TYPE_LABELS: Record<WorkflowActionType, string> = {
  SEND_EMAIL: 'Enviar correo',
  CREATE_NOTIFICATION: 'Crear notificación interna',
  CALL_WEBHOOK: 'Llamar un webhook',
};

export const WORKFLOW_CONDITION_OPERATOR_LABELS: Record<WorkflowConditionOperator, string> = {
  equals: 'es igual a',
  not_equals: 'es distinto de',
  greater_than: 'es mayor que',
  greater_or_equal: 'es mayor o igual que',
  less_than: 'es menor que',
  less_or_equal: 'es menor o igual que',
  contains: 'contiene',
};
