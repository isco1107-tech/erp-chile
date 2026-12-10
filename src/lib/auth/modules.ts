import type { CompanyFeatures } from '@prisma/client';
import { CORE_PERMISSION_GROUP, PERMISSION_LABELS, type Permission } from './permissions';

/**
 * Registro de módulos comercializables.
 *
 * Es la fuente única que conecta las tres capas del feature gating:
 * el flag contratado en `CompanyFeatures`, los permisos que el módulo habilita
 * y las rutas que deben bloquearse si el plan no lo incluye. Agregar un módulo
 * nuevo significa agregar una entrada aquí; el sidebar, los guards y la
 * Supersuite se derivan de este objeto y no necesitan tocarse.
 */

/** Claves booleanas de `CompanyFeatures`, sin los campos de metadatos. */
export type FeatureKey = keyof Pick<
  CompanyFeatures,
  | 'hasInventory'
  | 'hasPmpCosting'
  | 'hasDteBilling'
  | 'hasPurchases'
  | 'hasTreasury'
  | 'hasAdvancedReports'
  | 'hasMultipleWarehouses'
  | 'hasPos'
  | 'hasAccounting'
  | 'hasCrm'
  | 'hasEventProjects'
  | 'hasSponsorships'
  | 'hasFeeDocuments'
  | 'hasCandidates'
  | 'hasOrgChart'
  | 'hasLiveProduction'
  | 'hasJudging'
  | 'hasMultiCompany'
  | 'hasBudgets'
  | 'hasPromissoryNotes'
  | 'hasInstallmentPlans'
  | 'hasTicketing'
  | 'hasPublicVoting'
  | 'hasIntelligence'
  | 'hasDataAnalytics'
  | 'hasDataScience'
  | 'hasMultiCurrency'
  | 'hasSalesPipeline'
  | 'hasPayroll'
  | 'hasFixedAssets'
  | 'hasExpenseReports'
  | 'hasProduction'
  | 'hasServiceDesk'
  | 'hasWebSites'
  | 'hasCustomerCare'
  | 'hasQuality'
  | 'hasTeamTasks'
  | 'hasAcademy'
  | 'hasEcommerce'
  | 'hasRetailMetrics'
  | 'hasDeadStock'
  | 'hasRetailHeatmap'
  | 'hasBasketAnalysis'
  | 'hasSmartReorder'
  | 'hasShrinkageLiability'
  | 'hasSellerCenter'
  | 'hasMessaging'
  | 'hasMemberBilling'
  | 'hasAiBoard'
  | 'hasLoyaltyClub'
>;

export type CompanyFeatureFlags = Record<FeatureKey, boolean>;

export interface ModuleDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  /** Permisos que dejan de estar disponibles si el módulo no está contratado. */
  permissions: Permission[];
  /** Prefijos de ruta bloqueados cuando el módulo no está contratado. */
  routes: string[];
  /**
   * Módulo dentro del que vive este (una funcionalidad con interruptor propio
   * dentro de otro módulo). Solo funciona con los dos encendidos: apagar el
   * padre la oculta sin borrar su interruptor, y al volver a encenderlo vuelve
   * como estaba. Usa los permisos del padre.
   */
  requires?: FeatureKey;
}

