import { MODULE_KEYS, type CompanyFeatureFlags, type FeatureKey } from '@/lib/auth/modules';
import { ALL_PERMISSIONS, type Permission } from '@/lib/auth/permissions';
import { buildAvailableWorkspaceNav } from '@/lib/navigation/workspace-nav';
import type { ManualSection } from './types';

/**
 * Conocimiento del asistente que NO es "pasos de un módulo" y por eso no vive
 * en `content.ts`:
 *
 * - Mapa de pantallas: dónde queda cada pantalla y para qué sirve. Es lo que
 *   le permite al asistente orientar ("está en Finanzas → Cobranza") aunque
 *   la pregunta no calce con ningún tema del manual. Se DERIVA del menú real
 *   (`buildAvailableWorkspaceNav`), así que nunca menciona una pantalla que
 *   el usuario no ve en su propio menú, ni se desfasa cuando se agrega una:
 *   `SCREEN_PURPOSES` solo aporta el "para qué sirve" (un test exige que cada
 *   ítem del menú tenga el suyo).
 * - `WORKFLOWS`: recetas que cruzan varios módulos (cotizar → vender →
 *   cobrar, cierre de mes, puesta en marcha).
 * - `TROUBLESHOOTING`: síntoma → causa → qué hacer, para las trabas que se
 *   explican por una regla de negocio y no por un error.
 * - `GLOSSARY`: vocabulario tributario y del sistema, para explicar QUÉ es
 *   algo sin inventar.
 */

interface Gated {
  /** Módulo que debe estar contratado. Sin esto, disponible para toda empresa. */
  requires?: FeatureKey;
  /** Permiso que el usuario debe tener. Sin esto, disponible para todo rol. */
  permission?: Permission;
  /** Basta con tener UNO de estos permisos. */
  anyOfPermissions?: Permission[];
}

export interface NavigationEntry extends Gated {
  label: string;
  route: string;
  /** Grupo del menú lateral donde aparece, para poder decir "en Finanzas → ...". */
  group: string;
  /** Para qué sirve esa pantalla, en una línea. */
  purpose: string;
}

