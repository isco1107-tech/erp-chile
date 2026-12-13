import { buildResetPlan, type ForeignKey, type ResetPlan } from './core';

/**
 * Borrado POR CATEGORÍAS de los datos de una empresa (solicitud del administrador en Aether, aprobada en la
 * Supersuite; ADR 0019). Es el hermano fino de `empresa.reiniciar`: en vez de vaciar todo lo que no es
 * configuración, la empresa elige qué grupos de datos quiere perder.
 *
 * Este archivo es PURO (sin base de datos): decide qué tablas pertenece a cada categoría y, dada una
 * selección, calcula el alcance real a partir de las llaves foráneas. Dos reglas lo hacen seguro:
 *
 *  1. Toda tabla con `companyId` está en UNA categoría o en `PROTECTED_TABLES` (lo que nunca se borra por
 *     categoría). `tests/company-erasure-categories.test.ts` lo exige contra el esquema de Prisma: un modelo
 *     nuevo no compila su CI hasta que se decide dónde va.
 *  2. Borrar una tabla arrastra a todas las que dependen de ella (llave que bloquea o cascada). El alcance se
 *     calcula SIEMPRE desde las llaves foráneas, nunca a mano, y se le muestra completo a quien pide y a quien
 *     aprueba. Si lo arrastrado incluye una tabla protegida, la selección se rechaza entera.
 */

export interface ErasureCategory {
  /** Estable: viaja en la solicitud, en la orden y en la bitácora. No cambiar un id existente. */
  id: string;
  label: string;
  /** Qué datos son, en las palabras de quien administra la empresa. */
  description: string;
  /** Qué pasa con el resto de la empresa si se borra (se muestra antes de pedirlo). */
  impact: string;
  tables: readonly string[];
}