export const MODULES: ModuleDefinition[] = [
  {
    key: 'hasDataAnalytics',
    label: 'Data Analytics',
    description: 'Indicadores, tendencias y actividad de la empresa con actualización automática cada 15 segundos. Exclusivo para dueños y administradores.',
    permissions: ['analytics:view'],
    routes: ['/dashboard/analytics'],
  },
  {
    key: 'hasDataScience',
    label: 'Data Science',
    description: 'Proyecciones de ventas a 7 días, variabilidad y detección de anomalías con historial real. Exclusivo para dueños y administradores.',
    permissions: ['science:view'],
    routes: ['/dashboard/data-science'],
  },
  {
    key: 'hasInventory',
    label: 'Inventario y Catálogo',
    description: 'Productos, bodegas, stock y movimientos de Kardex.',
    permissions: ['products:read', 'products:write', 'inventory:write', 'consignment:read', 'consignment:write'],
    routes: ['/dashboard/products', '/dashboard/inventory'],
  },
  {
    key: 'hasPmpCosting',
    label: 'Costeo PMP',
    description: 'Precio Medio Ponderado, costos de compra y márgenes por producto.',
    permissions: ['products:costs'],
    routes: [],
  },
  {
    key: 'hasDteBilling',
    label: 'Facturación Electrónica (DTE)',
    // La descripción dice exactamente hasta dónde llega hoy: prometer emisión
    // ante el SII y no cumplirla es un problema legal para el cliente, no una
    // imprecisión de marketing. Facturas, notas y guías se firman con el
    // certificado de la empresa y se envían; las boletas (EnvioBOLETA) aún no.
    description:
      'Boletas, facturas y notas con folios autorizados del SII (CAF) y timbre electrónico. Facturas, notas y guías se firman con tu certificado digital y se envían al SII; el envío de boletas aún no está disponible.',
    permissions: ['sales:read', 'sales:write', 'sales:cancel', 'dte:manage_caf'],
    routes: ['/dashboard/sales', '/dashboard/settings/folios'],
  },
  {
    key: 'hasPurchases',
    label: 'Compras y Proveedores',
    description: 'Solicitudes y cotizaciones, órdenes de compra, recepción de mercadería, facturas de proveedor e importaciones con costeo.',
    permissions: [
      'purchases:read',
      'purchases:write',
      'purchases:cancel',
      'purchases:approve',
      'purchases:orders',
      'purchases:override_match',
      'purchases:request',
    ],
    routes: ['/dashboard/purchases', '/dashboard/purchase-requests'],
  },
  {
    key: 'hasTreasury',
    label: 'Tesorería y Cobranzas',
    description: 'Cuentas por cobrar y pagar, pagos y flujo de caja.',
    permissions: ['treasury:read', 'treasury:write'],
    routes: ['/dashboard/treasury'],
  },
  {
    key: 'hasMultiCurrency',
    label: 'Multimoneda',
    description:
      'Dentro de Tesorería: empresas de cualquier país con su propia moneda base e impuesto, conversor entre las monedas del mundo con tipos de cambio que se actualizan solos cada día (y que la empresa puede fijar a mano) y moneda de visualización elegible. Lo tributario chileno (SII, F29, RCV) solo existe para empresas de Chile.',
    permissions: [],
    routes: ['/dashboard/treasury/currency'],
    requires: 'hasTreasury',
  },
  {
    key: 'hasAdvancedReports',
    label: 'Reportes Avanzados',
    description: 'Libro Excel con F29 estimado, márgenes analíticos y Kardex valorizado.',
    permissions: ['reports:read'],
    routes: ['/dashboard/reports'],
  },
  {
    key: 'hasMultipleWarehouses',
    label: 'Multibodega',
    description: 'Permite crear más de una bodega y transferencias entre ellas.',
    permissions: [],
    routes: [],
  },
  {
    key: 'hasPos',
    label: 'Punto de Venta (POS)',
    description: 'Terminal de mostrador, arqueo de caja por turno y ticket térmico 80mm.',
    permissions: ['pos:operate', 'pos:close'],
    routes: ['/dashboard/pos'],
  },
  {
    key: 'hasAccounting',
    label: 'Contabilidad',
    description:
      'Asientos automáticos desde ventas, compras, pagos e inventario, libro diario y mayor, balance, cuadraturas y estados financieros. Al activarla se crea el plan de cuentas base.',
    permissions: [
      'accounting:view',
      'accounting:post',
      'accounting:manual_entry',
      'accounting:close_period',
      'accounting:manage_accounts',
      'reports:financial',
    ],
    routes: ['/dashboard/accounting', '/dashboard/financial-statements'],
  },
  {
    key: 'hasCrm',
    label: 'Inteligencia de Negocio (Agentes)',
    description: 'Equipo ejecutivo virtual (CEO/CFO/COO/Ventas) que analiza tus datos reales de ventas, compras, inventario y tesorería, y propone recomendaciones para que las revises.',
    permissions: ['agents:view', 'agents:approve'],
    routes: ['/dashboard/agents'],
  },
  {
    key: 'hasAiBoard',
    label: 'Directorio IA',
    description:
      'Dentro de Agentes: planteas un tema y el gerente general, finanzas, operaciones, logística y comercial lo discuten en rondas con los datos reales de la empresa, y dejan un acta con acuerdos para que los apruebes. Solo recomienda: no ejecuta nada. Requiere Agentes.',
    permissions: [],
    routes: ['/dashboard/agents/directorio'],
    requires: 'hasCrm',
  },
  {
    key: 'hasEventProjects',
    label: 'Eventos & Proyectos',
    description:
      'Centro de mando por certamen (checklist de preparación, indicadores de cada módulo, finanzas con entradas y votos) y micrositio público con cuenta regresiva, candidatas, auspiciadores y resultados.',
    permissions: ['projects:read', 'projects:write'],
    routes: ['/dashboard/projects'],
  },
  {
    key: 'hasSponsorships',
    label: 'Auspicios & Marcas',
    description: 'Tarifario de auspicios por certamen (planes, cupos y beneficios) y contratos en efectivo o canje con checklist de entregables por marca.',
    permissions: ['sponsorships:read', 'sponsorships:write'],
    routes: ['/dashboard/sponsorships'],
  },
  {
    key: 'hasFeeDocuments',
    label: 'Boletas de Honorarios',
    description: 'Registro de boletas de honorarios de staff freelance, con retención de 2ª categoría.',
    permissions: ['fees:read', 'fees:write'],
    routes: ['/dashboard/fees'],
  },
  {
    key: 'hasCandidates',
    label: 'Candidatas & Staff',
    description: 'Ficha de candidatas y staff de producción por certamen.',
    permissions: ['candidates:read', 'candidates:write', 'candidates:sensitive'],
    routes: ['/dashboard/candidates'],
  },
  {
    key: 'hasOrgChart',
    label: 'Organigrama',
    description: 'Ficha de staff con foto, cargo y jerarquía de reporte, con sugerencia de IA.',
    permissions: ['orgchart:read', 'orgchart:write', 'orgchart:ai'],
    routes: ['/dashboard/org-chart'],
  },
  {
    key: 'hasLiveProduction',
    label: 'Producción en Vivo',
    description:
      'Escaleta minuto a minuto con modo show (tiempo real, atraso acumulado, pies técnicos), vestuario por candidata y bloque, y acreditación de staff con código QR.',
    permissions: ['production:read', 'production:write', 'production:design'],
    routes: ['/dashboard/production'],
  },
  {
    key: 'hasJudging',
    label: 'Votación & Escrutinio',
    description: 'Categorías de evaluación, jurados por link y planillas de puntuación con bloqueo anti-edición.',
    permissions: ['judging:read', 'judging:write'],
    routes: ['/dashboard/judging'],
  },
  {
    key: 'hasMultiCompany',
    label: 'Administración Multiempresa',
    description: 'Permite que un mismo usuario administre esta empresa y otra(s) con un solo login, cambiando de empresa activa.',
    permissions: [],
    routes: [],
  },
  {
    key: 'hasBudgets',
    label: 'Presupuestos',
    description: 'Presupuesto operativo general por categoría (arriendo, sueldos, insumos), con seguimiento de real vs. planificado.',
    permissions: ['budgets:read', 'budgets:write'],
    routes: ['/dashboard/budgets'],
  },
  {
    key: 'hasPromissoryNotes',
    label: 'Pagarés',
    description: 'Registro de pagarés firmados por clientes o candidatas, con seguimiento de pago y vencimiento.',
    permissions: ['promissorynotes:read', 'promissorynotes:write'],
    routes: ['/dashboard/promissory-notes'],
  },
  {
    key: 'hasInstallmentPlans',
    label: 'Cuotas & Mensualidades',
    description: 'Planes de pago en cuotas con vencimientos, multa por atraso y recordatorio automático por correo.',
    permissions: ['paymentplans:read', 'paymentplans:write'],
    routes: ['/dashboard/payment-plans'],
  },
  {
    key: 'hasMemberBilling',
    label: 'Socios y Cobros',
    description: 'Ficha de personas con mensualidades y cuotas, registro de pagos, recordatorios por correo antes y después del vencimiento y estado de cuenta.',
    permissions: ['memberbilling:read', 'memberbilling:write'],
    routes: ['/dashboard/member-billing'],
  },
  {
    key: 'hasTicketing',
    label: 'Venta de Entradas',
    description: 'Venta de entradas a la gala final con pago manual confirmado por el equipo y control de acceso por QR.',
    permissions: ['ticketing:read', 'ticketing:write'],
    routes: ['/dashboard/ticketing'],
  },
  {
    key: 'hasPublicVoting',
    label: 'Votación Pagada del Público',
    description: 'El público paga por votar a su candidata favorita, con confirmación manual de pago y ranking en vivo.',
    permissions: ['publicvoting:read', 'publicvoting:write'],
    routes: ['/dashboard/voting'],
  },
  {
    key: 'hasIntelligence',
    label: 'Centro de Inteligencia 360',
    description:
      'Radiografía completa de la empresa: puntaje de salud, ciclo de caja, proyecciones, clientes RFM, productos ABC, caja a 13 semanas, simulador y flujos del negocio.',
    permissions: ['intelligence:view'],
    routes: ['/dashboard/intelligence'],
  },
  {
    key: 'hasSalesPipeline',
    label: 'CRM Comercial',
    description:
      'CRM para productoras: embudo por tipo de negocio (auspicios, eventos, entradas corporativas, presentaciones), contactos, agenda, reportes, exportación y conversión de auspicios ganados en contrato.',
    permissions: ['crm:read', 'crm:write'],
    routes: ['/dashboard/crm'],
  },
  {
    key: 'hasPayroll',
    label: 'Personas & Remuneraciones',
    description:
      'Ficha de trabajadores, liquidaciones de sueldo con AFP, salud, cesantía e impuesto único, vacaciones con aprobación y libro de remuneraciones.',
    permissions: ['payroll:read', 'payroll:write', 'payroll:close', 'leave:approve'],
    routes: ['/dashboard/hr'],
  },
  {
    key: 'hasFixedAssets',
    label: 'Activo Fijo',
    description: 'Registro de bienes de uso con depreciación lineal o acelerada y valor libro al día.',
    permissions: ['assets:read', 'assets:write'],
    routes: ['/dashboard/fixed-assets'],
  },
  {
    key: 'hasExpenseReports',
    label: 'Rendición de Gastos',
    description: 'Cada colaborador rinde sus gastos; jefatura aprueba o rechaza y finanzas registra el reembolso.',
    permissions: ['expenses:submit', 'expenses:approve', 'expenses:reimburse'],
    routes: ['/dashboard/expenses'],
  },
  {
    key: 'hasProduction',
    label: 'Producción',
    description: 'Recetas (lista de materiales) y órdenes de producción que consumen insumos y dejan el producto terminado a su costo real.',
    permissions: ['manufacturing:read', 'manufacturing:write'],
    routes: ['/dashboard/manufacturing'],
  },
  {
    key: 'hasServiceDesk',
    label: 'Servicio Técnico',
    description: 'Órdenes de servicio con diagnóstico, presupuesto que el cliente aprueba desde su enlace de seguimiento y facturación vía nota de venta.',
    permissions: ['service:read', 'service:write'],
    routes: ['/dashboard/service'],
  },
  {
    key: 'hasWebSites',
    label: 'Sitios Web',
    description:
      'Constructor de sitios: guiado por secciones (con lista de "qué le falta") o con HTML propio, biblioteca de imágenes, publicación en una dirección de la plataforma o dominio propio y bandeja de mensajes del formulario de contacto. Sirve para la propia empresa o como servicio de diseño web para clientes.',
    permissions: ['websites:read', 'websites:write', 'websites:publish'],
    routes: ['/dashboard/web-sites'],
  },
  {
    key: 'hasCustomerCare',
    label: 'Fidelización y Clientes',
    description:
      'Canal de origen de cada cliente ("¿cómo nos encontraste?"), encuesta breve de satisfacción por enlace (CSAT y NPS), y seguimiento de clientes que dejaron de comprar.',
    permissions: ['customercare:read', 'customercare:write'],
    routes: ['/dashboard/customer-care'],
  },
  {
    key: 'hasLoyaltyClub',
    label: 'Club de clientes',
    description:
      'Dentro de Fidelización: el cliente se inscribe por su RUT (en caja o en el panel), suma puntos con cada compra en caja y, si acepta recibir ofertas, le llegan campañas por correo desde la cuenta de Brevo de la empresa, con baja en un clic y medición de las ventas. Requiere Fidelización.',
    permissions: [],
    routes: ['/dashboard/customer-care/club'],
    requires: 'hasCustomerCare',
  },
  {
    key: 'hasQuality',
    label: 'Calidad y Procedimientos',
    description:
      'Procedimientos operativos con versión y acuse de lectura del equipo, inspecciones de calidad por plantilla (materia prima, proceso y producto terminado) y ficha de productores y proveedores clave.',
    permissions: ['quality:read', 'quality:write', 'quality:manage'],
    routes: ['/dashboard/quality'],
  },
  {
    key: 'hasTeamTasks',
    label: 'Tareas y Delegación',
    description:
      'Tareas del equipo con responsable, plazo y repetición semanal o mensual, y reglas escritas de qué decisiones puede tomar cada persona y hasta qué monto.',
    permissions: ['tasks:read', 'tasks:write', 'tasks:manage'],
    routes: ['/dashboard/tasks'],
  },
  {
    key: 'hasAcademy',
    label: 'Academia',
    description:
      'Ficha de cada alumna, lista de asistencia por clase y control de la mensualidad pagada, para academias de modelaje y similares.',
    permissions: ['academy:read', 'academy:write', 'academy:manage'],
    routes: ['/dashboard/academy'],
  },
  {
    key: 'hasEcommerce',
    label: 'Tienda en línea',
    description:
      'Vende por internet desde un sitio web de la empresa: catálogo publicado desde el inventario, carrito, pago verificado (Khipu, Webpay Plus o transferencia), retiro o despacho por región y pedidos que descuentan el stock de la bodega al cobrar. Requiere el módulo Sitios Web.',
    permissions: ['store:read', 'store:write', 'store:fulfill', 'store:manage'],
    routes: ['/dashboard/store'],
  },
  {
    key: 'hasRetailMetrics',
    label: 'Métricas de retail',
    description:
      'Panel en vivo por bodega: sell-through (cuánto del stock disponible se vendió) y días de inventario restante de cada producto según su venta reciente, sin contar los días en que estuvo agotado.',
    permissions: ['retail:read', 'retail:manage'],
    routes: ['/dashboard/retail'],
  },
  {
    key: 'hasDeadStock',
    label: 'Stock muerto',
    description:
      'Dentro de Métricas de retail: productos con stock que llevan N días sin venderse (30 por defecto), sin contar lo recién llegado, con su valor detenido, una sugerencia por producto y aviso por campanita y automatizaciones. Requiere Métricas de retail.',
    permissions: [],
    routes: ['/dashboard/retail/stock-muerto'],
    requires: 'hasRetailMetrics',
  },
  {
    key: 'hasRetailHeatmap',
    label: 'Mapa de calor de rotación',
    description:
      'Dentro de Métricas de retail: venta de cada producto semana a semana (o día a día) en un mapa de calor que marca aparte los períodos sin stock, y cómo cambió la venta diaria con cada cambio de precio cobrado. Requiere Métricas de retail.',
    permissions: [],
    routes: ['/dashboard/retail/mapa-de-calor'],
    requires: 'hasRetailMetrics',
  },
  {
    key: 'hasBasketAnalysis',
    label: 'Canasta cruzada',
    description:
      'Dentro de Métricas de retail: qué productos se compran juntos en la misma boleta, cuántas veces más que lo normal, y los pares que valen como combo o promoción conjunta (también entre productores distintos). Requiere Métricas de retail.',
    permissions: [],
    routes: ['/dashboard/retail/canasta'],
    requires: 'hasRetailMetrics',
  },
  {
    key: 'hasSmartReorder',
    label: 'Reposición predictiva',
    description:
      'Dentro de Métricas de retail: cuándo se agota cada producto y cuánto pedir, según su venta real, el día de la semana, los días de pago y el tiempo de entrega de su proveedor; con Compras, arma la solicitud de compra. Requiere Métricas de retail.',
    permissions: [],
    routes: ['/dashboard/retail/reposicion'],
    requires: 'hasRetailMetrics',
  },
  {
    key: 'hasShrinkageLiability',
    label: 'Mermas con responsable',
    description:
      'Dentro de Inventario: quién responde por cada merma, rotura, vencimiento o faltante (la tienda o el productor), con un responsable sugerido por motivo según los acuerdos de la empresa, el resumen por productor para la liquidación y avisos por campanita de los lotes por vencer.',
    permissions: [],
    routes: ['/dashboard/inventory/mermas'],
    requires: 'hasInventory',
  },
  {
    key: 'hasSellerCenter',
    label: 'Seller Center',
    description:
      'Dentro de Inventario: cuentas con correo y contraseña para cada persona de un seller en consignación. Ven, mes a mes, lo vendido de su mercadería con la comisión y lo que les corresponde, su mercadería en bodega, sus liquidaciones y sus mermas. Se invitan desde la ficha del seller.',
    permissions: [],
    routes: [],
    requires: 'hasInventory',
  },
  {
    key: 'hasMessaging',
    label: 'Mensajería interna',
    description:
      'Chat cifrado entre las personas de la empresa, dentro del mismo panel: conversaciones directas y grupos, adjuntos y aviso de mensajes sin leer en la barra superior.',
    permissions: ['messaging:use'],
    routes: ['/dashboard/messaging'],
  },
];