/** Para qué sirve cada ítem del menú lateral, por su `id` estable de `workspace-nav.ts`. */
export const SCREEN_PURPOSES: Record<string, string> = {
  apps: 'Instalar POS, Bodega móvil, Aether Control y Seller Center desde el centro de aplicaciones.',
  exports:
    'Exportar datos: ver y descargar a Excel todas las boletas (y demás documentos de venta) y todos los movimientos de inventario de todas las bodegas, por fechas y con los mismos filtros en pantalla y en el archivo. Cada descarga queda en la bitácora.',
  home: 'Resumen del negocio al entrar: ventas, compras, IVA, stock crítico y accesos rápidos.',
  pos: 'Operar varias cajas con cajeros identificados: apertura con fondo inicial, venta escaneando o tocando el catálogo con fotos y stock, RUT del cliente y cobro por teclado (efectivo, tarjeta, transferencia, cheque u otro medio, también varios en una misma boleta, y fiado a clientes con límite de crédito, que luego se cobra en la misma caja), etiquetas de balanza con el peso de fiambres, carnes y verduras, vuelto a la vista, cajón de dinero e impresora (USB, puerto serie o Bluetooth, con copias y textos propios del ticket), ventas en espera, ingresos, retiros, cierre con arqueo y comprobante por turno.',
  messaging: 'Chat interno cifrado con el equipo de la empresa.',
  'data-analytics': 'Monitorear ventas y compras netas, cobros y pagos, operación y actividad reciente de la empresa activa, con actualización cada 15 segundos y acceso exclusivo para dueños y administradores.',
  'data-science': 'Proyectar ventas netas para los próximos 7 días con historial real, revisar señales atípicas y evaluar el método y su error; exclusivo para dueños y administradores de la empresa activa.',
  intelligence: 'Salud de la empresa, señales de alerta, clientes RFM, productos ABC y simulador de decisiones.',
  'intelligence-cash': 'Saldo de caja proyectado semana a semana con todos los compromisos con fecha.',
  'intelligence-flows': 'De cotización a cobro y de compra a pago, con tiempos y cuellos de botella.',
  'retail-live': 'Sell-through y días de inventario restante de cada producto por bodega, actualizado cada minuto.',
  'retail-dead-stock': 'Productos con stock que llevan muchos días sin venderse, con su valor detenido y una sugerencia para moverlos.',
  'retail-heatmap': 'Venta de cada producto semana a semana en un mapa de calor, y cómo reaccionó la venta a cada cambio de precio.',
  'retail-basket': 'Qué productos se compran juntos en la misma boleta y qué pares valen como combo o promoción conjunta.',
  'retail-reorder': 'Cuándo se agota cada producto y cuánto pedir, según su venta, el día de la semana, los días de pago y el tiempo de entrega del proveedor.',
  agents: 'Recomendaciones de los agentes ejecutivos (CEO, CFO, COO, Ventas) sobre tus datos reales.',
  'agents-board': 'Directorio virtual con IA: gerente general, finanzas, operaciones, logística y comercial discuten un tema en rondas con los datos reales y dejan un acta con acuerdos para aprobar.',
  products: 'Crear y editar productos, precios, códigos de barras, PLU de balanza, categorías, empaques y si son exentos de IVA.',
  inventory: 'Existencias de cada producto por bodega frente a su mínimo (qué está bajo mínimo o sin stock), Kardex de cada producto por bodega, ajustes de stock, transferencias y nuevas bodegas.',
  'inventory-counts': 'Toma de inventario: contar la bodega (a mano o con lector) y ajustar el stock a lo contado.',
  'inventory-lots': 'Saldo por lote y fechas de vencimiento; las salidas consumen primero lo que vence antes.',
  'inventory-traceability':
    'Trazabilidad: el recorrido de un producto (en camino, recepcionado, en bodega, trasladado, vendido, pérdidas) en un tablero, su línea de tiempo con quién y por qué, y sus series por unidad (número de serie con su estado y su historia).',
  'inventory-recall':
    'Retiro de lote: la genealogía de un lote. De qué proveedor y documento vino, en qué producción se usó, a qué clientes llegó y cuánto queda en cada bodega, con descarga a Excel. Sirve para un retiro del mercado o una auditoría.',
  'inventory-movements':
    'Movimientos de bodega: el registro de lo que entró y salió de CADA bodega por separado, con el operario que hizo cada ajuste, el motivo (vencido, mal estado, degustación…), el proveedor de las llegadas y la foto de respaldo. Se filtra y se descarga a Excel.',
  'inventory-consignment':
    'Consignación: mercadería de sellers, que es suya hasta que se vende. Muestra su stock por seller, permite recibir y devolver mercadería, y liquidar lo vendido menos tu comisión (con su pago o anulación). No se valoriza ni genera asientos. Cada seller puede entrar a su portal con un código (se genera desde su ficha) para ver su stock, lo vendido y sus liquidaciones.',
  'inventory-shrinkage':
    'Mermas y responsables: cada pérdida de una bodega (merma, rotura, vencido, faltante) con quién responde, la tienda, el proveedor o el seller, para liquidar con cada productor sin discusión; también avisa de los lotes por vencer.',
  'inventory-mobile':
    'Bodega móvil: la app del bodeguero para el celular (llegadas, mermas, traslados, con cámara y sin señal). Aquí se abre con un QR, se ve si la identificación por foto está disponible y qué se registró desde el celular.',
  'inventory-labels': 'Imprimir etiquetas con código de barras en hoja A4 o rollo.',
  crm: 'Embudo de negocios por etapa (auspicios, eventos, entradas corporativas…), con pronóstico ponderado.',
  'crm-tasks': 'Agenda comercial: llamadas, reuniones y seguimientos vencidos, de hoy y próximos.',
  'crm-people': 'Personas detrás de cada marca (gerentes de marketing, agencias) con sus negocios.',
  'crm-reports': 'Pronóstico por mes y rendimiento por tipo de negocio, certamen, origen y responsable.',
  sales: 'Emitir facturas, boletas, guías, notas de crédito/débito y cotizaciones; anular y duplicar documentos.',
  'sales-orders': 'Notas de venta (pedidos): reservan stock y se facturan o despachan por partes.',
  'price-lists': 'Listas de precios por tipo de cliente y por volumen, asignables a cada cliente.',
  'sales-commissions': 'Comisión de cada vendedor según su venta neta del mes y su tasa.',
  contacts: 'Ficha de clientes, proveedores y sellers: RUT, contacto, crédito, datos bancarios y portales. Al crear un seller se puede invitar por correo o compartir por WhatsApp su activación de Seller Center, con contraseña propia y app instalable.',
  'customer-care': 'Canal de origen de clientes, encuestas de satisfacción (CSAT y NPS) y seguimiento de clientes inactivos.',
  'customer-care-club': 'Club de clientes: socios inscritos por RUT que juntan puntos con cada compra en caja y campañas de ofertas por correo (desde el Brevo de la empresa) a quienes aceptaron recibirlas.',
  'invoice-archive': 'Archivo de facturas de proveedores con su foto o PDF e histórico por proveedor.',
  purchases: 'Registrar facturas de proveedores, aprobar compras y anularlas.',
  'purchase-requests': 'Solicitudes de compra del equipo, aprobación, comparativo de cotizaciones y generación de órdenes de compra.',
  'purchase-orders': 'Órdenes de compra a proveedores, recepción de mercadería por entregas y facturación de lo recibido.',
  'purchases-imports': 'Carpetas de importación: FOB y costos hasta bodega repartidos para ingresar la mercadería a su costo real.',
  'purchases-inbox': 'DTE recibidos de proveedores: cargar el XML, verificar el timbre, aceptar o reclamar y pasarlos a Compras.',
  manufacturing: 'Órdenes de producción que consumen insumos y dejan el producto terminado a su costo real.',
  'manufacturing-boms': 'Recetas (lista de materiales): qué insumos y cuánto lleva cada producto que fabricas.',
  'service-desk': 'Servicio técnico: recepción de equipos, diagnóstico, presupuesto aprobado por el cliente, reparación, entrega y cobro.',
  quality: 'Procedimientos con acuse de lectura, inspecciones de calidad por plantilla y ficha de productores.',
  academy:
    'Calendario de clases de la academia (mes o semana con horas, clases repetidas cada semana), lista de asistencia por clase (también con un QR que cada alumna escanea para registrarse con su RUT, que la marca atrasada desde la hora que elija la profesora), material de estudio que se envía por correo a las alumnas y sus apoderados, ficha de cada alumna y control de la mensualidad pagada. Recibe inscripciones por un link público (y su QR) donde las alumnas ingresan sus datos: el equipo las aprueba o, si se activa, la ficha se crea al instante. Publica un sitio web propio de la academia (pestaña Sitio web).',
  tasks: 'Tareas del equipo con responsable y repetición, y reglas de delegación de decisiones.',
  'web-sites':
    'Crear y publicar sitios web (guiado o HTML propio), dominio propio, formularios (contacto, cotización, inscripción, reserva) que tributan al CRM, la academia o las tareas, y la bandeja de lo que llega.',
  store:
    'Ecommerce independiente, sin requerir Sitios web. Crear la tienda desde una plantilla, diseñar páginas de marca en el creador Ecommerce (páginas, secciones, lienzo, encabezado y pie, navegación, temas, imágenes, formularios, SEO, vista previa e IA), conectar el dominio y vender por internet: publicar productos del inventario, carrito, pago con Khipu, Webpay Plus, transferencia o pagar al retirar, despacho por región o retiro, y atender los pedidos (confirmar pago, preparar, despachar, cancelar, reembolsar). Publicar páginas y abrir compras son pasos independientes. Guardar borrador no cambia el diseño público; Ocultar portada vuelve al catálogo sin cerrar compras ni afectar pedidos. Los bloques de catálogo seleccionan colección, destacados y cantidad, con precios y stock del ERP. Cada venta pagada emite el documento y descuenta la bodega.',
  'treasury-cxc': 'Cuentas por cobrar: qué te deben los clientes, lo vencido, registrar cobros y enviar recordatorios.',
  'treasury-cxp': 'Cuentas por pagar: qué le debes a tus proveedores, lo que vence pronto y registrar pagos.',
  'treasury-cashflow': 'Ingresos y egresos reales del período por medio de pago, exportables a CSV.',
  'treasury-collections': 'Cobranza: antigüedad de la deuda por cliente, gestiones, promesas de pago y recordatorios automáticos.',
  'treasury-banks': 'Cuentas bancarias y conciliación de la cartola con tus cobros y pagos.',
  'treasury-cheques': 'Cartera de cheques recibidos y girados: depositar, cobrar o protestar.',
  'treasury-currency':
    'Monedas y tipo de cambio: conversor entre las monedas del mundo, tipos de cambio que se actualizan solos cada día (y que puedes fijar a mano) y la moneda en que ves los montos de Tesorería. Lo guardado y la contabilidad siguen en la moneda base de tu empresa; el SII, el F29 y el RCV solo existen en empresas de Chile.',
  'treasury-payment-batches': 'Nóminas de pago a proveedores: archivo para el banco y registro del pago de cada factura.',
  'treasury-outflows': 'Egresos de Tesorería: registro de la plata que sale de la caja o del banco sin un documento de compra (pago a un tercero, traspaso entre cuentas propias, depósito de efectivo), con asiento contable y trazabilidad opcional hasta los cobros que la financiaron.',
  reports: 'Excel del período con libro de ventas y compras, Kardex valorizado, márgenes y pagos.',
  'reports-f29': 'F29 del mes: IVA débito y crédito, remanente, PPM, retenciones e impuesto determinado.',
  'reports-rcv': 'Cuadrar el Registro de Compras y Ventas del SII con tus documentos antes de declarar.',
  budgets: 'Presupuesto del período por categoría y su desviación.',
  expenses: 'Rendición de gastos: rendir boletas, aprobarlas y registrar su reembolso.',
  'fixed-assets': 'Bienes de uso con depreciación, valor libro, mantenciones, etiquetas y bajas.',
  'promissory-notes': 'Pagarés firmados, su vencimiento y los abonos recibidos.',
  'member-billing': 'Personas anotadas (en grupos, una a una o importadas desde Excel) con mensualidades, cuotas y cobros únicos, pagos registrados, recordatorios por correo antes y después del vencimiento, estado de cuenta y reportes mensuales (emitido, cobrado, tasa de cobranza, morosos, antigüedad de la deuda y proyección) en pantalla, en Excel y por correo cada mes.',
  'payment-plans': 'Planes de pago en cuotas, cobro de cada cuota, multas, recordatorios y pago en línea.',
  fees: 'Boletas de honorarios con su retención de 2ª categoría.',
  'financial-statements': 'Balance general, estado de resultados y flujo de efectivo desde los asientos contables.',
  'accounting-import': 'Importar asientos desde Excel: sube tu planilla de contabilidad o los saldos de apertura, confirma qué columna es cada dato y contabiliza solo los asientos que cuadran.',
  'accounting-journal': 'Libro Diario: todos los asientos del período con su documento de origen.',
  'accounting-ledger': 'Libro Mayor: movimientos y saldo acumulado de una cuenta.',
  'accounting-trial-balance': 'Balance de comprobación de 8 columnas al cierre del período.',
  'accounting-reconciliation': 'Cuadraturas: cada saldo contable comparado con su fuente operativa.',
  'accounting-closing': 'Cierre de mes: cerrar el período contable (no admite más asientos) y congelar su F29 con la tasa de PPM vigente.',
  projects: 'Certámenes y eventos con su centro de mando: checklist "¿listos para la gala?", indicadores, finanzas, sitio público y afiches.',
  calendar: 'Calendario de certámenes, galas y cumpleaños, sincronizado con Google Calendar.',
  sponsorships: 'Contratos de auspicio en efectivo o canje, entregables con evidencia, pagos y portal de la marca.',
  'sponsorships-packages': 'Tarifario de planes de auspicio con precio, cupos y beneficios, por certamen.',
  'sponsorships-compliance': 'Qué entregables de auspicio están pendientes, por marca.',
  'sponsorships-template': 'Texto de la carta de compromiso de auspicio.',
  candidates: 'Fichas de candidatas y staff, convocatoria con postulación pública, documentos, fotos y contrato de imagen.',
  'candidates-casting': 'Tablero de casting: mover fichas entre etapas, numerar oficiales y definir su presentación pública.',
  'candidates-attendance': 'Asistencia por sesión a talleres, ensayos y eventos.',
  'candidates-compliance': 'Asistencia, pagos y documentos de cada candidata en un tablero.',
  'candidates-template': 'Texto del contrato de imagen que se envía a firmar.',
  contracts: 'Checklist de contratos de imagen y cartas de compromiso firmados y pendientes, de todos los certámenes.',
  'production-timeline': 'Escaleta minuto a minuto, modo show en vivo con atraso acumulado e impresión para cabina.',
  'production-wardrobe': 'Looks por candidata y bloque: pruebas, entregas, devoluciones y valor declarado.',
  'production-accreditation': 'Credenciales con QR para staff y proveedores, diseño de credencial y check-in.',
  judging: 'Rondas, criterios ponderados, enlaces de jurado, votación en vivo, escrutinio y acta.',
  ticketing: 'Tipos de entrada, confirmación de pagos y control de acceso con QR.',
  voting: 'Votación pagada del público: confirmación de pagos y ranking en vivo.',
  'hr-employees': 'Ficha de trabajadores: contrato, sueldo, previsión, préstamos, anticipos, finiquito y portal del trabajador.',
  'hr-payroll': 'Liquidaciones del mes, libro de remuneraciones, planilla de cotizaciones y cierre del período.',
  'hr-leave': 'Vacaciones y permisos con aprobación y saldo de feriado legal.',
  'org-chart': 'Organigrama: cargos del equipo y quién reporta a quién.',
  manual: 'El manual de usuario de los módulos de tu empresa, con buscador, capturas y descarga en Word.',
  settings: 'Punto de entrada a empresa, folios, equipo, roles, módulos del menú, importación, automatizaciones y auditoría.',
};