export const ERASURE_CATEGORIES: readonly ErasureCategory[] = [
  {
    id: 'comprobantes',
    label: 'Comprobantes y documentos comerciales',
    description: 'Facturas, boletas, notas, cotizaciones, órdenes de venta y compra, recepciones, importaciones, boletas de honorarios, facturas archivadas y documentos recibidos del SII.',
    impact: 'Los pagos, asientos y movimientos de inventario que nacieron de estos documentos quedan sin su documento de origen. Los folios ya usados no se recuperan.',
    tables: [
      'SalesDocument', 'SalesDocumentItem', 'SalesOrder', 'SalesOrderItem',
      'PurchaseDocument', 'PurchaseDocumentItem', 'PurchaseOrder', 'PurchaseOrderItem',
      'GoodsReceipt', 'GoodsReceiptItem', 'PurchaseRequest', 'PurchaseRequestItem',
      'SupplierQuote', 'SupplierQuoteLine', 'ImportShipment', 'ImportShipmentItem', 'ImportShipmentCost',
      'ArchivedInvoice', 'FeeDocument', 'ReceivedDte', 'RcvImport', 'CollectionNote', 'CollectionReminderLog',
    ],
  },
  {
    id: 'financiero',
    label: 'Financiero: contabilidad y tesorería',
    description: 'Asientos contables, períodos y declaraciones, pagos y cobros, cartolas, cheques, nóminas de pago, pagarés, planes de cuotas, presupuestos, activos fijos y rendiciones de gastos.',
    impact: 'Los reportes financieros, el libro mayor y las cuentas por cobrar y pagar parten desde cero. El plan de cuentas y las cuentas bancarias se conservan.',
    tables: [
      'JournalEntry', 'JournalLine', 'AccountingPeriod', 'TaxPeriod',
      'Payment', 'PaymentBatch', 'PaymentBatchItem', 'BankStatement', 'BankStatementLine', 'Cheque',
      'TreasuryOutflow', 'TreasuryOutflowSource',
      'PaymentPlan', 'PaymentPlanInstallment', 'InstallmentPaymentOrder', 'InstallmentPaymentOrderItem', 'PromissoryNote',
      'Budget', 'BudgetLine', 'FixedAsset', 'FixedAssetMaintenance', 'ExpenseReport', 'ExpenseItem',
    ],
  },
  {
    id: 'pos',
    label: 'Cajas y turnos de punto de venta',
    description: 'Cajas, turnos, arqueos y movimientos de efectivo del POS.',
    impact: 'Se pierde el historial de turnos y arqueos. Las ventas ya emitidas no se tocan.',
    tables: ['CashRegister', 'CashShift', 'CashMovement'],
  },
  {
    id: 'contactos',
    label: 'Clientes y proveedores',
    description: 'La libreta de contactos con sus perfiles, accesos al portal del proveedor y liquidaciones a sellers.',
    impact: 'Todo lo que cuelga de un cliente o proveedor se borra con ellos: documentos, pagos, cobranza y contratos. Mira el detalle antes de pedirlo.',
    tables: [
      'Contact', 'CrmPerson', 'ProductSupplier', 'SupplierProfile', 'SupplierPortalAccess', 'SupplierPortalMembership',
      'SellerSettlement', 'SellerSettlementLine',
    ],
  },
  {
    id: 'crm',
    label: 'Relación con clientes: oportunidades, encuestas, club y postventa',
    description: 'Embudo de oportunidades, actividades, encuestas de satisfacción, seguimientos, club de clientes (socios, puntos, consentimientos y campañas) y órdenes de servicio.',
    impact: 'Se pierde el historial comercial y de atención, y los puntos y consentimientos del club. Los clientes y sus documentos no se tocan.',
    tables: [
      'Opportunity', 'CrmActivity', 'CustomerSurvey', 'CustomerFollowUp', 'ServiceTicket', 'ServiceTicketLine', 'ServiceTicketEvent',
      'LoyaltySettings', 'LoyaltyMember', 'LoyaltyEntry', 'LoyaltyCampaign', 'LoyaltyCampaignRecipient',
    ],
  },
  {
    id: 'trabajadores',
    label: 'Trabajadores y remuneraciones',
    description: 'Ficha de cada trabajador, liquidaciones de sueldo, períodos de remuneraciones, permisos y vacaciones, préstamos, anticipos y finiquitos.',
    impact: 'Se pierde el historial laboral completo. Los cargos del organigrama y los usuarios de la plataforma se conservan.',
    tables: ['Employee', 'Payslip', 'PayrollPeriod', 'LeaveRequest', 'EmployeeLoan', 'EmployeeAdvance', 'EmployeeSettlement'],
  },
  {
    id: 'catalogo',
    label: 'Catálogo de productos y listas de precios',
    description: 'Productos, categorías, presentaciones, listas de precios, recetas (BOM) y fotos escaneadas.',
    impact: 'Borrar un producto borra con él su stock, sus movimientos y sus recetas. Mira el detalle antes de pedirlo.',
    tables: ['Product', 'Category', 'ProductPackaging', 'ProductPriceChange', 'ProductPriceSchedule', 'PriceList', 'PriceListItem', 'BillOfMaterials', 'BomComponent', 'ProductPhotoScan'],
  },
  {
    id: 'inventario',
    label: 'Inventario: existencias y movimientos',
    description: 'Stock por bodega, kardex, lotes, series, conteos, mermas, producción y operaciones de la bodega móvil.',
    impact: 'Las existencias vuelven a cero y se pierde el kardex. Los productos y las bodegas se conservan.',
    tables: [
      'Stock', 'InventoryMovement', 'ShrinkageLiability', 'InventoryLot', 'ProductSerial', 'ProductSerialEvent',
      'InventoryCount', 'InventoryCountLine', 'WarehouseMobileOp', 'ProductionOrder', 'ProductionOrderComponent',
    ],
  },
  {
    id: 'eventos',
    label: 'Certámenes y producción de eventos',
    description: 'Proyectos, candidatas con su documentación, jurado y puntajes, escaleta, auspicios, entradas, votación del público y afiches.',
    impact: 'Se pierde todo lo del certamen, incluidas las fichas de postulación de las candidatas.',
    tables: [
      'Project', 'Candidate', 'CandidateSession', 'CandidateAttendance', 'CandidateDocument', 'StageTimelineItem', 'WardrobeItem',
      'BadgeTemplate', 'StaffAccreditation', 'JudgingCategory', 'CompetitionRound', 'RoundContestant', 'JudgeAssignment', 'ScoreSheet',
      'TicketType', 'TicketSale', 'VoteOrder', 'SponsorshipContract', 'SponsorshipPackage', 'SponsorshipDeliverable', 'PastWinner', 'PosterDesign',
    ],
  },
  {
    id: 'sitios',
    label: 'Sitios web y tienda en línea',
    description: 'Sitios web con sus archivos y mensajes recibidos, productos publicados, pedidos de la tienda y reservas de stock.',
    impact: 'Los sitios publicados dejan de existir y se pierden los mensajes y pedidos recibidos.',
    tables: [
      'WebSite', 'WebSiteAsset', 'WebSiteMessage', 'WebSiteStore', 'StoreProduct', 'StoreOrder', 'StoreOrderItem', 'StoreOrderEvent', 'StoreStockReservation',
    ],
  },
  {
    id: 'academia',
    label: 'Academia',
    description: 'Grupos, alumnos, clases, asistencia, mensualidades, material, postulaciones y el sitio público de la academia.',
    impact: 'Se pierde todo lo de la academia, incluidos los pagos de mensualidades.',
    tables: [
      'AcademyApplication', 'AcademyAttendance', 'AcademyCheckInLink', 'AcademyGroup', 'AcademyMaterial',
      'AcademyMonthlyPayment', 'AcademyPaymentAttempt', 'AcademySession', 'AcademySite', 'AcademyStudent',
    ],
  },
  {
    id: 'socios',
    label: 'Socios y cobros recurrentes',
    description: 'Socios, grupos, mensualidades, cuotas, cobros, pagos recibidos y recordatorios.',
    impact: 'Se pierde el historial de cobranza de los socios.',
    tables: ['BillingPerson', 'BillingGroup', 'BillingSubscription', 'BillingCharge', 'BillingPayment', 'BillingReminder'],
  },
  {
    id: 'mensajes',
    label: 'Mensajería interna',
    description: 'Conversaciones, mensajes y archivos adjuntos entre las personas de la empresa.',
    impact: 'Se pierden todas las conversaciones.',
    tables: ['Conversation', 'Message', 'MessageAttachment'],
  },
  {
    id: 'actividad',
    label: 'Tareas, calidad e historial de automatizaciones',
    description: 'Tareas del equipo, constancias de lectura de procedimientos, inspecciones de calidad, ejecuciones de automatizaciones, notificaciones y conversaciones con los agentes.',
    impact: 'Se pierde el historial. Las reglas de automatización y los procedimientos se conservan.',
    tables: [
      'TeamTask', 'ProcedureAck', 'QualityInspection', 'WorkflowExecution', 'WorkflowNotification',
      'AgentTask', 'AgentRun', 'AgentActionConfirmation', 'BoardSession', 'BoardMessage',
    ],
  },
];