export const MODULE_KEYS: FeatureKey[] = MODULES.map((m) => m.key);

/**
 * Plan mínimo. Se usa cuando una empresa todavía no tiene fila en
 * `CompanyFeatures`: es preferible fallar cerrado (sin módulos de pago) que
 * abrir por omisión lo que nadie contrató.
 */
export const DEFAULT_FEATURES: CompanyFeatureFlags = {
  hasInventory: true,
  hasPmpCosting: true,
  hasDteBilling: false,
  hasPurchases: false,
  hasTreasury: false,
  hasAdvancedReports: false,
  hasMultipleWarehouses: false,
  hasPos: false,
  hasAccounting: false,
  hasCrm: false,
  hasEventProjects: false,
  hasSponsorships: false,
  hasFeeDocuments: false,
  hasCandidates: false,
  hasOrgChart: false,
  hasLiveProduction: false,
  hasJudging: false,
  hasMultiCompany: false,
  hasBudgets: false,
  hasPromissoryNotes: false,
  hasInstallmentPlans: false,
  hasTicketing: false,
  hasPublicVoting: false,
  hasIntelligence: false,
  hasDataAnalytics: false,
  hasDataScience: false,
  hasMultiCurrency: false,
  hasSalesPipeline: false,
  hasPayroll: false,
  hasFixedAssets: false,
  hasExpenseReports: false,
  hasProduction: false,
  hasServiceDesk: false,
  hasWebSites: false,
  hasCustomerCare: false,
  hasQuality: false,
  hasTeamTasks: false,
  hasAcademy: false,
  hasEcommerce: false,
  hasRetailMetrics: false,
  hasDeadStock: false,
  hasRetailHeatmap: false,
  hasBasketAnalysis: false,
  hasSmartReorder: false,
  hasShrinkageLiability: false,
  hasSellerCenter: false,
  hasMessaging: false,
  hasMemberBilling: false,
  hasAiBoard: false,
  hasLoyaltyClub: false,
};