/**
 * Pantallas navegables que NO son un ítem del menú (subpáginas de
 * Configuración, formularios de alta, vistas secundarias). Llevan su propio
 * gate con el mismo criterio que la pantalla.
 */
const EXTRA_SCREENS: (NavigationEntry & Gated)[] = [
  {
    label: 'Nueva venta',
    route: '/dashboard/sales/new',
    group: 'Ventas',
    requires: 'hasDteBilling',
    permission: 'sales:write',
    purpose: 'Formulario para emitir una factura, boleta, guía, nota o cotización.',
  },
  {
    label: 'Nueva factura de proveedor',
    route: '/dashboard/purchases/new',
    group: 'Compras',
    requires: 'hasPurchases',
    permission: 'purchases:write',
    purpose: 'Formulario para registrar una factura o nota de un proveedor.',
  },
  {
    label: 'Lista de oportunidades',
    route: '/dashboard/crm/list',
    group: 'CRM Comercial',
    requires: 'hasSalesPipeline',
    permission: 'crm:read',
    purpose: 'Todos los negocios en tabla, ordenables, con alertas de riesgo y exportación a Excel.',
  },
  {
    label: 'Nuevo certamen',
    route: '/dashboard/projects/new',
    group: 'Certámenes & Eventos',
    requires: 'hasEventProjects',
    permission: 'projects:write',
    purpose: 'Formulario para crear un certamen o evento con fechas, presupuesto y gala.',
  },
  {
    label: 'Recibir equipo',
    route: '/dashboard/service/new',
    group: 'Operaciones',
    requires: 'hasServiceDesk',
    permission: 'service:write',
    purpose: 'Registrar el ingreso de un equipo al servicio técnico.',
  },
  {
    label: 'Tesorería & Cobranza (resumen)',
    route: '/dashboard/treasury',
    group: 'Finanzas',
    requires: 'hasTreasury',
    permission: 'treasury:read',
    purpose: 'Resumen de lo que entra y sale de la caja y el banco, y lo que falta por cobrar y pagar.',
  },
  {
    label: 'Protección de datos',
    route: '/dashboard/settings/privacy',
    group: 'Configuración',
    permission: 'settings:company',
    purpose:
      'Cumplimiento de la Ley 21.719: formulario público de derechos de los titulares con su plazo, búsqueda y copia de los datos de una persona, registro de actividades de tratamiento e incidentes de seguridad.',
  },
  {
    label: 'Borrar datos',
    route: '/dashboard/settings/erase-data',
    group: 'Configuración',
    permission: 'company:request_erasure',
    purpose:
      'Pedir que se eliminen por completo ciertas categorías de datos de la empresa (financieros, clientes y proveedores, comprobantes, trabajadores, inventario…). Muestra lo que se borraría y lo que depende de ello; no borra nada por sí sola: la plataforma revisa y confirma cada solicitud antes de aplicarla.',
  },
  {
    label: 'Perfil de Empresa',
    route: '/dashboard/settings/company',
    group: 'Configuración',
    permission: 'settings:company',
    purpose:
      'Razón social, RUT, giro, logo, parámetros tributarios (PPM, retención), stock negativo y umbral de aprobación de compras. También las integraciones propias de la empresa: Brevo (correo), ZapSign (firma de contratos) y Khipu (cobro en línea).',
  },
  {
    label: 'Módulos y Menú',
    route: '/dashboard/settings/modules',
    group: 'Configuración',
    permission: 'settings:company',
    purpose: 'Encender o apagar cada sección del menú lateral para todo el equipo.',
  },
  {
    label: 'Planes y Módulos',
    route: '/dashboard/settings/plans',
    group: 'Configuración',
    permission: 'settings:company',
    purpose: 'Ver el precio de cada plan y módulo de Aether, armar una selección y solicitar su contratación.',
  },
  {
    label: 'Suscripción y pagos',
    route: '/dashboard/settings/billing',
    group: 'Configuración',
    permission: 'settings:company',
    purpose: 'Pagar el plan de Aether con tarjeta (Webpay Oneclick), cambiar la tarjeta, cancelar y ver el historial de cobros.',
  },
  {
    label: 'Folios del SII',
    route: '/dashboard/settings/folios',
    group: 'Configuración',
    requires: 'hasDteBilling',
    permission: 'dte:manage_caf',
    purpose: 'Cargar los CAF del SII, ver cuántos folios quedan por tipo de documento y configurar el certificado digital para enviar facturas, notas y guías al SII.',
  },
  {
    label: 'Equipo & Colaboradores',
    route: '/dashboard/settings/users',
    group: 'Configuración',
    permission: 'settings:users',
    purpose: 'Invitar personas, cambiar su rol, restablecer contraseñas y desactivar a quien ya no trabaja contigo.',
  },
  {
    label: 'Roles Personalizados',
    route: '/dashboard/settings/roles',
    group: 'Configuración',
    permission: 'settings:users',
    purpose: 'Crear roles a medida con la lista exacta de permisos.',
  },
  {
    label: 'Importación Masiva',
    route: '/dashboard/settings/import',
    group: 'Configuración',
    permission: 'import:data',
    purpose: 'Cargar productos, contactos, stock e históricos desde Excel, texto o fotos.',
  },
  {
    label: 'Automatizaciones',
    route: '/dashboard/settings/automations',
    group: 'Configuración',
    permission: 'automation:manage',
    purpose: 'Reglas "cuando pase X, hacer Z": correo, aviso en la campanita o webhook.',
  },
  {
    label: 'Auditoría & Trazabilidad',
    route: '/dashboard/settings/audit',
    group: 'Configuración',
    permission: 'audit:read',
    purpose: 'Registro de quién hizo qué y cuándo.',
  },
  { label: 'Mi Perfil', route: '/dashboard/settings/profile', group: 'Configuración', purpose: 'Tus datos de contacto, tu foto y tu actividad reciente.' },
  { label: 'Seguridad', route: '/dashboard/settings/security', group: 'Configuración', purpose: 'Activar la verificación en dos pasos (2FA) de tu cuenta.' },
  {
    label: 'Dispositivos Activos',
    route: '/dashboard/settings/sessions',
    group: 'Configuración',
    purpose: 'El dispositivo con tu sesión vigente (cada usuario solo puede tener uno activo a la vez).',
  },
];

function isAvailable(item: Gated, features: CompanyFeatureFlags, permissions: readonly Permission[]): boolean {
  if (item.requires && !features[item.requires]) return false;
  if (item.permission && !permissions.includes(item.permission)) return false;
  if (item.anyOfPermissions && !item.anyOfPermissions.some((permission) => permissions.includes(permission))) return false;
  return true;
}

