/**
 * Mapa de datos personales (Ley 21.719): qué modelos de la base guardan datos de
 * una persona natural, cómo se la ubica, qué se le entrega al ejercer el
 * derecho de acceso y qué pasa con ese dato si pide la supresión.
 *
 * Es la ÚNICA fuente para el buscador de datos de una persona
 * (`personal-data.service.ts`) y el punto de partida de la retención y del
 * registro de actividades. Un modelo nuevo con datos de personas NO puede
 * quedar fuera: `tests/privacy-data-map.test.ts` recorre el DMMF de Prisma y
 * falla si un modelo con campos como correo, teléfono, RUT, dirección o IP no
 * está declarado aquí (como fuente, cubierto por otro, o descartado con motivo).
 *
 * Este archivo es puro (sin Prisma ni servidor) para poder importarlo desde
 * pruebas, pantallas y tareas programadas.
 */

/** Categoría legal del dato (art. 2 g, 16, 16 quáter de la ley). */
export type PersonalDataCategory =
  /** Dato personal común. */
  | 'COMMON'
  /** Sensible: salud, biométrico, situación socioeconómica, etc. */
  | 'SENSITIVE'
  /** De niños, niñas o adolescentes. */
  | 'MINOR'
  /** Situación socioeconómica (la ley la trata como sensible: art. 2 g). */
  | 'SOCIOECONOMIC'
  /** Dato técnico de trazabilidad (IP, navegador). */
  | 'TECHNICAL';

/**
 * Qué se hace con el registro cuando el titular pide la supresión:
 *  - ERASABLE: se puede eliminar a pedido (no hay obligación de conservarlo);
 *  - LEGAL_RETENTION: hay obligación legal (tributaria, contable, laboral) o
 *    contractual de conservarlo; se bloquea para otros usos y se rectifica;
 *  - ACCOUNT: cuenta de acceso al sistema (se gestiona desde Equipo);
 *  - SECURITY_LOG: traza de seguridad; se conserva por tiempo acotado y la IP
 *    se seudonimiza.
 */
export type ErasureTreatment = 'ERASABLE' | 'LEGAL_RETENTION' | 'ACCOUNT' | 'SECURITY_LOG';

/** Permisos que pueden restringir una fuente (la búsqueda NO salta la separación de permisos del resto del sistema). */
export type SourcePermission = 'payroll:read' | 'academy:read' | 'memberbilling:read' | 'websites:read' | 'crm:read' | 'treasury:read' | 'expenses:approve';

export interface RutFieldSpec {
  field: string;
  /** Campo de `select` con el que se compara para decir por qué apareció el registro (por omisión, `field`). */
  selectField?: string;
  /**
   * `clean`: el campo guarda el RUT sin puntos ni guion (`rutClean`).
   * `formatted`: guarda el RUT con formato libre; se busca por ambas formas.
   */
  format: 'clean' | 'formatted';
}

export interface PersonalDataSource {
  /** Clave de la sección en la respuesta de acceso. Estable: la usa la copia que se entrega al titular. */
  key: string;
  /** Modelo de Prisma (PascalCase). */
  model: string;
  label: string;
  /** Id de `PROCESSING_ACTIVITIES` que describe este tratamiento. */
  activityId: string;
  categories: readonly PersonalDataCategory[];
  /** Campos que ubican a la persona por correo. */
  emailFields: readonly string[];
  /** Campos que ubican a la persona por RUT. */
  rutFields: readonly RutFieldSpec[];
  /** Campos que se entregan en el acceso. Siempre explícitos: nunca `include` ni credenciales. */
  select: readonly string[];
  /** Se quitan de lo que se muestra si quien consulta no tiene el permiso sensible. */
  sensitiveFields?: readonly string[];
  /** Permiso que debe tener quien consulta; sin él la sección se omite y solo se avisa que existe. */
  permission?: SourcePermission;
  /** Texto con el que se avisa que la sección existe pero no se muestra. */
  omittedLabel?: string;
  hrefTemplate: string | null;
  treatment: ErasureTreatment;
  /** Por qué se conserva (obligatorio cuando `treatment` es `LEGAL_RETENTION`). */
  retentionReason?: string;
  /** Datos de la misma persona que viven en otros registros y se revisan desde su ficha. */
  related?: readonly string[];
  /** `membership`: no tiene `companyId`; se llega por sus membresías en la empresa (portal de proveedores). */
  scope?: 'company' | 'supplier-membership';
  /** Cuántos registros se traen como máximo. */
  take?: number;
  orderBy?: string;
}