/** Índice inverso permiso → módulo, construido una vez al cargar el módulo. */
const PERMISSION_TO_MODULE = new Map<Permission, FeatureKey>();
for (const mod of MODULES) {
  for (const permission of mod.permissions) PERMISSION_TO_MODULE.set(permission, mod.key);
}

/** Módulo que habilita un permiso, o `undefined` si el permiso es transversal. */
export function moduleForPermission(permission: Permission): FeatureKey | undefined {
  return PERMISSION_TO_MODULE.get(permission);
}

/**
 * El módulo funciona para la empresa: su interruptor encendido y, si vive
 * dentro de otro (`requires`), también el de ese otro.
 */
export function moduleEnabled(features: CompanyFeatureFlags, key: FeatureKey): boolean {
  if (!features[key]) return false;
  const parent = MODULES.find((mod) => mod.key === key)?.requires;
  return parent ? moduleEnabled(features, parent) : true;
}

export function getModule(key: FeatureKey): ModuleDefinition {
  const found = MODULES.find((m) => m.key === key);
  if (!found) throw new Error(`Módulo desconocido: ${key}`);
  return found;
}

/** Normaliza la fila de features (o su ausencia) a un objeto de flags plano. */
export function toFeatureFlags(features: CompanyFeatures | null): CompanyFeatureFlags {
  if (!features) return { ...DEFAULT_FEATURES };
  return {
    hasInventory: features.hasInventory,
    hasPmpCosting: features.hasPmpCosting,
    hasDteBilling: features.hasDteBilling,
    hasPurchases: features.hasPurchases,
    hasTreasury: features.hasTreasury,
    hasAdvancedReports: features.hasAdvancedReports,
    hasMultipleWarehouses: features.hasMultipleWarehouses,
    hasPos: features.hasPos,
    hasAccounting: features.hasAccounting,
    hasCrm: features.hasCrm,
    hasEventProjects: features.hasEventProjects,
    hasSponsorships: features.hasSponsorships,
    hasFeeDocuments: features.hasFeeDocuments,
    hasCandidates: features.hasCandidates,
    hasOrgChart: features.hasOrgChart,
    hasLiveProduction: features.hasLiveProduction,
    hasJudging: features.hasJudging,
    hasMultiCompany: features.hasMultiCompany,
    hasBudgets: features.hasBudgets,
    hasPromissoryNotes: features.hasPromissoryNotes,
    hasInstallmentPlans: features.hasInstallmentPlans,
    hasTicketing: features.hasTicketing,
    hasPublicVoting: features.hasPublicVoting,
    hasIntelligence: features.hasIntelligence,
    hasDataAnalytics: features.hasDataAnalytics ?? false,
    hasDataScience: features.hasDataScience ?? false,
    hasMultiCurrency: features.hasMultiCurrency ?? false,
    hasSalesPipeline: features.hasSalesPipeline,
    hasPayroll: features.hasPayroll,
    hasFixedAssets: features.hasFixedAssets,
    hasExpenseReports: features.hasExpenseReports,
    hasProduction: features.hasProduction,
    hasServiceDesk: features.hasServiceDesk,
    hasWebSites: features.hasWebSites,
    hasCustomerCare: features.hasCustomerCare,
    hasQuality: features.hasQuality,
    hasTeamTasks: features.hasTeamTasks,
    hasAcademy: features.hasAcademy,
    hasEcommerce: features.hasEcommerce,
    hasRetailMetrics: features.hasRetailMetrics,
    hasDeadStock: features.hasDeadStock,
    hasRetailHeatmap: features.hasRetailHeatmap,
    hasBasketAnalysis: features.hasBasketAnalysis,
    hasSmartReorder: features.hasSmartReorder,
    hasShrinkageLiability: features.hasShrinkageLiability,
    hasSellerCenter: features.hasSellerCenter,
    hasMessaging: features.hasMessaging,
    hasMemberBilling: features.hasMemberBilling ?? false,
    hasAiBoard: features.hasAiBoard ?? false,
    hasLoyaltyClub: features.hasLoyaltyClub ?? false,
  };
}