/** Pantallas que este usuario en particular puede abrir de verdad: su menú lateral más las subpantallas a las que tiene acceso. */
export function getVisibleNavigation(features: CompanyFeatureFlags, permissions: readonly Permission[]): NavigationEntry[] {
  const fromMenu = buildAvailableWorkspaceNav({ permissions, features }).flatMap((group) =>
    group.links.map((link) => ({
      label: link.label,
      route: link.href,
      group: group.label,
      purpose: SCREEN_PURPOSES[link.id] ?? link.label,
    })),
  );
  const menuRoutes = new Set(fromMenu.map((entry) => entry.route));
  const extras = EXTRA_SCREENS.filter((entry) => !menuRoutes.has(entry.route) && isAvailable(entry, features, permissions));
  return [...fromMenu, ...extras];
}

const ALL_FEATURES = Object.fromEntries(MODULE_KEYS.map((key) => [key, true])) as CompanyFeatureFlags;

/** El mapa completo (todo contratado, todos los permisos). */
export const NAVIGATION_MAP: NavigationEntry[] = getVisibleNavigation(ALL_FEATURES, ALL_PERMISSIONS);

/**
 * Pantalla en la que está parado el usuario, para que el asistente pueda
 * responder "en esta pantalla..." sin que se lo expliquen. Elige la ruta más
 * específica que sea prefijo del path actual.
 */
export function describeCurrentScreen(path: string): NavigationEntry | null {
  const matches = NAVIGATION_MAP.filter((entry) =>
    entry.route === '/dashboard' ? path === '/dashboard' : path === entry.route || path.startsWith(`${entry.route}/`),
  );
  if (matches.length === 0) return null;
  return matches.reduce((best, entry) => (entry.route.length > best.route.length ? entry : best));
}

export interface Workflow extends Gated {
  title: string;
  /** Módulos que además deben estar contratados (todos), aparte de `requires`. */
  alsoRequires?: FeatureKey[];
  steps: string[];
}

/** Recetas de punta a punta que cruzan módulos — el manual documenta cada módulo por separado. */
export const WORKFLOWS: Workflow[] = [
  {
    title: 'Puesta en marcha: dejar el sistema listo para operar',
    steps: [
      'Completa los datos de tu empresa en Configuración → Perfil de Empresa (razón social, RUT, giro, logo y parámetros tributarios).',
      'Si emites documentos tributarios, carga tus folios del SII (CAF) en Configuración → Folios del SII.',
      'Invita a tu equipo en Configuración → Equipo & Colaboradores con su rol; si ningún rol calza, crea uno en Roles Personalizados.',
      'Carga tu catálogo y tu cartera de clientes y proveedores con Configuración → Importación Masiva, en vez de crearlos uno por uno.',
      'Carga el stock inicial de cada producto (Importación Masiva → stock inicial, o un ajuste de inventario).',
      'Recién entonces empieza a vender: si vendes antes de cargar el stock, el Kardex parte descuadrado.',
      'Apaga en Configuración → Módulos y Menú las secciones que tu equipo no usará, para que el menú quede simple.',
    ],
  },
  {
    title: 'Ciclo completo de una venta a crédito, de la cotización al cobro',
    requires: 'hasDteBilling',
    alsoRequires: ['hasTreasury'],
    steps: [
      'Crea la cotización en Ventas → Nueva Venta (tipo Cotización) y envíasela al cliente.',
      'Cuando la acepte, ábrela y usa "Convertir en nota de venta"; desde la nota emite la factura (o la boleta) sin volver a tipear las líneas.',
      'Elige "Crédito 30 días" como forma de pago: la factura queda en Finanzas → Cuentas por Cobrar.',
      'Si el cliente se atrasa, regístralo en Finanzas → Cobranza (gestiones, promesas y recordatorios automáticos).',
      'Cuando pague, usa "Registrar pago" en Cuentas por Cobrar indicando la cuenta bancaria, para que se concilie sola con la cartola.',
      'Si hay que corregir la factura, se hace con una nota de crédito, nunca borrándola.',
    ],
  },
  {
    title: 'Pedido con despacho por partes',
    requires: 'hasDteBilling',
    steps: [
      'Registra el pedido en Ventas → Notas de venta: el stock queda reservado.',
      'En cada entrega, abre la nota y usa "Guía de despacho" (o "Facturar") con solo lo que sale ese día.',
      'Cuando se formaliza, factura las guías desde la misma nota: la factura no vuelve a descontar stock.',
      'La nota muestra por producto lo pedido, despachado y facturado, y se concluye sola al completarse.',
    ],
  },
  {
    title: 'Compra completa: de la necesidad al pago',
    requires: 'hasPurchases',
    steps: [
      'Quien necesita algo lo pide en Compras → Solicitudes de compra; su jefatura la aprueba.',
      'Agrega las cotizaciones de varios proveedores, adjudica al mejor precio y genera las órdenes de compra.',
      'Cuando llega la mercadería, registra la recepción en la orden con las cantidades reales (el stock sube y el PMP se recalcula).',
      'Con la factura del proveedor, usa "Facturar" en la orden (o regístrala desde DTE recibidos).',
      'Si supera el umbral de aprobación, queda pendiente hasta que alguien con permiso la apruebe.',
      'Págala en Finanzas → Cuentas por Pagar o, si son varias, con una Nómina de pago.',
    ],
  },
  {
    title: 'Cierre de mes: qué revisar antes de declarar',
    requires: 'hasAdvancedReports',
    steps: [
      'Verifica que no queden ventas en borrador del mes: si no están emitidas, no entran al F29.',
      'Registra todas las facturas de compra del mes (DTE recibidos te ayuda a no olvidar ninguna).',
      'Cuadra el RCV en Reportes & SII → Registro de Compras y Ventas con el archivo que bajas del SII.',
      'Cierra todos los turnos de caja del POS del mes con su arqueo.',
      'Concilia tus cuentas en Finanzas → Bancos y conciliación.',
      'Si tienes Contabilidad, revisa Contabilidad → Cuadraturas: todo debe cuadrar.',
      'Abre Reportes & SII → Formulario 29 y descarga el Excel del mes para tu contador.',
    ],
  },
  {
    title: 'Conciliar el banco una vez al mes',
    requires: 'hasTreasury',
    steps: [
      'Descarga la cartola del mes desde el portal de tu banco.',
      'En Finanzas → Bancos y conciliación abre la cuenta, presiona "Conciliar" y sube la cartola.',
      'Usa "Conciliar automáticamente" y resuelve lo pendiente: aceptar sugerencia, "Buscar en registros" o "Sin registro en libros".',
      'La cuadratura debe quedar en cero; si no, revisa el saldo inicial y la fecha desde la que concilias.',
    ],
  },
  {
    title: 'Remuneraciones del mes',
    requires: 'hasPayroll',
    steps: [
      'Antes de fin de mes, aprueba las vacaciones pendientes y registra anticipos y préstamos en la ficha de cada trabajador.',
      'En Personas & Equipo → Remuneraciones abre el período y confirma UF, UTM, topes y tasas contra previred.com.',
      'Ajusta días, horas extra, bonos y descuentos y presiona "Calcular liquidaciones".',
      'Revisa las liquidaciones, cuadra la "Planilla de cotizaciones" con Previred y descarga el libro de remuneraciones.',
      'Cierra el período: las liquidaciones quedan congeladas y visibles en el portal de cada trabajador.',
    ],
  },
  {
    title: 'Cuadrar el inventario cuando el stock no calza con la bodega',
    requires: 'hasInventory',
    steps: [
      'Abre una toma de inventario en Inventario → Toma de inventario para la bodega que te preocupa.',
      'Cuenta con el lector o a mano y revisa el filtro "Con diferencia".',
      'Para diferencias grandes, abre el Kardex del producto y busca el movimiento que descuadró (una venta sin descontar, una recepción duplicada).',
      'Contabiliza la toma: el stock se ajusta a lo contado y queda trazado en el Kardex y en Auditoría.',
    ],
  },
  {
    title: 'Reparar un equipo de punta a punta',
    requires: 'hasServiceDesk',
    steps: [
      'Recibe el equipo en Operaciones → Servicio técnico → "Recibir equipo" y entrega el comprobante con el enlace de seguimiento.',
      'Diagnostica, arma el presupuesto (repuestos y mano de obra) y envíalo al cliente: lo aprueba desde su enlace.',
      'Repara y márcalo "Listo para retiro" (el cliente lo ve en su enlace).',
      'Genera la nota de venta del cobro, emite la boleta o factura y entrega el equipo.',
    ],
  },
  {
    title: 'Fabricar un producto y conocer su costo real',
    requires: 'hasProduction',
    steps: [
      'Crea los insumos y el producto terminado en el Catálogo de Productos.',
      'Arma su receta en Operaciones → Recetas.',
      'Crea una orden en Operaciones → Producción, iníciala y, al terminar, registra el consumo real y la mano de obra.',
      'El producto entra a bodega con su costo unitario real y ya puedes venderlo con margen correcto.',
    ],
  },
  {
    title: 'Alguien nuevo entra al equipo (o alguien se va)',
    permission: 'settings:users',
    steps: [
      'Entra: en Configuración → Equipo & Colaboradores usa "+ Agregar Colaborador" con su correo y su rol.',
      'Si ningún rol base calza, crea un rol personalizado con los permisos exactos y asígnaselo.',
      'Se va: desactívalo en la misma pantalla. No lo elimines: sus documentos y su rastro en Auditoría deben seguir existiendo.',
      'Desactivar corta el acceso de inmediato, no cuando expire su sesión.',
    ],
  },
  {
    title: 'Montar un certamen de principio a fin',
    requires: 'hasEventProjects',
    steps: [
      'Crea el certamen en Certámenes & Eventos con su fecha de gala, recinto y presupuesto, y marca los requisitos de inscripción (edad, ser chilena, Instagram, foto).',
      'Abre la convocatoria en Candidatas & Staff y comparte el enlace de postulación; avanza las fichas en el Tablero de casting y numera a las oficiales.',
      'Envía los contratos de imagen a firmar y controla los pendientes en Contratos firmados.',
      'Arma el tarifario de auspicios, registra los contratos y cumple sus entregables con evidencia.',
      'Publica el sitio del certamen y crea los afiches de campaña.',
      'Configura entradas y votación del público; cobra las cuotas de las candidatas con Cuotas & Mensualidades.',
      'Arma la escaleta, el vestuario, las credenciales y las rondas del jurado; usa el checklist "¿Listos para la gala?" del centro de mando.',
      'El día del evento: modo show, check-in de entradas y credenciales, votación del jurado y acta.',
      'Al final revisa las finanzas del certamen en su centro de mando.',
    ],
  },
];