const CANDIDATE_SENSITIVE = ['condicionesMedicas', 'guardianName', 'guardianRut', 'birthDate'] as const;

export const PERSONAL_DATA_SOURCES: readonly PersonalDataSource[] = [
  {
    key: 'candidates',
    model: 'Candidate',
    label: 'Postulaciones y candidatas',
    activityId: 'candidates',
    categories: ['COMMON', 'SENSITIVE', 'MINOR'],
    emailFields: ['email'],
    rutFields: [{ field: 'rutClean', format: 'clean', selectField: 'rut' }],
    select: [
      'id', 'folio', 'fullName', 'rut', 'email', 'phone', 'comuna', 'instagram', 'declaredAge', 'birthDate', 'guardianName', 'guardianRut',
      'status', 'aceptaMarketing', 'condicionesMedicas', 'privacyConsentAt', 'privacyPolicyVersion', 'createdAt',
    ],
    sensitiveFields: CANDIDATE_SENSITIVE,
    hrefTemplate: '/dashboard/candidates/{id}',
    treatment: 'ERASABLE',
    related: ['Documentos y fotografías', 'Cuotas y pagos', 'Contrato', 'Puntajes del jurado', 'IP y navegador del envío'],
  },
  {
    key: 'contacts',
    model: 'Contact',
    label: 'Clientes y proveedores',
    activityId: 'contacts',
    categories: ['COMMON', 'SOCIOECONOMIC'],
    emailFields: ['email'],
    rutFields: [{ field: 'rutClean', format: 'clean', selectField: 'rut' }],
    select: ['id', 'razonSocial', 'nombreFantasia', 'rut', 'email', 'phone', 'address', 'comuna', 'createdAt'],
    hrefTemplate: '/dashboard/contacts/{id}',
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Los documentos tributarios y contables deben conservarse por el plazo legal.',
    related: ['Documentos de venta y compra', 'Pagos y cobranza', 'Boletas de honorarios'],
  },
  {
    key: 'employees',
    model: 'Employee',
    label: 'Trabajadores',
    activityId: 'hr',
    categories: ['COMMON', 'SENSITIVE'],
    emailFields: ['email'],
    rutFields: [{ field: 'rutClean', format: 'clean', selectField: 'rut' }],
    select: ['id', 'fullName', 'rut', 'email', 'phone', 'address', 'birthDate', 'nationality', 'afp', 'healthInsurance', 'createdAt'],
    permission: 'payroll:read',
    omittedLabel: 'Trabajadores (requiere permiso de remuneraciones)',
    hrefTemplate: '/dashboard/hr/employees/{id}',
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'La legislación laboral y previsional obliga a conservar contratos y liquidaciones.',
    related: ['Liquidaciones de sueldo', 'Vacaciones y permisos', 'Préstamos y anticipos', 'Datos bancarios'],
  },
  {
    key: 'ticketSales',
    model: 'TicketSale',
    label: 'Compras de entradas',
    activityId: 'ticketing',
    categories: ['COMMON'],
    emailFields: ['buyerEmail'],
    rutFields: [],
    select: ['id', 'buyerName', 'buyerEmail', 'buyerPhone', 'quantity', 'totalAmount', 'paymentStatus', 'createdAt'],
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es el respaldo de una venta: se conserva por el plazo contable y tributario.',
  },
  {
    key: 'voteOrders',
    model: 'VoteOrder',
    label: 'Compras de votos',
    activityId: 'public-voting',
    categories: ['COMMON'],
    emailFields: ['buyerEmail'],
    rutFields: [],
    select: ['id', 'buyerEmail', 'buyerPhone', 'voteCount', 'totalAmount', 'paymentStatus', 'createdAt'],
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es el respaldo de una venta: se conserva por el plazo contable y tributario.',
  },
  {
    key: 'paymentOrders',
    model: 'InstallmentPaymentOrder',
    label: 'Pagos de cuotas en línea',
    activityId: 'payment-plans',
    categories: ['COMMON', 'SOCIOECONOMIC'],
    emailFields: ['payerEmail'],
    rutFields: [],
    select: ['id', 'payerName', 'payerEmail', 'payerBank', 'amount', 'status', 'createdAt'],
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es el respaldo de un cobro: se conserva por el plazo contable y tributario.',
  },
  {
    key: 'users',
    model: 'User',
    label: 'Cuenta de usuario del sistema',
    activityId: 'users',
    categories: ['COMMON', 'TECHNICAL'],
    emailFields: ['email'],
    rutFields: [],
    select: ['id', 'name', 'email', 'phone', 'createdAt'],
    hrefTemplate: '/dashboard/settings/users',
    treatment: 'ACCOUNT',
    related: ['Sesiones (IP y navegador)', 'Suscripciones de notificaciones', 'Mensajes internos'],
  },
  {
    key: 'invitations',
    model: 'Invitation',
    label: 'Invitaciones al equipo',
    activityId: 'users',
    categories: ['COMMON'],
    emailFields: ['email'],
    rutFields: [],
    select: ['id', 'email', 'role', 'createdAt'],
    hrefTemplate: '/dashboard/settings/users',
    treatment: 'ERASABLE',
  },
  {
    key: 'academyStudents',
    model: 'AcademyStudent',
    label: 'Alumnas de la academia',
    activityId: 'academy-enrollment',
    categories: ['COMMON', 'MINOR'],
    emailFields: ['email', 'guardianEmail'],
    rutFields: [{ field: 'rutClean', format: 'clean', selectField: 'rut' }],
    select: [
      'id', 'fullName', 'rut', 'birthDate', 'email', 'phone', 'address', 'emergencyContactName', 'emergencyContactPhone', 'guardianName',
      'guardianPhone', 'guardianEmail', 'photoConsent', 'isActive', 'startMonth', 'createdAt',
    ],
    permission: 'academy:read',
    omittedLabel: 'Alumnas de la academia (requiere permiso de academia)',
    hrefTemplate: '/dashboard/academy/students',
    treatment: 'ERASABLE',
    related: ['Asistencia a clases', 'Mensualidades y comprobantes'],
  },
  {
    key: 'academyApplications',
    model: 'AcademyApplication',
    label: 'Solicitudes de inscripción a la academia',
    activityId: 'academy-enrollment',
    categories: ['COMMON', 'MINOR'],
    emailFields: ['email', 'guardianEmail'],
    rutFields: [{ field: 'rutClean', format: 'clean', selectField: 'rut' }],
    select: [
      'id', 'fullName', 'rut', 'birthDate', 'email', 'phone', 'address', 'emergencyContactPhone', 'guardianName', 'guardianPhone',
      'guardianEmail', 'photoConsent', 'consentAt', 'createdAt',
    ],
    permission: 'academy:read',
    omittedLabel: 'Solicitudes de la academia (requiere permiso de academia)',
    hrefTemplate: '/dashboard/academy/students',
    treatment: 'ERASABLE',
  },
  {
    key: 'academyPayments',
    model: 'AcademyMonthlyPayment',
    label: 'Mensualidades de la academia',
    activityId: 'academy-enrollment',
    categories: ['COMMON', 'SOCIOECONOMIC'],
    emailFields: [],
    rutFields: [{ field: 'studentRut', format: 'formatted' }],
    select: ['id', 'studentName', 'studentRut', 'period', 'amount', 'paidAt'],
    permission: 'academy:read',
    omittedLabel: 'Mensualidades de la academia (requiere permiso de academia)',
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Son el respaldo de un cobro: se conservan por el plazo contable y tributario.',
  },
  {
    key: 'billingPeople',
    model: 'BillingPerson',
    label: 'Socios y cobros',
    activityId: 'member-billing',
    categories: ['COMMON', 'SOCIOECONOMIC'],
    emailFields: ['email'],
    rutFields: [{ field: 'rutClean', format: 'clean', selectField: 'rut' }],
    select: ['id', 'name', 'rut', 'email', 'phone', 'isActive', 'remindersEnabled', 'createdAt'],
    permission: 'memberbilling:read',
    omittedLabel: 'Socios y cobros (requiere permiso de Socios y Cobros)',
    hrefTemplate: '/dashboard/member-billing',
    treatment: 'ERASABLE',
    related: ['Mensualidades, cuotas y cobros únicos', 'Pagos registrados', 'Recordatorios enviados'],
  },
  {
    key: 'storeOrders',
    model: 'StoreOrder',
    label: 'Pedidos de la tienda en línea',
    activityId: 'ecommerce',
    categories: ['COMMON'],
    emailFields: ['customerEmail'],
    rutFields: [{ field: 'customerRut', format: 'formatted' }],
    select: ['id', 'number', 'customerName', 'customerEmail', 'customerPhone', 'customerRut', 'shippingAddress', 'total', 'paymentStatus', 'createdAt'],
    permission: 'websites:read',
    omittedLabel: 'Pedidos de la tienda (requiere permiso de sitios web)',
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Un pedido pagado tiene un documento tributario emitido: se conserva por el plazo legal.',
  },
  {
    key: 'webMessages',
    model: 'WebSiteMessage',
    label: 'Mensajes recibidos por sitios web',
    activityId: 'web-contact',
    categories: ['COMMON'],
    emailFields: ['email'],
    rutFields: [],
    select: ['id', 'name', 'email', 'phone', 'message', 'formTitle', 'answers', 'createdAt'],
    permission: 'websites:read',
    omittedLabel: 'Mensajes de sitios web (requiere permiso de sitios web)',
    hrefTemplate: null,
    treatment: 'ERASABLE',
  },
  {
    key: 'crmPeople',
    model: 'CrmPerson',
    label: 'Personas del CRM',
    activityId: 'crm',
    categories: ['COMMON'],
    emailFields: ['email'],
    rutFields: [],
    select: ['id', 'fullName', 'organizationName', 'email', 'phone', 'createdAt'],
    permission: 'crm:read',
    omittedLabel: 'Personas del CRM (requiere permiso de CRM)',
    hrefTemplate: null,
    treatment: 'ERASABLE',
    related: ['Actividades y notas', 'Oportunidades'],
  },
  {
    key: 'opportunities',
    model: 'Opportunity',
    label: 'Prospectos del embudo de ventas',
    activityId: 'crm',
    categories: ['COMMON'],
    emailFields: ['prospectEmail'],
    rutFields: [],
    select: ['id', 'prospectName', 'prospectEmail', 'prospectPhone', 'amount', 'createdAt'],
    permission: 'crm:read',
    omittedLabel: 'Prospectos del CRM (requiere permiso de CRM)',
    hrefTemplate: null,
    treatment: 'ERASABLE',
  },
  {
    key: 'supplierPeople',
    model: 'SupplierPortalPerson',
    label: 'Accesos al portal del proveedor',
    activityId: 'supplier-portal',
    categories: ['COMMON'],
    emailFields: ['email'],
    rutFields: [],
    select: ['id', 'name', 'email', 'phone'],
    hrefTemplate: null,
    treatment: 'ERASABLE',
    scope: 'supplier-membership',
  },
  {
    key: 'staffAccreditations',
    model: 'StaffAccreditation',
    label: 'Acreditaciones de equipo de producción',
    activityId: 'event-staff',
    categories: ['COMMON'],
    emailFields: ['email'],
    rutFields: [],
    select: ['id', 'fullName', 'role', 'email', 'createdAt'],
    hrefTemplate: null,
    treatment: 'ERASABLE',
  },
  {
    key: 'judgeAssignments',
    model: 'JudgeAssignment',
    label: 'Jurados asignados',
    activityId: 'event-staff',
    categories: ['COMMON', 'TECHNICAL'],
    emailFields: ['judgeEmail'],
    rutFields: [],
    select: ['id', 'judgeName', 'judgeEmail', 'createdAt'],
    hrefTemplate: null,
    treatment: 'ERASABLE',
    related: ['Planillas de puntaje (IP y navegador)'],
  },
  {
    key: 'cheques',
    model: 'Cheque',
    label: 'Cheques recibidos (girador)',
    activityId: 'treasury-third-parties',
    categories: ['COMMON', 'SOCIOECONOMIC'],
    emailFields: [],
    rutFields: [{ field: 'drawerRut', format: 'formatted' }],
    select: ['id', 'drawerName', 'drawerRut', 'amount', 'status', 'createdAt'],
    permission: 'treasury:read',
    omittedLabel: 'Cheques (requiere permiso de tesorería)',
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es un instrumento de pago: se conserva por el plazo contable y tributario.',
  },
  {
    key: 'treasuryOutflows',
    model: 'TreasuryOutflow',
    label: 'Egresos de tesorería (beneficiario)',
    activityId: 'treasury-third-parties',
    categories: ['COMMON', 'SOCIOECONOMIC'],
    emailFields: [],
    rutFields: [{ field: 'counterpartyRut', format: 'formatted' }],
    select: ['id', 'counterpartyName', 'counterpartyRut', 'amount', 'status', 'createdAt'],
    permission: 'treasury:read',
    omittedLabel: 'Egresos de tesorería (requiere permiso de tesorería)',
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es el respaldo de un pago: se conserva por el plazo contable y tributario.',
  },
  {
    key: 'receivedDtes',
    model: 'ReceivedDte',
    label: 'Documentos tributarios recibidos (emisor)',
    activityId: 'treasury-third-parties',
    categories: ['COMMON'],
    emailFields: [],
    rutFields: [{ field: 'issuerRut', format: 'formatted' }],
    select: ['id', 'issuerRut', 'issuerName', 'totalAmount', 'status', 'createdAt'],
    permission: 'treasury:read',
    omittedLabel: 'Documentos recibidos (requiere permiso de tesorería)',
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es un documento tributario: se conserva por el plazo legal.',
  },
  {
    key: 'expenseItems',
    model: 'ExpenseItem',
    label: 'Gastos rendidos (proveedor)',
    activityId: 'treasury-third-parties',
    categories: ['COMMON'],
    emailFields: [],
    rutFields: [{ field: 'supplierRut', format: 'formatted' }],
    select: ['id', 'supplierName', 'supplierRut', 'amount', 'createdAt'],
    permission: 'expenses:approve',
    omittedLabel: 'Gastos rendidos (requiere permiso de aprobación de gastos)',
    hrefTemplate: null,
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es el respaldo de un gasto: se conserva por el plazo contable y tributario.',
  },
  {
    key: 'privacyRequests',
    model: 'DataSubjectRequest',
    label: 'Solicitudes de derechos sobre datos personales',
    activityId: 'privacy-requests',
    categories: ['COMMON'],
    emailFields: ['requesterEmail'],
    rutFields: [{ field: 'requesterRutClean', format: 'clean' }],
    select: ['id', 'type', 'status', 'requesterName', 'requesterEmail', 'requesterRutClean', 'receivedAt', 'resolvedAt'],
    hrefTemplate: '/dashboard/settings/privacy',
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'La ley obliga a conservar la prueba de la respuesta dada al titular (art. 11).',
  },
  {
    key: 'dataSubjectBlocks',
    model: 'DataSubjectBlock',
    label: 'Bloqueos temporales de datos',
    activityId: 'privacy-requests',
    categories: ['COMMON'],
    emailFields: ['email'],
    rutFields: [{ field: 'rutClean', format: 'clean' }],
    select: ['id', 'email', 'rutClean', 'reason', 'startedAt', 'releasedAt'],
    hrefTemplate: '/dashboard/settings/privacy',
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es la constancia de que se respetó el bloqueo pedido por el titular (art. 8 ter).',
  },
  {
    key: 'consentRecords',
    model: 'ConsentRecord',
    label: 'Constancias de consentimiento',
    activityId: 'privacy-requests',
    categories: ['COMMON'],
    emailFields: ['subjectEmail'],
    rutFields: [{ field: 'subjectRutClean', format: 'clean' }],
    select: ['id', 'subjectEmail', 'subjectRutClean', 'purpose', 'policyVersion', 'givenBy', 'guardianName', 'grantedAt', 'revokedAt'],
    hrefTemplate: '/dashboard/settings/privacy',
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'La empresa debe poder acreditar que obtuvo el consentimiento (art. 12): se conserva la constancia aunque se retire.',
  },
  {
    key: 'processingAgreements',
    model: 'CompanyProcessingAgreement',
    label: 'Aceptaciones del contrato de encargo (correo de quien aceptó)',
    activityId: 'security',
    categories: ['COMMON'],
    emailFields: ['acceptedByEmail'],
    rutFields: [],
    select: ['id', 'acceptedByEmail', 'version', 'acceptedAt'],
    hrefTemplate: '/dashboard/settings/privacy',
    treatment: 'LEGAL_RETENTION',
    retentionReason: 'Es la prueba de que la empresa aceptó el contrato de encargo (art. 15 bis).',
  },
  {
    key: 'auditTrail',
    model: 'AuditLog',
    label: 'Bitácora de acciones (correo e IP del usuario)',
    activityId: 'security',
    categories: ['TECHNICAL'],
    emailFields: ['userEmail'],
    rutFields: [],
    select: ['id', 'userEmail', 'action', 'entity', 'ipAddress', 'createdAt'],
    hrefTemplate: null,
    treatment: 'SECURITY_LOG',
    retentionReason: 'Es la traza de seguridad de la empresa; solo se agrega, y se conserva por tiempo acotado.',
    take: 50,
    orderBy: 'createdAt',
  },
];