/**
 * Tablas con `companyId` que NUNCA se borran por categoría: identidad y acceso (usuarios, roles, sesiones),
 * configuración (módulos, ajustes, folios y certificados del SII, plan de cuentas, bodegas, cuentas bancarias,
 * plantillas, reglas), constancias (bitácora, solicitudes de titulares de datos, incidentes) y las huellas de
 * la plataforma. Lo que queda cuando el cliente borra «sus datos».
 */
export const PROTECTED_TABLES: readonly string[] = [
  // Identidad, acceso y plataforma.
  'User', 'UserSession', 'McpPersonalToken', 'McpOAuthGrant', 'AiProviderKey', 'CompanyMembership', 'CompanyFeatures', 'CompanySettings', 'RetailSettings', 'CustomRole',
  'Invitation', 'PushSubscription', 'PlatformAuditLog', 'CompanyErasureRequest', 'DataErasureRequest',
  // Constancias que la empresa debe conservar.
  'AuditLog', 'DataSubjectRequest', 'PrivacyIncident',
  // Estructura y configuración del negocio.
  'Warehouse', 'Account', 'AccountMapping', 'CostCenter', 'BankAccount', 'FolioSequence', 'InternalDocumentSequence', 'JournalEntrySequence',
  'DteCaf', 'DteCertificate', 'CompanyExchangeRate', 'BaseCurrencyChange', 'ShrinkageSettings', 'CustomerCareSettings', 'BillingSettings', 'DocumentTemplate',
  'WorkflowRule', 'DelegationRule', 'Procedure', 'QualityTemplate', 'JobPosition', 'SalesCommissionRate', 'HermesLink', 'ProcessedWebhookEvent',
];

const CATEGORY_BY_ID = new Map(ERASURE_CATEGORIES.map((category) => [category.id, category]));
const CATEGORY_OF_TABLE = new Map(ERASURE_CATEGORIES.flatMap((category) => category.tables.map((table) => [table, category.id] as const)));
const PROTECTED = new Set(PROTECTED_TABLES);
const byId = (id: string): ErasureCategory => CATEGORY_BY_ID.get(id)!;

export const isErasureCategory = (id: string): boolean => CATEGORY_BY_ID.has(id);
export const getErasureCategory = (id: string): ErasureCategory | undefined => CATEGORY_BY_ID.get(id);
export const categoryOfTable = (table: string): string | null => CATEGORY_OF_TABLE.get(table) ?? null;
/** Nombre legible de una categoría (o el id si ya no existe: una solicitud vieja sigue siendo legible). */
export const categoryLabel = (id: string): string => CATEGORY_BY_ID.get(id)?.label ?? id;

export class CategoryPlanError extends Error {}

export interface CategorySelection {
  /** Categorías que pidió la persona, sin repetir y en el orden del catálogo. */
  requested: string[];
  /** Tablas que se borran: las de lo pedido más todo lo que depende de ellas. */
  tables: string[];
  /** Tablas que se borran SOLO porque dependen de lo pedido (no están en ninguna categoría pedida). */
  dragged: string[];
  /** Categorías con alguna tabla en `tables` (las pedidas y las arrastradas), en el orden del catálogo. */
  categories: string[];
  /** Categorías que no pidió pero que pierden al menos una tabla. */
  draggedCategories: string[];
  plan: ResetPlan;
}