/**
 * Guía por rubro: supermercados, minimarkets y almacenes. Son recetas como
 * `WORKFLOWS`, pero agrupadas por cómo se opera una tienda de autoservicio
 * (caja, góndola, bodega, perecibles, proveedores). Cada una exige sus
 * módulos: una empresa sin Métricas de retail no ve la receta de reposición.
 * Regla de siempre: todo botón y pantalla citado existe hoy; lo que todavía
 * no existe (promociones automáticas en caja, puntos de fidelización,
 * verificador de precios) vive en `docs/supermercado.md`, no aquí.
 */
export const SUPERMARKET_GUIDE: Workflow[] = [
  {
    title: 'Supermercado · Dejar la tienda lista antes de abrir',
    requires: 'hasPos',
    alsoRequires: ['hasInventory'],
    steps: [
      'Carga el catálogo con Configuración → Importación Masiva (SKU, nombre, precio neto, unidad, categoría, exento o afecto, código de barras y PLU de balanza): usa la categoría como sección o pasillo, porque las métricas y los filtros se agrupan por ella.',
      'Revisa los exentos uno por uno: solo lo que la ley declara exento. Un producto marcado por error cobra menos IVA del que corresponde.',
      'Para six-packs, cajas y packs agrega "Empaques" en la ficha del producto con su propio código: escanear el código del pack suma sus unidades.',
      'Productos de balanza (fiambres, carnes, quesos, frutas y verduras): unidad Kilo y su "PLU de balanza" en la ficha; después configura "Etiquetas de balanza" en Configuración → Perfil de Empresa para que la caja lea la etiqueta con el peso.',
      'Perecibles (lácteos, carnes, panadería envasada): marca "Maneja lotes y vencimiento" para que cada recepción registre lote y fecha y la venta descuente primero lo que vence antes.',
      'Crea una caja por cada mesón en Punto de Venta ("+ Nueva caja") indicando la bodega de la sala de ventas, e invita a cada cajero con su propia cuenta: cada uno abre y cierra su turno.',
      'Carga el stock inicial (Importación Masiva o una toma de inventario) ANTES de la primera venta, e imprime las etiquetas de góndola en Inventario → Etiquetas.',
    ],
  },
  {
    title: 'Supermercado · Un día en caja, de la apertura al cierre',
    requires: 'hasPos',
    steps: [
      'Cada cajero entra con su usuario, abre su caja en Punto de Venta y declara el fondo inicial contado.',
      'Escanea los productos. Al primero se pide el RUT: Enter sin escribir es consumidor final, para que la fila no se detenga. Las etiquetas de la balanza se escanean igual y entran con su peso.',
      'Para varias unidades iguales escribe la cantidad, un asterisco y escanea (por ejemplo 6*). Si un cliente olvidó algo, "Poner en espera" (F6) y atiende al siguiente.',
      'Cobra con F9: E efectivo, D débito, C crédito, T transferencia. Con tarjeta, cobra primero en el terminal de pagos y confirma en la caja cuando salga aprobado: el sistema no se conecta al terminal. Si el cliente paga una parte en efectivo y el resto con tarjeta, usa "Dividir el pago entre varios medios" (P).',
      'Para fiar, el cliente necesita un "Límite de crédito" en Contactos: en la caja escribe su RUT y cobra con "Fiado" (F). Lo que debe se cobra con "Cobrar fiado", también con varios medios.',
      'Durante el día registra los retiros a bóveda en "Caja y arqueo" → "Movimiento de efectivo": así el arqueo del cierre cuadra.',
      'Si se corta internet, la caja sigue vendiendo: entrega un "COMPROBANTE PROVISORIO" y guarda la venta en el equipo; al volver la conexión se registra sola con su boleta. No recargues la pantalla durante el corte y revisa "Ventas sin conexión por revisar" si alguna queda con problema (por ejemplo, un precio que cambió).',
      'Al cerrar, cuenta el efectivo y cierra el turno con su diferencia explicada (la caja no cierra mientras tenga ventas sin conexión sin registrar). El supervisor revisa todas las cajas en "Turnos y multicaja".',
    ],
  },
  {
    title: 'Supermercado · Club de clientes con puntos y ofertas por correo',
    requires: 'hasLoyaltyClub',
    // El club vive dentro de Fidelización y suma puntos en la caja.
    alsoRequires: ['hasCustomerCare', 'hasPos'],
    steps: [
      'En Club de clientes → "Reglas del club" define cuántos pesos dan un punto y el texto que acepta el cliente para recibir ofertas (revísalo con tu asesor legal), marca "Club activo" y guarda.',
      'En la caja, cuando el cliente da su RUT aparece "Inscribir en el club": el cajero le lee el texto y marca que acepta ofertas solo si dice que sí. Desde esa venta suma puntos y la pantalla del vuelto muestra cuántos.',
      'Las compras anuladas descuentan los puntos que dieron. Los ajustes a mano quedan con su motivo. Canjear puntos todavía no está disponible.',
      'Para avisar las ofertas, conecta la cuenta de Brevo del supermercado en Configuración → Perfil de Empresa → Integraciones y arma una campaña en Club de clientes → Campañas: productos destacados, fecha de término y a quién le llega (por ejemplo, quienes no compran hace 30 días).',
      'Envíate una prueba, envía y deja la pantalla abierta mientras sale. Cada correo trae su enlace de baja; los resultados muestran cuántos destinatarios compraron después, sin aperturas ni clics.',
    ],
  },
  {
    title: 'Supermercado · Recibir a los proveedores',
    requires: 'hasInventory',
    steps: [
      'Si compraste con orden de compra (Compras → Órdenes de Compra), registra la recepción en la orden con las cantidades que llegaron de verdad: el stock sube y el costo PMP se recalcula.',
      'Si el distribuidor llega en ruta sin orden, el bodeguero usa la app Bodega móvil → "Llegada de mercadería" con el proveedor, el lote y el vencimiento de los perecibles. La llegada no crea la factura del proveedor: regístrala después en Compras o desde DTE recibidos.',
      'No registres la misma mercadería por los dos caminos (recepción de la orden y llegada en la app): el stock quedaría duplicado.',
      'Guarda la factura o su foto en Archivo de facturas para tener el respaldo por proveedor.',
    ],
  },
  {
    title: 'Supermercado · Perecibles, vencimientos y mermas',
    requires: 'hasInventory',
    steps: [
      'Revisa Inventario → Lotes y vencimientos para ver qué vence pronto en cada bodega y muévelo a la vista o a una oferta antes de que venza.',
      'Lo que se bota (vencido, mal estado, roto) se registra como salida con su motivo: desde la app Bodega móvil → "Salida o merma", con foto de respaldo, o con un ajuste de stock en Inventario.',
      'Con "Mermas y responsables" cada pérdida queda con quién responde (la tienda, el proveedor o el seller) según los acuerdos que guardaste por motivo, para descontárselo al proveedor sin discusión. Esa pantalla también avisa por la campanita de los lotes por vencer.',
      'Revisa Movimientos de bodega para ver quién registró cada merma, con qué motivo y su foto.',
    ],
  },
  {
    title: 'Supermercado · Reponer la góndola y pedir a tiempo',
    requires: 'hasRetailMetrics',
    alsoRequires: ['hasInventory'],
    steps: [
      'Abre Métricas de retail → Retail en vivo en la bodega de la sala: muestra qué se agota pronto (días restantes) y qué quedó agotado aunque se seguía vendiendo.',
      'Si hay stock en la bodega de reserva, trasládalo a la sala (Inventario → ajuste "Traslado entre bodegas", o la app Bodega móvil → "Traslado entre bodegas"): la caja solo descuenta de la bodega de su caja.',
      'Para pedir al proveedor, Reposición predictiva calcula cuándo se agota cada producto y cuánto pedir con su ritmo, el día de la semana, los días de pago y el tiempo de entrega; "Crear solicitud de compra" deja el borrador en Compras.',
      'Una vez al mes revisa Stock muerto (lo que no rota) y Canasta cruzada (qué se compra junto) para decidir ubicaciones, liquidaciones y combos.',
    ],
  },
  {
    title: 'Supermercado · Contar el inventario por sección',
    requires: 'hasInventory',
    steps: [
      'Abre una toma de inventario por bodega en Inventario → Toma de inventario y escribe en la nota la sección o pasillo que vas a contar.',
      'Cuenta con el lector: cada código suma una unidad, o las del empaque. Se puede seguir vendiendo mientras cuentas.',
      'Revisa el filtro "Con diferencia" antes de "Contabilizar": el faltante queda como pérdida y, con "Mermas y responsables", también se puede asignar a quien responde.',
      'Contar una sección distinta cada semana (en vez de todo una vez al año) detecta antes los robos, las mermas no registradas y los errores de recepción.',
    ],
  },
  {
    title: 'Supermercado · Cambiar precios y armar ofertas',
    requires: 'hasPos',
    alsoRequires: ['hasInventory'],
    steps: [
      'El precio que cobra la caja es siempre el del Catálogo de Productos: cámbialo ahí (precio neto; el sistema calcula el IVA). Al cobrar, el servidor vuelve a leer el precio del catálogo, así que el cambio vale desde la siguiente venta; la pantalla de la caja lo muestra al actualizar su catálogo.',
      'Reimprime de inmediato la etiqueta de góndola del producto en Inventario → Etiquetas y, si se vende por balanza, actualiza también el precio en la balanza.',
      'Hoy la caja no aplica promociones automáticas (2x1, segunda unidad a mitad de precio): una oferta se hace cambiando el precio del producto mientras dure, y volviéndolo a su precio al terminar.',
      'Con Métricas de retail → Mapa de calor puedes ver después cómo reaccionó la venta a cada cambio de precio.',
    ],
  },
  {
    title: 'Supermercado · Cierre del día y del mes',
    requires: 'hasPos',
    steps: [
      'Al cierre del día, verifica en "Turnos y multicaja" que todas las cajas cerraron su turno con su arqueo.',
      'Para revisar o entregar las boletas del período usa Exportar datos (boletas por fecha, con la misma vista en pantalla y en Excel).',
      'En el mes, concilia los abonos de las ventas con tarjeta en Finanzas → Bancos y conciliación y prepara el F29 en Reportes & SII si tienes esos módulos.',
    ],
  },
];