/**
 * Modelos cuyos datos personales se entregan, corrigen o suprimen junto con
 * otra fuente (la ficha de la persona), no por separado.
 */
export const COVERED_BY_PARENT: Readonly<Record<string, { parent: string; reason: string }>> = {
  UserSession: { parent: 'users', reason: 'IP y navegador de las sesiones de esa cuenta; se cierran y vencen con ella.' },
  PushSubscription: { parent: 'users', reason: 'Navegador suscrito a notificaciones de esa cuenta; se borra al darse de baja.' },
  ScoreSheet: { parent: 'judgeAssignments', reason: 'IP y navegador desde donde el jurado envió su planilla.' },
  BaseCurrencyChange: { parent: 'users', reason: 'Correo de quien cambió la moneda base: huella contable que se conserva con la cuenta.' },
};

/** Modelos con campos parecidos a datos personales que NO lo son de una persona natural (datos del negocio, no de un titular). */
export const NOT_PERSONAL_DATA: Readonly<Record<string, string>> = {
  Company: 'Datos de la empresa que usa el sistema (razón social, RUT, dirección y correo de contacto).',
  CompanySettings: 'Correos y remitentes configurados por la empresa para sus envíos.',
  Warehouse: 'Dirección de una bodega de la empresa.',
  Project: 'Dirección del recinto y correo de contacto público del certamen, definidos por la organización.',
  WebSiteStore: 'Contacto de la tienda de la empresa (correo de avisos, teléfono de soporte, retiro).',
  AcademySite: 'Contacto público de la academia, definido por la organización.',
  CompanyPrivacyProfile: 'Datos de contacto de la empresa y de su delegado de protección de datos para su política pública; los define la propia empresa.',
  DteCertificate: 'Certificado digital de la empresa para firmar documentos tributarios; no es un dato de clientes.',
};