/**
 * Qué se borra si se piden estas categorías. Lanza `CategoryPlanError` con un mensaje legible si la
 * selección está vacía, trae una categoría desconocida o arrastraría algo protegido. `facts` sale de
 * `loadSchemaFacts` (el esquema real de la base).
 */
export function resolveCategorySelection(input: {
  requested: readonly string[];
  tenantTables: readonly string[];
  foreignKeys: readonly ForeignKey[];
}): CategorySelection {
  const unique = [...new Set(input.requested)];
  if (unique.length === 0) throw new CategoryPlanError('Elige al menos una categoría de datos.');
  const unknown = unique.filter((id) => !CATEGORY_BY_ID.has(id));
  if (unknown.length > 0) throw new CategoryPlanError(`Categoría desconocida: ${unknown.join(', ')}.`);
  const requested = ERASURE_CATEGORIES.map((category) => category.id).filter((id) => unique.includes(id));

  const tenant = new Set(input.tenantTables);
  const own = new Set(requested.flatMap((id) => byId(id).tables).filter((table) => tenant.has(table)));

  // Las tablas que dependen de una que se borra (llave que bloquea o cascada) se borran con ella. SET NULL no
  // arrastra: la fila queda y solo pierde el vínculo.
  const childrenOf = new Map<string, Set<string>>();
  for (const fk of input.foreignKeys) {
    if (fk.onDelete === 'n' || fk.onDelete === 'd' || fk.child === fk.parent || !tenant.has(fk.child) || !tenant.has(fk.parent)) continue;
    const set = childrenOf.get(fk.parent) ?? new Set<string>();
    set.add(fk.child);
    childrenOf.set(fk.parent, set);
  }
  const tables = new Set(own);
  const queue = [...own];
  while (queue.length > 0) {
    const parent = queue.pop()!;
    for (const child of childrenOf.get(parent) ?? []) {
      if (tables.has(child)) continue;
      if (PROTECTED.has(child) || !CATEGORY_OF_TABLE.has(child)) {
        throw new CategoryPlanError(
          `No se puede borrar ${categoryLabel(CATEGORY_OF_TABLE.get(parent) ?? parent)}: arrastraría «${child}», que está protegida o no pertenece a ninguna categoría. Pide también la categoría que la contiene o habla con soporte.`
        );
      }
      tables.add(child);
      queue.push(child);
    }
  }

  // Lo que se conserva es TODO lo demás: `buildResetPlan` comprueba que ninguna tabla conservada bloquee el
  // borrado ni pierda filas por cascada, y falla antes de tocar nada si algo no cuadra.
  const kept = input.tenantTables.filter((table) => !tables.has(table));
  let plan: ResetPlan;
  try {
    plan = buildResetPlan({ tenantTables: input.tenantTables, foreignKeys: input.foreignKeys, keptTables: kept });
  } catch (error) {
    throw new CategoryPlanError(error instanceof Error ? error.message : 'No se pudo armar el plan de borrado.');
  }

  const sorted = [...tables].sort();
  const dragged = sorted.filter((table) => !own.has(table));
  const categories = ERASURE_CATEGORIES.map((category) => category.id).filter((id) => byId(id).tables.some((table) => tables.has(table)));
  return {
    requested,
    tables: sorted,
    dragged,
    categories,
    draggedCategories: categories.filter((id) => !requested.includes(id)),
    plan,
  };
}

export interface CategoryImpact {
  id: string;
  label: string;
  impact: string;
  /** `requested`: lo pidió la persona · `dragged`: se borra porque depende de lo pedido. */
  scope: 'requested' | 'dragged';
  rows: number;
  /** Solo las tablas con filas, por si hace falta el detalle. */
  tables: Record<string, number>;
}

/** Agrupa las filas que se borrarían por categoría, solo las que tienen algo. Puro: recibe los conteos ya hechos. */
export function summarizeByCategory(selection: Pick<CategorySelection, 'requested' | 'categories'>, counts: Readonly<Record<string, number>>): CategoryImpact[] {
  return selection.categories
    .map((id): CategoryImpact => {
      const tables = Object.fromEntries(byId(id).tables.filter((table) => (counts[table] ?? 0) > 0).map((table) => [table, counts[table]!]));
      return {
        id,
        label: byId(id).label,
        impact: byId(id).impact,
        scope: selection.requested.includes(id) ? 'requested' : 'dragged',
        rows: Object.values(tables).reduce((sum, n) => sum + n, 0),
        tables,
      };
    })
    .filter((entry) => entry.rows > 0 || entry.scope === 'requested');
}