/** Recetas de la guía de supermercado cuyos módulos están contratados y a las que el usuario tiene acceso. */
export function getVisibleSupermarketGuide(features: CompanyFeatureFlags, permissions: readonly Permission[]): Workflow[] {
  return SUPERMARKET_GUIDE.filter((workflow) => isAvailable(workflow, features, permissions) && (workflow.alsoRequires ?? []).every((key) => features[key]));
}

export interface TroubleshootingItem extends Gated {
  problem: string;
  answer: string[];
}

/** Síntoma → causa → qué hacer, para las trabas que son reglas de negocio y no errores. */
export const TROUBLESHOOTING: TroubleshootingItem[] = [
  {
    problem: 'No veo un módulo o una opción que sé que existe',
    answer: [
      'Son dos cosas distintas: el plan de tu empresa (qué módulos se contrataron) y tu rol (qué permisos te dieron).',
      'Si nadie de tu empresa lo ve, es el plan o la sección está apagada en Configuración → Módulos y Menú.',
      'Si otros lo ven y tú no, es tu rol: pide al administrador que lo revise en Configuración → Equipo & Colaboradores o en Roles Personalizados.',
    ],
  },
  {
    problem: 'El sistema no me deja vender porque no hay stock',
    requires: 'hasInventory',
    answer: [
      'Por defecto está bloqueado vender más de lo que hay en la bodega, para que el Kardex no quede negativo.',
      'Si el stock del sistema está mal, corrígelo con un ajuste o una toma de inventario, no forzando la venta.',
      'Si tu negocio vende contra pedido, el Dueño puede activar "Permitir ventas con stock negativo" en Configuración → Perfil de Empresa.',
    ],
  },
  {
    problem: 'Emití un documento con un error',
    requires: 'hasDteBilling',
    answer: [
      'Si todavía está en borrador, edítalo y emítelo.',
      'Si ya está emitido y no se envió al SII, usa "Anular" en el listado de Ventas: repone stock y revierte pagos.',
      'Si es una boleta de un turno de caja ya cerrado, no se puede anular: emite una Nota de Crédito que la referencie.',
      'Después emite el documento correcto (con "Duplicar" ahorras tipear de nuevo).',
    ],
  },
  {
    problem: 'Mis documentos salen sin validez tributaria o con folio interno',
    requires: 'hasDteBilling',
    answer: [
      'Sin un CAF vigente, el sistema numera con un contador interno y el documento no tiene validez ante el SII.',
      'Carga los folios en Configuración → Folios del SII (descárgalos en sii.cl → Timbraje Electrónico) antes de seguir emitiendo.',
    ],
  },
  {
    problem: 'Los números del F29 no me cuadran',
    requires: 'hasAdvancedReports',
    answer: [
      'Revisa que todas las ventas del período estén emitidas y no en borrador.',
      'Revisa que estén registradas todas las facturas de compra del mes: son tu crédito fiscal. El RCV te muestra las que faltan.',
      'El remanente de crédito fiscal del mes anterior se arrastra al siguiente: un mes puede salir en cero por eso.',
      'Si un producto afecto quedó marcado exento en el catálogo, el débito sale bajo.',
    ],
  },
  {
    problem: 'El costo de un producto cambió solo',
    requires: 'hasInventory',
    answer: [
      'Es el Precio Medio Ponderado (PMP): al recibir una compra, el costo se recalcula como promedio entre lo que tenías y lo que entró.',
      'Si el costo saltó a un valor raro, revisa el Kardex: casi siempre es una compra con la cantidad o el precio mal ingresados.',
    ],
  },
  {
    problem: 'La caja del POS no cuadra al cerrar el turno',
    requires: 'hasPos',
    answer: [
      'El arqueo compara el efectivo esperado con lo contado. Débito, crédito y transferencias no cuentan para el cajón.',
      'Revisa las boletas anuladas (ya están descontadas: no registres además un retiro) y los pagos con el medio equivocado.',
      'Cierra igual el turno con la diferencia explicada: dejarlo abierto descuadra el día siguiente.',
    ],
  },
  {
    problem: 'La caja no reconoce la etiqueta de la balanza',
    requires: 'hasPos',
    answer: [
      'La empresa debe tener activada la lectura en Configuración → Perfil de Empresa → "Etiquetas de balanza", con el mismo largo de PLU y los mismos prefijos con que imprime la balanza. Usa "Probar una etiqueta" con una etiqueta real para comprobarlo.',
      'El producto debe tener su "PLU de balanza" en el Catálogo de Productos, igual al número que tiene en la balanza (los ceros a la izquierda no importan). Después presiona "Actualizar catálogo" en la caja.',
      'Si dice que no pasó el dígito verificador, la etiqueta se leyó mal o está dañada: vuelve a escanearla o escribe el código completo.',
    ],
  },
  {
    problem: 'El total de un producto de balanza no calza con la etiqueta',
    requires: 'hasPos',
    answer: [
      'La caja cobra el precio del catálogo por el peso, nunca el precio impreso. Si la balanza tiene otro precio, actualízala con el del catálogo.',
      'Con etiquetas que traen el precio (no el peso), la caja calcula el peso con el precio del catálogo y lo redondea al gramo: puede diferir en unos pesos. Si tu balanza puede imprimir el peso, configúrala así.',
    ],
  },
  {
    problem: 'Hay stock en bodega pero la caja dice que no hay',
    requires: 'hasPos',
    answer: [
      'Cada caja descuenta de UNA bodega (la que se eligió al crearla). Si la mercadería está en la bodega de reserva, trasládala a la bodega de la sala antes de venderla.',
      'Las reservas de la tienda en línea y las notas de venta abiertas también descuentan del disponible de la caja.',
    ],
  },
  {
    problem: 'No puedo cerrar la caja',
    requires: 'hasPos',
    answer: ['Cada cajero puede cerrar su propio turno desde Caja y arqueo. Para cerrar el turno de otra persona necesitas permiso de supervisión (por defecto Dueño y Administrador), desde Turnos y multicaja → Ver turno. Actualiza el arqueo y explica cualquier diferencia antes de confirmar.'],
  },
  {
    problem: 'Una compra quedó "Pendiente de aprobación" o "No coincide con OC"',
    requires: 'hasPurchases',
    answer: [
      'Pendiente de aprobación: supera el umbral definido en Perfil de Empresa; alguien con permiso de aprobar compras debe aprobarla.',
      'No coincide con OC: la factura difiere de su orden de compra; corrígela o pide a quien tenga el permiso que autorice la diferencia. Mientras tanto no se puede pagar.',
    ],
  },
  {
    problem: 'Un cliente no recibe los recordatorios de cobranza',
    requires: 'hasTreasury',
    answer: [
      'Revisa que tenga correo en su ficha de Clientes & Proveedores.',
      'Revisa que los recordatorios estén activados en Finanzas → Cobranza y que ese cliente no los tenga pausados.',
      'Cada documento recibe cada aviso una sola vez.',
    ],
  },
  {
    problem: 'La conciliación bancaria no cuadra',
    requires: 'hasTreasury',
    answer: [
      'Revisa el saldo inicial y la fecha "Conciliar desde" de la cuenta.',
      'Revisa los movimientos "Sin registro en libros" y los cobros registrados en otra cuenta bancaria.',
    ],
  },
  {
    problem: 'No puedo publicar un sitio web',
    requires: 'hasWebSites',
    answer: [
      'Abre la pestaña "Qué le falta": los ítems obligatorios (portada con título, forma de contacto, enlaces válidos, textos de ejemplo reemplazados) bloquean la publicación.',
      'Publicar requiere el permiso de publicar sitios (Dueño o Administrador).',
    ],
  },
  {
    problem: 'Un cliente pagó en la tienda y no veo la venta',
    requires: 'hasEcommerce',
    answer: [
      'Abre Tienda en línea → Pedidos → "Requieren atención": si el pago llegó pero la venta no se pudo emitir (por ejemplo, ya no había stock), el pedido muestra el motivo. Repón el stock y pulsa "Reintentar emitir la venta".',
      'Un pedido pagado por transferencia o al retirar se confirma a mano: ábrelo y pulsa "Confirmar pago recibido".',
      'Un pedido pagado en línea se confirma solo, consultando a la pasarela con el monto exacto. Si no avanza, recarga el pedido: si el cobro no calza con el monto, queda sin aplicar y te avisamos.',
    ],
  },
  {
    problem: 'Un jurado no puede votar',
    requires: 'hasJudging',
    answer: [
      'La ronda debe estar abierta con "Votar ahora" y tener al menos un criterio.',
      'Revisa que el jurado use su propio enlace (botón "Link") y que su planilla no esté ya enviada: una vez enviada queda bloqueada.',
    ],
  },
  {
    problem: 'Olvidé mi contraseña o no puedo entrar',
    answer: [
      'Usa "¿La olvidaste?" en la pantalla de inicio de sesión.',
      'Si tienes 2FA y perdiste el teléfono, usa uno de tus códigos de respaldo.',
      'Si tu usuario fue desactivado, tiene que reactivarte el administrador de tu empresa.',
    ],
  },
  {
    problem: 'Cargué un archivo por importación y quedó mal',
    permission: 'import:data',
    answer: [
      'La importación muestra una vista previa antes de guardar: si algo se ve mal ahí, no confirmes y corrige el archivo.',
      'Si ya confirmaste, corrige los registros en su propia pantalla, o con un ajuste de inventario si fue stock.',
      'Para tandas grandes, prueba primero con un archivo chico.',
    ],
  },
];