/**
 * Datos personales que existen pero NO traen correo ni RUT con que ubicarlos:
 * se buscan a mano por nombre. Quedan declarados para el registro de
 * actividades y la retención.
 */
export const UNLOCATABLE_PERSONAL_DATA: Readonly<Record<string, string>> = {
  PastWinner: 'Nombre y fotografía de ganadoras de ediciones anteriores, publicadas por la organización; se ubican por nombre.',
};

/** Registros de la plataforma (Aether como responsable): no se buscan por empresa. */
export const PLATFORM_OWNED_PERSONAL_DATA: Readonly<Record<string, string>> = {
  CompanyErasureRequest: 'Solicitud de reinicio o eliminación de una empresa: es de la plataforma.',
  DataErasureRequest: 'Solicitud de borrado por categorías: es de la plataforma (quien la pidió, su correo).',
  PlatformAuditLog: 'Auditoría de plataforma (quién operó el SaaS y desde qué IP).',
  SecurityEvent: 'Eventos de seguridad de la plataforma (intentos de acceso con correo e IP).',
};

/**
 * Campos escalares cuyo nombre sugiere un dato de una persona. Lo usa la
 * prueba contra el DMMF para detectar modelos nuevos sin declarar.
 */
export const PERSONAL_FIELD_PATTERN =
  /(email|phone|rutclean|^rut$|rut$|address|birthdate|ipaddress|^ip$|ipOrigen|useragent|guardian|photourl|nationality|condiciones|fullname|buyername|payername)/i;

export function sourceByKey(key: string): PersonalDataSource | undefined {
  return PERSONAL_DATA_SOURCES.find((source) => source.key === key);
}

/** Todos los modelos que el mapa conoce, con el motivo por el que no se buscan los que no son fuente. */
export function declaredModels(): Set<string> {
  return new Set([
    ...PERSONAL_DATA_SOURCES.map((s) => s.model),
    ...Object.keys(COVERED_BY_PARENT),
    ...Object.keys(NOT_PERSONAL_DATA),
    ...Object.keys(UNLOCATABLE_PERSONAL_DATA),
    ...Object.keys(PLATFORM_OWNED_PERSONAL_DATA),
  ]);
}