export interface PermissionGroup {
  key: string;
  label: string;
  permissions: Array<{ key: Permission; label: string }>;
}

/**
 * Permisos que una empresa puede repartir entre sus roles, agrupados por módulo.
 * Solo incluye módulos contratados: el dueño no debería poder marcar una casilla
 * que su plan no cubre y que el servidor va a descartar igual.
 */
export function availablePermissionGroups(features: CompanyFeatureFlags): PermissionGroup[] {
  const groups: PermissionGroup[] = [
    {
      key: 'core',
      label: CORE_PERMISSION_GROUP.label,
      permissions: CORE_PERMISSION_GROUP.permissions.map((key) => ({ key, label: PERMISSION_LABELS[key] })),
    },
  ];

  for (const mod of MODULES) {
    if (!features[mod.key] || mod.permissions.length === 0) continue;
    groups.push({
      key: mod.key,
      label: mod.label,
      permissions: mod.permissions.map((key) => ({ key, label: PERMISSION_LABELS[key] })),
    });
  }

  return groups;
}

/**
 * Módulo bloqueado que cubre una ruta, si lo hay. Se compara por prefijo para
 * que `/dashboard/sales/new` herede el bloqueo de `/dashboard/sales`.
 */
export function blockedModuleForRoute(
  pathname: string,
  features: CompanyFeatureFlags
): ModuleDefinition | undefined {
  return MODULES.find(
    (mod) => !features[mod.key] && mod.routes.some((route) => pathname === route || pathname.startsWith(`${route}/`))
  );
}

/**
 * Módulos que solo existen para empresas de Chile: honorarios (retención del
 * SII) y remuneraciones (AFP, salud, Previred). Fuera de Chile se apagan sin
 * tocar su interruptor: si la empresa vuelve a Chile, vuelven como estaban.
 */
export const CHILE_ONLY_FEATURES: readonly FeatureKey[] = ['hasFeeDocuments', 'hasPayroll'];

export function withCountryRules(features: CompanyFeatureFlags, isChile: boolean): CompanyFeatureFlags {
  if (isChile) return features;
  const adjusted = { ...features };
  for (const key of CHILE_ONLY_FEATURES) adjusted[key] = false;
  return adjusted;
}