export interface GlossaryTerm {
  term: string;
  definition: string;
}

/** Vocabulario tributario y del sistema que el asistente puede explicar sin inventar. */
export const GLOSSARY: GlossaryTerm[] = [
  {
    term: 'IVA',
    definition: 'Impuesto al Valor Agregado, 19% en Chile, sobre el monto neto de las líneas afectas. Los productos marcados como exentos no lo pagan.',
  },
  { term: 'Neto / Bruto', definition: 'El neto es el monto sin IVA; el bruto es el neto más el IVA. Los montos finales se manejan en pesos enteros.' },
  { term: 'Débito fiscal', definition: 'El IVA que recaudaste en tus ventas del período y le debes al SII.' },
  { term: 'Crédito fiscal', definition: 'El IVA que pagaste en tus compras del período y puedes descontar del débito.' },
  {
    term: 'Remanente de crédito fiscal',
    definition: 'Cuando el crédito del mes supera al débito, la diferencia queda como remanente y se arrastra al mes siguiente.',
  },
  {
    term: 'F29',
    definition:
      'Formulario mensual del SII donde se declara el IVA y el PPM. El sistema lo calcula sobre tus documentos reales como apoyo; la declaración la hace tu contador.',
  },
  {
    term: 'PPM',
    definition: 'Pago Provisional Mensual: anticipo del impuesto a la renta, un porcentaje de tus ventas netas. La tasa se configura en el Perfil de Empresa.',
  },
  {
    term: 'RCV',
    definition: 'Registro de Compras y Ventas: el libro que el SII arma con los documentos electrónicos informados. Se cuadra con el ERP antes de declarar.',
  },
  {
    term: 'DTE',
    definition:
      'Documento Tributario Electrónico: boleta (39), factura afecta (33), factura exenta (34), guía de despacho (52), nota de débito (56) y nota de crédito (61).',
  },
  {
    term: 'Folio',
    definition:
      'Número correlativo de cada documento tributario. No se reutiliza ni se salta: un documento emitido se corrige con nota de crédito, no borrándolo.',
  },
  {
    term: 'CAF',
    definition:
      'Código de Autorización de Folios: archivo del SII que autoriza un rango de folios para un tipo de documento y trae la llave con que se timbra.',
  },
  { term: 'Timbre electrónico (TED)', definition: 'Firma que va en cada documento emitido con CAF; permite verificar que no fue alterado.' },
  { term: 'Cotización', definition: 'Propuesta de precio al cliente. No es un documento tributario: no usa folio ni mueve stock.' },
  { term: 'Nota de venta', definition: 'Pedido del cliente que reserva stock y se factura o despacha por partes.' },
  { term: 'Guía de despacho', definition: 'Documento que acompaña la mercadería que sale; mueve stock y después se factura.' },
  { term: 'Nota de crédito', definition: 'Documento que anula o rebaja, total o parcialmente, uno emitido antes.' },
  {
    term: 'PMP',
    definition: 'Precio Medio Ponderado: el costo unitario de un producto, recalculado en cada compra como promedio entre el stock que tenías y lo que entró.',
  },
  {
    term: 'Kardex',
    definition: 'Historial de movimientos de un producto: cada entrada, salida, ajuste y transferencia, con cantidad, costo y documento de origen.',
  },
  { term: 'Stock valorizado', definition: 'La cantidad en bodega multiplicada por su costo PMP vigente: el valor contable del inventario.' },
  {
    term: 'Lote / FEFO',
    definition: 'Un lote agrupa unidades con la misma fecha de vencimiento. FEFO ("primero en vencer, primero en salir") es la regla con que se despachan.',
  },
  {
    term: 'Boleta de honorarios',
    definition: 'Documento de un profesional independiente por sus servicios, con una retención de impuesto calculada con la tasa de tu empresa.',
  },
  { term: 'Cuenta por cobrar (CxC)', definition: 'Lo que un cliente te debe por un documento a crédito todavía no pagado del todo.' },
  { term: 'Cuenta por pagar (CxP)', definition: 'Lo que le debes a un proveedor por una factura todavía no pagada del todo.' },
  { term: 'Conciliación bancaria', definition: 'Comparar la cartola del banco con tus cobros y pagos registrados para que ambos saldos calcen.' },
  { term: 'Nómina de pago', definition: 'Lote de facturas de proveedores que se pagan juntas con un archivo para el portal del banco.' },
  { term: 'Arqueo de caja', definition: 'Conteo del efectivo al cerrar un turno del POS, comparado contra lo esperado, dejando la diferencia declarada.' },
  {
    term: 'Liquidación de sueldo',
    definition: 'Detalle mensual del sueldo de un trabajador: haberes, descuentos previsionales, impuesto único y líquido a pagar.',
  },
  {
    term: 'Previred',
    definition:
      'Plataforma donde se pagan las cotizaciones previsionales y que publica cada mes los indicadores (UF, UTM, topes y tasas) que usa el cálculo de sueldos.',
  },
  {
    term: 'UF / UTM',
    definition: 'Unidades reajustables chilenas. Se usan para topes previsionales, planes de salud y tramos del impuesto único; su valor se confirma cada mes.',
  },
  { term: 'Finiquito', definition: 'Documento que cierra la relación laboral con el cálculo de lo que se le debe al trabajador al término del contrato.' },
  {
    term: 'PLU de balanza',
    definition: 'El número con que la balanza identifica un producto pesable. Se escribe en la ficha del producto para que la caja reconozca la etiqueta que imprime la balanza.',
  },
  {
    term: 'Etiqueta de balanza',
    definition:
      'Código de barras EAN-13 que empieza con 20 a 29 (uso interno de cada tienda) y que trae el PLU del producto y su peso o su precio. La caja lo lee si la empresa configuró el formato.',
  },
  { term: 'Sell-through', definition: 'Qué parte del stock disponible en un período ya se vendió: lo vendido ÷ (stock al inicio + lo que entró).' },
  { term: 'Días de inventario', definition: 'Para cuántos días alcanza el stock de un producto con su venta diaria reciente (contando solo días completos con stock).' },
  { term: 'Merma', definition: 'Mercadería que se pierde: vencida, en mal estado, rota o faltante en un conteo. Se registra como salida con su motivo y no como venta.' },
  { term: 'Quiebre de stock', definition: 'Cuando un producto que se vende se queda sin stock en la sala: es venta perdida, por eso se vigila en Retail en vivo y Reposición predictiva.' },
  { term: 'Stock muerto', definition: 'Productos con stock que llevan muchos días sin venderse ni trasladarse: plata detenida en la bodega.' },
  { term: 'Lift (canasta cruzada)', definition: 'Cuántas veces más de lo esperado por azar aparecen dos productos juntos en la misma boleta. Mayor que 1 = se compran juntos.' },
  { term: 'NPS / CSAT', definition: 'Indicadores de satisfacción: CSAT mide qué tan conforme quedó el cliente (1 a 5) y NPS cuánto te recomendaría (0 a 10).' },
  { term: 'RFM', definition: 'Segmentación de clientes por Recencia (cuándo compró), Frecuencia (cuántas veces) y Monto (cuánto).' },
  { term: 'Canje', definition: 'Aporte de un auspiciador en productos o servicios en vez de dinero; se valoriza y se reporta aparte del efectivo.' },
];

/** Flujos cuyos módulos están todos contratados y a los que el usuario tiene acceso. */
export function getVisibleWorkflows(features: CompanyFeatureFlags, permissions: readonly Permission[]): Workflow[] {
  return WORKFLOWS.filter((workflow) => isAvailable(workflow, features, permissions) && (workflow.alsoRequires ?? []).every((key) => features[key]));
}

/** Problemas frecuentes aplicables al plan y al rol de este usuario. */
export function getVisibleTroubleshooting(features: CompanyFeatureFlags, permissions: readonly Permission[]): TroubleshootingItem[] {
  return TROUBLESHOOTING.filter((item) => isAvailable(item, features, permissions));
}

/**
 * Los flujos, los problemas frecuentes y el glosario, con la forma de una
 * sección del manual, para mostrarlos en `/dashboard/manual` y en el Word con
 * el mismo buscador e impresión que el resto. Sin `permissions` (manual de
 * la empresa) se filtran solo por módulos contratados.
 */
export function getKnowledgeAsManualSections(features: CompanyFeatureFlags, permissions?: readonly Permission[]): ManualSection[] {
  const effectivePermissions = permissions ?? ALL_PERMISSIONS;
  const sections: ManualSection[] = [];

  const workflows = getVisibleWorkflows(features, effectivePermissions);
  if (workflows.length > 0) {
    sections.push({
      id: 'flujos',
      key: 'always',
      chapter: 'Referencia',
      title: 'Flujos completos (de principio a fin)',
      summary: 'Las tareas reales casi siempre cruzan varios módulos. Aquí están en orden, de punta a punta.',
      route: '/dashboard',
      screenshot: null,
      topics: workflows.map((workflow, index) => ({ id: `flujo-${index}`, title: workflow.title, steps: workflow.steps })),
    });
  }

  const supermarket = getVisibleSupermarketGuide(features, effectivePermissions);
  if (supermarket.length > 0) {
    sections.push({
      id: 'guia-supermercado',
      key: 'always',
      chapter: 'Referencia',
      title: 'Guía para supermercados, minimarkets y almacenes',
      summary:
        'Cómo operar una tienda de autoservicio con los módulos que tienes: dejar la tienda lista, la caja del día, proveedores, perecibles y mermas, reposición, conteos, precios y cierre.',
      route: '/dashboard',
      screenshot: null,
      topics: supermarket.map((workflow, index) => ({ id: `supermercado-${index}`, title: workflow.title.replace(/^Supermercado · /, ''), steps: workflow.steps })),
    });
  }

  const troubleshooting = getVisibleTroubleshooting(features, effectivePermissions);
  if (troubleshooting.length > 0) {
    sections.push({
      id: 'problemas-frecuentes',
      key: 'always',
      chapter: 'Referencia',
      title: 'Problemas frecuentes',
      summary: 'Cuando el sistema "no te deja", casi siempre es una regla de negocio que te protege. Aquí está la causa y qué hacer.',
      route: '/dashboard',
      screenshot: null,
      topics: troubleshooting.map((item, index) => ({ id: `problema-${index}`, title: item.problem, steps: item.answer })),
    });
  }

  sections.push({
    id: 'glosario',
    key: 'always',
    chapter: 'Referencia',
    title: 'Glosario',
    summary: 'Los términos tributarios y del sistema explicados en simple.',
    route: '/dashboard',
    screenshot: null,
    topics: [{ id: 'glosario', title: 'Qué significa cada término', steps: GLOSSARY.map((entry) => `${entry.term}: ${entry.definition}`) }],
  });

  return sections;
}
