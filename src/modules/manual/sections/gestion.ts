import type { ManualSection } from '../types';

/** Inteligencia de negocio, CRM comercial, personas y sitios web. */
export const GESTION_SECTIONS: ManualSection[] = [
  {
    id: 'data-analytics',
    key: 'hasDataAnalytics',
    permission: 'analytics:view',
    chapter: 'Inteligencia de Negocio',
    title: 'Data Analytics',
    summary:
      'El monitoreo de la empresa activa: ventas y compras netas, cobros y pagos, indicadores de los módulos operativos y actividad reciente. Solo pueden entrar dueños y administradores, con actualización automática cada 15 segundos mientras la pestaña esté visible y tenga conexión.',
    route: '/dashboard/analytics',
    topics: [
      {
        id: 'activar-analytics',
        title: 'Activar Data Analytics para tu empresa',
        permission: 'settings:company',
        steps: [
          'Como dueño o administrador, ve a Configuración → Módulos y Menú.',
          'Enciende "Activar Data Analytics" y presiona "Guardar módulos de datos". La activación corresponde solo a la empresa actual.',
          'Abre Inteligencia de Negocio → Data Analytics. El módulo no da acceso a los datos de otras empresas ni a los demás roles.',
        ],
      },
      {
        id: 'monitorear-empresa',
        title: 'Revisar ventas, caja y operación',
        steps: [
          'En "Período", elige "Últimos 7 días", "Últimos 30 días" o "Últimos 90 días".',
          'Revisa las ventas y compras netas sin IVA; las notas de crédito restan. Los cobros y pagos muestran movimientos de dinero y no equivalen a venta o compra del período.',
          'En "Operación de la empresa" revisa los indicadores disponibles según los módulos activos; en "Actividad reciente" ves las operaciones registradas en la bitácora de la empresa.',
          'Verifica la fecha de actualización, expresada en hora de Santiago. "Pausar" detiene las consultas automáticas, "Reanudar" las retoma y "Actualizar ahora" solicita una lectura nueva.',
        ],
        tip: 'La pantalla consulta los datos cada 15 segundos mientras está visible y con conexión. No muestra hechos futuros ni operaciones que todavía no hayan sido registradas en el ERP.',
      },
    ],
  },
  {
    id: 'data-science',
    key: 'hasDataScience',
    permission: 'science:view',
    chapter: 'Inteligencia de Negocio',
    title: 'Data Science',
    summary:
      'Proyección de ventas netas de los próximos 7 días y señales atípicas a partir del historial real de la empresa activa. Solo para dueños y administradores. Explica el método, la calidad y la variación observada: las estimaciones no garantizan resultados futuros.',
    route: '/dashboard/data-science',
    topics: [
      {
        id: 'activar-science',
        title: 'Activar Data Science por separado',
        permission: 'settings:company',
        steps: [
          'Como dueño o administrador, ve a Configuración → Módulos y Menú.',
          'Enciende "Activar Data Science" y presiona "Guardar módulos de datos". Su interruptor es independiente del de Data Analytics.',
          'Abre Inteligencia de Negocio → Data Science para analizar solo la empresa actual.',
        ],
      },
      {
        id: 'interpretar-proyeccion',
        title: 'Leer una proyección y sus límites',
        steps: [
          'Revisa "Método y calidad del modelo": usa hasta 90 días completos de ventas netas, sin incluir el día de hoy, que todavía está en curso.',
          'Se necesitan al menos 28 días de historial y 8 días con ventas para calcular la proyección; con historial insuficiente no se inventan estimaciones.',
          'La proyección de cada uno de los próximos 7 días usa el promedio del mismo día de la semana de las últimas 8 semanas, con al menos 4 observaciones por día. La banda muestra el mínimo y el máximo observados: no es un intervalo de confianza ni una garantía.',
          'Con al menos 35 días de historial, revisa el error absoluto medio (MAE): evalúa los últimos 7 días y expresa en pesos cuánto se separó la estimación de los valores reales. Un error mayor exige más cautela.',
          'En "Señales atípicas" revisa los días que se apartan del comportamiento habitual. Son pistas para investigar, no pruebas de una causa.',
        ],
      },
      {
        id: 'actualizar-science',
        title: 'Controlar la actualización del análisis',
        steps: [
          'El análisis usa una ventana fija de hasta 90 días completos para estimar los próximos 7 días. "Muestra utilizada" indica los días de historial disponibles.',
          'La pantalla consulta de nuevo cada 15 segundos mientras esté visible y con conexión. Revisa la hora de actualización de Santiago antes de usar los resultados.',
          'Usa "Pausar", "Reanudar" o "Actualizar ahora" para controlar las consultas.',
        ],
      },
    ],
  },
  {
    id: 'inteligencia-360',
    key: 'hasIntelligence',
    permission: 'intelligence:view',
    chapter: 'Inteligencia de Negocio',
    title: 'Centro de Inteligencia 360',
    summary:
      'Una lectura completa de tu empresa calculada con tus documentos reales: puntaje de salud, señales de alerta, clientes y productos que más importan, caja proyectada a 13 semanas y dónde se atasca tu operación. No se registra nada extra.',
    route: '/dashboard/intelligence',
    topics: [
      {
        id: 'radiografia',
        title: 'Leer la Radiografía 360',
        steps: [
          'Ve a Inteligencia de Negocio → Radiografía 360.',
          'Arriba ves el puntaje de salud (0 a 100) y su diagnóstico por dimensión: liquidez, rentabilidad, crecimiento, cobranza, inventario y diversificación de clientes. Cada una dice qué hacer.',
          'Las "Señales de hoy" son alertas automáticas sobre tus datos (ventas bajo el ritmo del mes anterior, cartera vencida, clientes de alto valor que dejaron de comprar, productos bajo costo…), ordenadas por urgencia.',
          'Una dimensión sin datos no se inventa: aparece sola cuando existan (por ejemplo, inventario o cuentas por cobrar).',
        ],
      },
      {
        id: 'clientes-productos',
        title: 'Segmentación de clientes y productos',
        steps: [
          'Clientes: la segmentación RFM los agrupa por recencia, frecuencia y monto (Campeones, Leales, En riesgo, No se pueden perder…), cada grupo con una acción sugerida.',
          'Productos: la matriz venta × margen separa Estrellas, Motores de volumen, Joyas de nicho y productos A revisar, y lista el inventario sin rotación en 90 días.',
          'Las boletas a consumidor final (sin RUT) no cuentan como cliente: se muestran aparte.',
        ],
      },
      {
        id: 'simulador',
        title: 'Simular decisiones antes de tomarlas',
        steps: [
          'En "Simulador" mueve precio, volumen, costo de compra y días de cobro, inventario o pago.',
          'Ves al instante el efecto anual en utilidad bruta y la caja que liberas o inmovilizas. Si bajas el precio, te dice cuánto más tendrías que vender para empatar.',
          'No guarda nada: es para explorar escenarios.',
        ],
      },
      {
        id: 'caja-13-semanas',
        title: 'Anticipar un problema de caja (13 semanas)',
        route: '/dashboard/intelligence/cash-forecast',
        steps: [
          'Ve a Inteligencia de Negocio → Caja a 13 semanas e ingresa tu saldo actual en bancos.',
          'Verás semana a semana lo que entra (facturas por cobrar, cuotas, pagarés) y lo que sale (proveedores, sueldos, cotizaciones, IVA estimado).',
          'Si en alguna semana el saldo proyectado queda negativo, la pantalla te avisa con anticipación.',
          'Con "recuperación de lo vencido" decides cuánto de la cartera morosa esperas cobrar.',
        ],
      },
      {
        id: 'flujos',
        title: 'Encontrar cuellos de botella en tus procesos',
        route: '/dashboard/intelligence/flows',
        steps: [
          'Ve a Inteligencia de Negocio → Flujos del negocio: reconstruye de cotización a cobro, de compra a pago y (con CRM) de prospecto a negocio, con tus documentos reales.',
          'Cada etapa muestra volumen, monto y conversión; cada tramo, su tiempo mediano contra una referencia sana.',
          'La etapa más lenta queda marcada como cuello de botella. Desde ahí puedes crear una automatización para atacarla.',
        ],
      },
    ],
  },
  {
    id: 'agentes',
    key: 'hasCrm',
    permission: 'agents:view',
    chapter: 'Inteligencia de Negocio',
    title: 'Agentes ejecutivos (CEO, CFO, COO, Ventas)',
    summary:
      'Un equipo ejecutivo virtual que analiza tus ventas, compras, inventario y tesorería reales y te deja recomendaciones para revisar. Nunca cambian nada por su cuenta.',
    route: '/dashboard/agents',
    topics: [
      {
        id: 'agentes-ejecutivos',
        title: 'Revisar las recomendaciones',
        steps: [
          'Ve a Inteligencia de Negocio → Agentes: cada rol corre automáticamente y deja sus recomendaciones en "Recomendaciones pendientes de revisar".',
          'Lee cada una y decide: "Marcar como revisada" si la tomaste en cuenta o "Descartar" si no aplica.',
          'Con "Analizar ahora" pides un análisis fresco de un rol sin esperar a la próxima corrida.',
        ],
      },
    ],
  },
  {
    id: 'directorio-ia',
    key: 'hasAiBoard',
    // Vive dentro de Agentes: se documenta solo con los dos interruptores encendidos.
    anyOfFeatures: ['hasCrm'],
    permission: 'agents:view',
    // Sin captura todavía: la pantalla necesita una sesión con acta en la base de demostración.
    screenshot: null,
    chapter: 'Inteligencia de Negocio',
    title: 'Directorio IA',
    summary:
      'Planteas un tema y un directorio virtual (gerente general, finanzas, operaciones, logística y comercial, según tus módulos) lo discute en rondas con los datos reales de la empresa. Termina con un acta: resumen, acuerdos con responsable, desacuerdos y riesgos. Solo recomienda: no ejecuta nada en el sistema.',
    route: '/dashboard/agents/directorio',
    topics: [
      {
        id: 'convocar-directorio',
        title: 'Convocar una sesión',
        permission: 'agents:approve',
        steps: [
          'Ve a Inteligencia de Negocio → Directorio IA. Arriba ves quiénes se sientan (depende de tus módulos) y cuántas sesiones van este mes.',
          'Escribe el tema en "Tema a discutir" (por ejemplo, cómo bajar las mermas de la verdulería) y elige cuántas "Rondas de discusión" quieres, de 1 a 3.',
          'Presiona "Convocar al directorio". Cada gerente recibe antecedentes con las cifras de su área a la fecha y la sesión empieza sola: el gerente general abre, los demás opinan ronda a ronda y al final se escribe el acta.',
          'Con "Pausar" dejas de pedir intervenciones (la sesión queda en curso) y con "Continuar" sigues. "Detener sesión" la cierra sin acta.',
        ],
        tip: 'No escribas nombres ni datos personales de clientes o trabajadores en el tema: no hacen falta para la discusión.',
      },
      {
        id: 'acta-directorio',
        title: 'Leer el acta y aprobar los acuerdos',
        steps: [
          'Al terminar la sesión aparece el acta con el resumen, los acuerdos (cada uno con su responsable y plazo sugerido), los puntos sin acuerdo y los riesgos a vigilar.',
          'Cada acuerdo queda por aprobar: "Aprobar" deja constancia de que la empresa lo hará y "Descartar" lo deja fuera. Aprobar no ejecuta nada en el sistema; también los ves en Agentes.',
          'Con "Imprimir acta" la guardas en papel o en PDF.',
        ],
        tip: 'Hay un cupo de sesiones al mes. Una sesión detenida antes de que alguien hable no cuenta.',
      },
    ],
  },
  {
    id: 'crm',
    key: 'hasSalesPipeline',
    permission: 'crm:read',
    chapter: 'CRM Comercial',
    title: 'CRM comercial (embudo de negocios)',
    summary:
      'Cada negocio (auspicio, producción de evento, entradas corporativas, presentaciones…) con su etapa, probabilidad y próximo paso. Arrastras las tarjetas para avanzarlas y el sistema te avisa qué negocio se está enfriando.',
    route: '/dashboard/crm',
    topics: [
      {
        id: 'crear-oportunidad',
        title: 'Registrar una oportunidad',
        permission: 'crm:write',
        steps: [
          'Ve a CRM Comercial → Embudo de negocios y haz clic en "Nueva oportunidad" (o búscalo con Ctrl+K).',
          'Elige el tipo de negocio: auspicio, producción de evento, entradas corporativas, presentación de reinas, franquicia o medios.',
          'Asocia la marca (con ficha o como prospecto), la persona de contacto y el certamen. En un auspicio elige el plan del tarifario: el nivel y el precio de lista se completan solos.',
          'Si la marca aporta productos o servicios, activa "Incluye canje" y valorízalo: el canje se reporta aparte del efectivo.',
        ],
        tip: 'El Asistente puede registrarla por ti: "crea una oportunidad de auspicio con Café Andino por $2.000.000".',
      },
      {
        id: 'mover-etapa',
        title: 'Avanzar un negocio en el embudo',
        permission: 'crm:write',
        steps: [
          'Arrastra la tarjeta a la siguiente columna, o ábrela y elige la etapa en el selector.',
          'Al marcarla como Ganada puedes disparar una automatización (por ejemplo, avisar al equipo o enviar un correo de bienvenida).',
          'Al marcarla como Perdida debes indicar el motivo: así el CRM te muestra por qué pierdes negocios.',
        ],
      },
      {
        id: 'seguimiento',
        title: 'Agendar el próximo paso',
        route: '/dashboard/crm/tasks',
        steps: [
          'Dentro de cada oportunidad registra llamadas, reuniones o tareas, hechas o agendadas con fecha.',
          'Las tarjetas sin próximo paso y las actividades vencidas se destacan para que ningún negocio se enfríe.',
          'La Agenda comercial junta los seguimientos del equipo agrupados en vencidos, hoy, mañana y próximos días, con reprogramación en un clic.',
        ],
      },
      {
        id: 'contactos-comerciales',
        title: 'Contactos comerciales (las personas detrás de cada marca)',
        route: '/dashboard/crm/people',
        steps: [
          'En CRM Comercial → Contactos comerciales registra gerentes de marketing, agencias y productores con su cargo, correo y teléfono.',
          'Cada persona muestra sus negocios asociados, para saber con quién hablar en cada marca.',
        ],
      },
      {
        id: 'convertir-auspicio',
        title: 'Convertir un auspicio ganado en contrato',
        permission: 'crm:write',
        steps: [
          'Abre un negocio de tipo Auspicio marcado como Ganado y haz clic en "Convertir en contrato de auspicio".',
          'Si era un prospecto sin ficha, elige o crea ahí mismo la ficha de la marca con su RUT.',
          'El contrato queda Confirmado en Auspicios & Marcas, con los beneficios del plan como checklist de entregables, y enlazado al negocio.',
        ],
      },
      {
        id: 'prospectos-web',
        title: 'Recibir marcas desde el sitio del certamen',
        steps: [
          'Con el formulario "Quiero auspiciar" activo en el sitio público, cada solicitud entra como oportunidad de Auspicio en etapa Prospecto, con su persona de contacto y una tarea para responder al día siguiente.',
          'El formulario pide el "Instagram de tu empresa" (obligatorio): queda en la ficha de la persona de contacto y en las notas del negocio.',
          'Además llega un aviso a la campanita y se dispara la automatización "Prospecto de auspicio desde el sitio del certamen".',
        ],
      },
      {
        id: 'reportes-crm',
        title: 'Analizar el embudo',
        route: '/dashboard/crm/reports',
        steps: [
          'En Reportes comerciales ves el pronóstico ponderado por mes de cierre y el rendimiento por tipo de negocio, certamen, origen y responsable, más los motivos de pérdida.',
          'En la vista Lista (/dashboard/crm/list) ordenas, filtras y exportas todas las oportunidades a Excel, con alertas de riesgo.',
        ],
      },
    ],
  },
  {
    id: 'remuneraciones',
    key: 'hasPayroll',
    permission: 'payroll:read',
    chapter: 'Personas & Equipo',
    title: 'Personas y remuneraciones',
    summary:
      'Ficha de cada trabajador, liquidaciones mensuales con AFP, salud, cesantía e impuesto único, libro de remuneraciones, préstamos y anticipos, vacaciones con aprobación, finiquitos y un portal personal para cada trabajador.',
    route: '/dashboard/hr',
    topics: [
      {
        id: 'ficha-trabajador',
        title: 'Crear la ficha de un trabajador',
        permission: 'payroll:write',
        steps: [
          'Ve a Personas & Equipo → Trabajadores y haz clic en "Nuevo trabajador".',
          'Completa contrato (tipo, jornada, fecha de ingreso), sueldo base, gratificación, colación y movilización, AFP y salud (Fonasa o Isapre con su plan en UF).',
          'Desde la ficha descargas el contrato, el certificado de antigüedad y el de remuneraciones.',
        ],
      },
      {
        id: 'liquidaciones',
        title: 'Calcular las liquidaciones del mes',
        permission: 'payroll:write',
        route: '/dashboard/hr/payroll',
        steps: [
          'Ve a Personas & Equipo → Remuneraciones y haz clic en "Abrir período".',
          'Confirma UF, UTM, ingreso mínimo, topes y tasas contra los indicadores de previred.com: quedan guardados con el período (botón "Parámetros" para revisarlos).',
          'En la "Planilla del mes" ajusta días trabajados, horas extra, bonos, anticipos y otros descuentos, y presiona "Calcular liquidaciones". Puedes recalcular cuantas veces quieras.',
          'Revisa cada liquidación (imprimible), descarga el "Libro de remuneraciones" y la "Planilla de cotizaciones" para cuadrar con Previred.',
          'Al terminar, "Cerrar período" congela las liquidaciones: ya no se podrán recalcular.',
        ],
        tip: 'Los indicadores previsionales nunca vienen fijos en el sistema: confírmalos cada mes en previred.com antes de calcular.',
      },
      {
        id: 'prestamos-anticipos',
        title: 'Préstamos y anticipos de sueldo',
        permission: 'payroll:write',
        steps: [
          'En la ficha del trabajador, pestaña "Préstamos y anticipos", usa "Préstamo" (monto, cuotas y primer descuento) o "Anticipo" (fecha de pago y mes en que se descuenta).',
          'Se descuentan solos en las liquidaciones: una cuota del préstamo en cada liquidación cerrada.',
        ],
      },
      {
        id: 'vacaciones',
        title: 'Registrar y aprobar vacaciones',
        route: '/dashboard/hr/leave',
        steps: [
          'Ve a Vacaciones & Permisos y haz clic en "Nueva solicitud": el sistema cuenta los días hábiles (ajústalos si hay feriados).',
          'Una jefatura la aprueba o rechaza. Solo las vacaciones aprobadas descuentan del saldo.',
          'A la derecha ves el saldo de cada trabajador: 15 días hábiles por año (1,25 por mes trabajado).',
        ],
      },
      {
        id: 'finiquito',
        title: 'Calcular un finiquito',
        permission: 'payroll:write',
        steps: [
          'En la ficha del trabajador, pestaña "Finiquito", completa fecha de término, causal, última remuneración, valor de la UF, feriado pendiente y otros haberes o descuentos (se precargan desde la ficha).',
          'Revisa el resultado (incluye el saldo de préstamos) y guarda el borrador; descarga el documento.',
          'Cuando esté firmado, déjalo como definitivo: se registra el término, los préstamos quedan saldados y los anticipos pendientes se anulan.',
        ],
      },
      {
        id: 'portal-trabajador',
        title: 'Portal del trabajador',
        permission: 'payroll:write',
        steps: [
          'En la ficha, pestaña "Portal del trabajador", genera el enlace personal y compártelo solo con esa persona.',
          'Sin usuario ni contraseña, el trabajador ve y descarga sus liquidaciones cerradas, revisa su saldo de vacaciones y pide días.',
          'Usa "Revocar" si el enlace llegó a otra persona.',
        ],
      },
    ],
  },
  {
    id: 'organigrama',
    key: 'hasOrgChart',
    permission: 'orgchart:read',
    chapter: 'Personas & Equipo',
    title: 'Organigrama',
    summary: 'La estructura de tu equipo: qué cargo tiene cada colaborador y a quién reporta, dibujada como árbol.',
    route: '/dashboard/org-chart',
    topics: [
      {
        id: 'cargos-jerarquia',
        title: 'Definir cargos y quién reporta a quién',
        permission: 'orgchart:write',
        route: '/dashboard/org-chart/manage',
        steps: [
          'Ve a Personas & Equipo → Organigrama y haz clic en "Gestionar cargos y jerarquía".',
          'En "Catálogo de cargos" agrega cada cargo (ej. "Jefe de Ventas") con su nivel opcional y presiona "+ Agregar cargo".',
          'En la tabla de colaboradores asigna a cada persona su cargo y a quién reporta. Las personas son los usuarios de tu equipo (Configuración → Equipo & Colaboradores).',
          '"Sugerir con IA" propone una estructura a partir de los datos actuales; revísala antes de aplicarla.',
        ],
      },
    ],
  },
  {
    id: 'sitios-web',
    key: 'hasWebSites',
    permission: 'websites:read',
    chapter: 'Sitios web',
    title: 'Sitios web',
    summary:
      'Arma el sitio de tu empresa sin escribir código (o pega tu propio HTML), publícalo en una dirección de la plataforma o en tu dominio, y recibe lo que envían sus formularios (contacto, cotización, inscripción, reserva…), cada uno con el área del ERP a la que tributa: CRM, academia o tareas del equipo. También sirve como servicio de diseño web para tus clientes.',
    route: '/dashboard/web-sites',
    topics: [
      {
        id: 'crear-sitio-asistente',
        title: 'Crear un sitio con el asistente',
        permission: 'websites:write',
        route: '/dashboard/web-sites/new',
        steps: [
          'Haz clic en "Nuevo sitio" dentro de Sitios web. Arriba ves "Cupo de sitios" (por ejemplo, 3 de 30): son los sitios activos que incluye tu cuenta; los archivados no cuentan. Con el cupo lleno el botón se apaga: archiva o elimina un sitio, o solicita ampliar el límite.',
          'Paso 1: elige el tipo (Página de captación, Sitio de empresa, Portafolio, Catálogo, Evento, Profesional independiente o En blanco) y revisa las secciones esenciales que sugiere.',
          'Paso 2: elige "Guiado" (recomendado, por secciones con ejemplos) u "HTML propio" (tu HTML y CSS; sin JavaScript ni formularios).',
          'Paso 3: escribe el nombre, la dirección pública (/web/tu-direccion, se autogenera) y, si corresponde, asocia un cliente.',
          'Si ya compraste el dominio, escríbelo en "¿Ya tienes un dominio comprado?" (ej. minegocio.cl): se conecta al crear el sitio y en Ajustes verás los registros DNS a crear. Si aún no lo compras, déjalo vacío.',
        ],
      },
      {
        id: 'armar-contenido-que-le-falta',
        title: 'Armar el contenido y usar la lista "Qué le falta"',
        permission: 'websites:write',
        steps: [
          'En la pestaña Contenido (modo Guiado) pulsa "Agregar sección": hay 34 tipos (Portada, Texto, Galería, Servicios o beneficios, Planes y precios, Catálogo, Testimonios, Preguntas frecuentes, Contacto, Formulario, Línea de tiempo, Tabla comparativa, Antes y después, Enlaces (link en bio), Cinta de frases, Pestañas, Horario de atención, Zonas de cobertura, Incrustar, Novedades y más). Usa el buscador si no la encuentras.',
          'Al elegir un tipo se abre "Elige un diseño para «…»": cada diseño se ve con tus colores. Tócalo para agregar la sección con textos de ejemplo que dicen qué escribir, o pulsa "Agregarla vacía".',
          'Sube, baja, oculta, duplica o elimina secciones con los controles de cada una, y reemplaza los textos de ejemplo por los tuyos.',
          'Abre "Qué le falta": resuelve los ítems obligatorios que bloquean la publicación (portada con título, forma de contacto, enlaces válidos, textos de ejemplo reemplazados) y revisa las recomendaciones.',
        ],
      },
      {
        id: 'subir-imagenes-describirlas',
        title: 'Subir imágenes y describirlas',
        permission: 'websites:write',
        steps: [
          'En la pestaña Imágenes, o al editar una sección, sube JPG, PNG o WEBP (máx. 4 MB, hasta 60 por sitio).',
          'Escribe una descripción (alt) para cada imagen: la usan lectores de pantalla y buscadores.',
          'Una imagen en uso no se puede eliminar: primero quítala de las secciones.',
          'En la sección "Clientes y marcas", si un logo viene con fondo blanco pulsa "Quitar fondo (PNG)" bajo el logo: también se quita el relleno de letras como la «O» ("Quitar el relleno de las letras"); si algo quedó mal, toca esa parte en la vista previa para quitarla o devolverla, ajusta la "Intensidad" y pulsa "Usar este PNG" (el original queda en la biblioteca). Con los diseños "Tarjetas con nombre" y "Carrusel con nombres", si un logo se confunde con su tarjeta, en "Fondo de las tarjetas" elige "Un poco más oscuro" u "Oscuro".',
        ],
      },
      {
        id: 'disenos-de-seccion',
        title: 'Cambiar el diseño de una sección',
        permission: 'websites:write',
        steps: [
          'En la pestaña Contenido abre una sección: arriba aparece "Diseño: …" con todos los diseños de ese tipo (en total hay más de 130), dibujados con tu propio contenido y tus colores.',
          'Toca otro diseño para cambiarlo: tus textos y fotos se mantienen. Si el diseño necesita fotos, súbelas en los campos de la sección; "Qué le falta" te avisa cuando un diseño con fotos quedó sin ellas.',
          'Más abajo, en "Fondo, movimiento y espacio", elige el fondo (igual que la página, suave, color principal, acento, oscuro, foto, video, degradado o tinte suave), la textura del fondo (entre ellas "Aurora en movimiento", "Cielo estrellado", "Haces de luz", "Horizonte retro", "Confeti" y "Grano de película"), el "Movimiento del fondo" de una foto o video, la forma del borde de abajo (ola, curva, diagonal, nubes, papel rasgado, montañas…), "Cómo aparece al bajar", "Transición con las otras secciones", el espacio, el ancho y la alineación.',
          'Hay diseños que siguen el movimiento de quien baja: "Cine" y "Muro en 3D" en la portada, "Manifiesto" en Texto, "Relato", "Tarjetas apiladas", "Paneles" y "Recorrido horizontal" en Servicios o ventajas, y "Abanico 3D", "Columnas flotantes" y "Recorrido horizontal" en la galería. En el celular se acomodan solos.',
          'En la galería, enciende "Ampliar las fotos al tocarlas" para que cada foto se abra a pantalla completa con flechas para pasar a la siguiente.',
        ],
      },
      {
        id: 'cambiar-colores-tipografia',
        title: 'Cambiar colores y tipografía',
        permission: 'websites:write',
        steps: [
          'En la pestaña Diseño, "Estilos completos" cambia todo de un clic (colores, tipografías, botones, tarjetas, espacio y animación) sin tocar tus textos ni fotos.',
          'Después ajusta lo que quieras: "Paletas listas" o "Colores personalizados" (el sistema avisa si el texto no se lee bien sobre el fondo), "Combinaciones de tipografía" o "Tipografías por separado", "Estilo de los botones", "Tarjetas", "Títulos y bordes", "Espacio y ancho" y "Animación al bajar" (el movimiento se explica en "Animaciones y videos de fondo").',
          'En la pestaña Encabezado y pie elige el diseño del encabezado (Clásico, Centrado, Mínimo o Dividido) y su estilo (Claro, Color principal, Transparente, Oscuro o Flotante), y el del pie (Simple, En columnas, Centrado o Nombre gigante).',
        ],
      },
      {
        id: 'movimiento-y-videos',
        title: 'Animaciones y videos de fondo',
        permission: 'websites:write',
        steps: [
          'Lo más rápido: en la pestaña Diseño, "Intensidad del movimiento" pone todo el sitio en movimiento con un clic, en seis niveles (Quieto, Sutil, Elegante, Dinámico, Cinematográfico y Extravagante). Reparte transiciones, apariciones y fondos entre las secciones de todas las páginas; no cambia textos, fotos, colores ni diseños, y se deshace con Ctrl+Z. Reemplaza las transiciones que hayas elegido a mano.',
          'En la misma pestaña, "Animación al bajar" elige cómo aparecen las secciones (Aparecer, Subir, Acercar, Deslizar, Desde la derecha, Caer, Inclinar, Puerta, Desplegar o Rebote) y "Elementos en cascada" hace que tarjetas y fotos aparezcan una tras otra.',
          '"Título de la portada" agrega un efecto al título grande (Palabra por palabra, Degradado, Subrayado vivo, Letra por letra, Telón de palabras, Giro 3D o Máquina de escribir); con "También en los títulos de las secciones" corre en todos los títulos. En "Efectos al pasar el mouse" eliges cómo reaccionan las tarjetas (Elevar, Inclinación 3D, Foco de luz, Borde brillante, Destello, Sombra de color o Quietas), los "Botones" (Destello, Relleno, Flecha o Magnético) y el "Puntero del mouse" (Aro, Punto o Linterna).',
          'En "Más efectos": "Cifras que cuentan" hace subir desde cero los números de la sección Cifras, "Barra de avance al bajar" muestra una línea arriba de la pantalla y "Transición entre páginas" anima el paso de una página a otra; en "Cómo cambia de página" eliges Fundido, Deslizar, Subir, Profundidad, Telón o Iris. "Bienvenida" muestra tu nombre o logo sobre un telón que se abre: dura unos dos segundos, una vez por visita, solo en la página de inicio publicada.',
          'Para que una sección pase a la otra como en una película, abre la sección y en "Fondo, movimiento y espacio" elige "Transición con las otras secciones". "Tapar", "Alejarse", "Plegarse" y "Disolverse" ocurren al salir de la sección; "Telón", "Persianas" y "Barrido", al llegar a ella.',
          'La vista previa se ve quieta para editar tranquilo: pulsa "Ver con movimiento" sobre ella para ver las animaciones como las verá el público.',
          'Para un video de fondo: en la pestaña Contenido abre la sección, en "Fondo, movimiento y espacio" elige "Video" y pulsa "Subir video MP4 o WebM" (corto, mudo y de hasta 4 MB) o pega un enlace de YouTube o Vimeo. Agrega una "Imagen mientras carga" y sube "Oscurecer el fondo" si el texto no se lee bien.',
          'El video se reproduce mudo y en bucle, con un botón para pausarlo. Quien pidió "reducir movimiento" en su teléfono o computador, o usa ahorro de datos, ve la imagen quieta. Los videos subidos aparecen en la pestaña Imágenes, en "Videos de fondo".',
        ],
      },
      {
        id: 'secciones-especiales',
        title: 'Horario, link en bio e incrustar servicios',
        permission: 'websites:write',
        steps: [
          '"Horario de atención": marca cada día con su hora de apertura y cierre (o "Cerrado este día"); el sitio muestra "Abierto ahora" o "Cerrado" con la hora de Chile. "Copiar el lunes a martes–viernes" ahorra tiempo.',
          '"Enlaces (link en bio)": tu foto, una frase y botones grandes. Ponlo en una página propia (plantilla de página "Enlaces") y pega esa dirección en tu Instagram o TikTok.',
          '"Incrustar": pega el enlace para compartir de Spotify, SoundCloud, Calendly, Google Forms o Google Calendar; el campo te dice si lo reconoce. Lo que se agende o responda queda en tu cuenta de ese servicio.',
        ],
      },
      {
        id: 'publicar-despublicar',
        title: 'Publicar y despublicar',
        permission: 'websites:publish',
        steps: [
          'Haz clic en "Publicar", revisa el resumen de "Qué le falta" y confirma.',
          'Lo publicado es una copia: seguir editando no cambia el sitio en internet hasta que pulses "Publicar cambios".',
          '"Despublicar" lo saca de internet. Un sitio publicado hay que despublicarlo antes de eliminarlo; también puedes archivarlo o duplicarlo.',
        ],
      },
      {
        id: 'formularios-destino-erp',
        title: 'Formularios: inscripción, cotización, reserva y a qué parte del ERP tributan',
        permission: 'websites:write',
        steps: [
          'Agrega la sección "Formulario" (o la pestaña "Formularios" → "Agregar formulario", que la suma al final de la página actual). También hay plantillas de página listas: "Cotizar", "Inscripción" y "Reservas".',
          'En "Empezar desde una plantilla" elige Contacto, Cotización, Inscripción a curso o evento, Inscripción a la academia, Reserva o agenda, Postulación, Suscripción a novedades o Sugerencias y reclamos: trae las preguntas y el destino listos.',
          'Ajusta las preguntas con "Agregar pregunta": tipo de respuesta (texto, correo, teléfono, RUT, fecha, número, lista, opciones o casilla), si es "Obligatoria" y "Se guarda en el ERP como" (nombre, RUT, fecha de nacimiento, presupuesto…). El RUT se valida con su dígito verificador.',
          'En "¿A qué parte del ERP tributa cada envío?" elige el destino: "Solo la bandeja del sitio", "CRM: oportunidad nueva" (etapa Prospecto, con recordatorio para responder mañana), "Academia: inscripción por revisar" o "Tareas: pendiente para el equipo". El recuadro "Dónde quedan los datos" muestra la ruta exacta y qué le falta al formulario para ese destino.',
          'Con destino Academia, en la pregunta del grupo pulsa "Cargar los grupos de la academia" para que la inscripción llegue con el grupo elegido. La academia exige nombre, RUT, fecha de nacimiento y teléfono, y la casilla del aviso de privacidad.',
          'Opcional: una "Etiqueta para ordenar" (ej. Inscripciones 2027), el "Tipo de negocio en el CRM", el "Texto del botón", el "Mensaje al enviar" y "Frases a favor" que acompañan al formulario. El diseño "Por pasos" divide los formularios largos en pasos cortos.',
          'La pestaña "Formularios" lista todos los formularios del sitio con su página, el área a la que tributan y dónde quedan sus datos; desde ahí puedes "Editar" o "Ver envíos". Publica quien puede crear registros en el destino (por ejemplo, un formulario que va al CRM lo publica alguien con permiso en el CRM).',
        ],
      },
      {
        id: 'recibir-mensajes-formulario',
        title: 'Recibir y organizar lo que llega de los formularios',
        steps: [
          'Cada envío llega a la pestaña "Mensajes" del sitio y a "Bandeja de formularios" en la lista de Sitios web (la de toda la empresa), con aviso en la campanita.',
          'Filtra por estado ("Por atender", "Sin leer", "Archivados", "Todos"), por formulario, propósito, destino o etiqueta, o busca por nombre, correo o teléfono. Cada envío muestra todas sus respuestas y dónde quedó en el ERP, con el enlace "Abrir en …".',
          'Usa "Marcar como leído", "Archivar" (sale de los pendientes sin borrarse) o "Eliminar". Si un mensaje quedó solo en la bandeja, "Enviar a CRM", "Enviar a Academia" o "Enviar a Equipo" lo registra ahí sin duplicarlo.',
          'Pulsa "Excel" para descargar lo filtrado, con una columna por pregunta. Para recibir los envíos también por correo, crea una automatización con el disparador "Mensaje o formulario desde un sitio web" (puedes filtrarla por formulario o propósito).',
        ],
      },
      {
        id: 'usar-dominio-propio',
        title: 'Usar tu propio dominio',
        permission: 'websites:publish',
        steps: [
          'En Ajustes escribe tu dominio (ej. minegocio.cl).',
          'Crea en tu proveedor de DNS los registros que te muestra el sistema y pulsa "Revisar estado"; puede tardar hasta 24 horas.',
          'Un dominio solo puede usarlo un sitio, certamen o academia a la vez.',
          'Para Google, da de alta el mapa del sitio (tu-dominio/sitemap.xml, o la dirección que muestra Ajustes en "Buscadores"): lista todas las páginas publicadas y se actualiza solo al publicar.',
        ],
      },
      {
        id: 'dominio-predeterminado',
        title: 'Publicar tus páginas en el dominio de tu empresa',
        permission: 'settings:company',
        route: '/dashboard/settings/company',
        steps: [
          'Si ya compraste un dominio para tu empresa, ve a Configuración → Perfil de Empresa, baja hasta "Dominio predeterminado de la empresa", escríbelo (ej. miempresa.cl) y haz clic en "Guardar dominio".',
          'En el panel donde compraste el dominio crea el registro DNS que aparece ahí (un CNAME con nombre * hacia cname.vercel-dns.com). Se crea una sola vez y sirve para todas tus páginas. Después haz clic en "Revisar DNS"; puede tardar hasta 24 horas.',
          'Desde ese momento, cada sitio web, tienda, certamen o academia que crees nace en su propio subdominio (por ejemplo mi-sitio.miempresa.cl) en vez de en la dirección de la plataforma. El certamen lo recibe la primera vez que le pones dirección pública.',
          'Si compras un dominio solo para una página, ponlo en el "Dominio propio" de esa página: ese manda sobre el de la empresa y no se cambia solo.',
        ],
        tip: 'Las páginas que ya existían no cambian de dirección al guardar el dominio, y quitarlo no las toca: solo cambia dónde nacen las nuevas. Si tu proveedor de DNS no acepta comodines (*), conecta el dominio de cada página desde su propio panel de "Dominio propio".',
      },
      {
        id: 'armar-sitio-cliente',
        title: 'Armar el sitio para un cliente',
        permission: 'websites:write',
        steps: [
          'Al crear el sitio (paso 3) o en Ajustes, asócialo a un cliente: así sabes para quién es cada sitio.',
          'Con un sitio listo, usa "Duplicar" en la lista para reutilizar el armado con otro cliente.',
          'Ven y editan dueño, administradores y ventas; publicar, archivar, eliminar y dominio solo dueño y administradores.',
        ],
      },
    ],
  },
  {
    id: 'tienda-en-linea',
    key: 'hasEcommerce',
    permission: 'store:read',
    chapter: 'Ecommerce',
    title: 'Tienda en línea',
    summary:
      'Vende por internet desde tu propia tienda: catálogo armado con tu inventario real, carrito, pago con Khipu o Webpay (o transferencia y pago al retirar), despacho por región o retiro en tienda. Cada venta pagada emite la boleta o factura, descuenta la bodega y queda en Tesorería y Contabilidad sin que nadie la digite otra vez. El precio, el IVA y el stock son siempre los del inventario.',
    route: '/dashboard/store',
    topics: [
      {
        id: 'preparar-y-abrir-la-tienda',
        title: 'Preparar y abrir la tienda',
        permission: 'store:manage',
        steps: [
          'En Ecommerce → Tienda en línea pulsa "Crear mi tienda" o "Nueva tienda". Escribe el nombre de tu marca, elige una plantilla y, si lo tienes, tu dominio. Entrarás al creador de páginas de tu Ecommerce. No necesitas activar Sitios web. La tienda empieza cerrada hasta que termines su configuración. Si tienes varias, elige cuál en "Tienda".',
          'En "Ajustes" elige la "Bodega de la que sale lo que vendes" (su stock es el que se muestra y se descuenta), un teléfono para dudas y los "Términos de la compra". Pulsa "Guardar cambios".',
          'En "Productos" publica lo que quieras vender; en "Envíos" activa el retiro y/o el despacho; en "Pagos" enciende al menos un medio de pago.',
          'Abre "Qué le falta": lo obligatorio (sitio publicado, bodega, un producto publicado, un medio de pago que funcione, una forma de entrega y que ninguna página del sitio use las direcciones tienda, producto, carrito, finalizar-compra o pedido) bloquea la apertura; lo recomendado solo avisa.',
          'En "Diseñar mi tienda" o "Diseño y dominio → Abrir creador de mi tienda" diseña portada y páginas, secciones, encabezado y pie, imágenes, formularios, colores y SEO. Inserta catálogos de productos reales y elige colección o destacados. Guarda el borrador y pulsa "Publicar páginas" para mostrar tu marca; esto no abre las compras. Conecta tu dominio siguiendo las instrucciones DNS. Cuando lo obligatorio esté listo pulsa "Abrir la tienda". "Ocultar portada" vuelve al catálogo sin cerrar ventas ni afectar pedidos. Las tiendas creadas dentro de un sitio anterior conservan su identidad en el constructor. "Cerrar la tienda" detiene compras nuevas y mantiene el seguimiento de los pedidos existentes.',
        ],
        tip: 'Si guardas cambios que dejan una tienda abierta incompleta (por ejemplo, sin medio de pago), se cierra sola: vender algo que no se puede cobrar es peor que cerrar.',
      },
      {
        id: 'publicar-productos-ficha',
        title: 'Publicar productos y armar su ficha de venta',
        permission: 'store:write',
        steps: [
          'En "Productos" marca las casillas de los productos y pulsa "Publicar" (o "Quitar de la tienda"). Usa el buscador y el filtro "Todos / Publicados / Sin publicar" para encontrarlos.',
          'Pulsa el lápiz ("Editar la ficha de …") para cambiar cómo se ve cada producto: "Nombre en la tienda", "Resumen corto", "Descripción", "Fotos" (elige de la biblioteca del sitio o sube nuevas), "Colección", "Máximo por pedido", "Precio anterior (tachado)", "Orden en el catálogo", "Destacado" y "Dirección en internet". Guarda con "Guardar ficha".',
          'El precio con IVA, si el producto es exento y las unidades disponibles salen siempre del inventario: se cambian en Inventario, no acá. Un producto sin control de stock (un servicio) siempre se puede pedir.',
          '"Quitar de la tienda" en la ficha borra su presentación (fotos, descripción); el producto sigue en tu inventario.',
        ],
      },
      {
        id: 'configurar-envios-y-pagos',
        title: 'Configurar retiro, despacho y medios de pago',
        permission: 'store:manage',
        steps: [
          'En "Envíos", "Retiro en tienda" pide la dirección y un horario opcional. En "Despacho a domicilio" crea una tarifa con "Agregar tarifa": nombre, precio con IVA (0 = gratis), "Gratis desde" un monto de compra, plazo en días hábiles y las regiones a las que llega (sin ninguna marcada, llega a todo Chile). Aether no consulta a ningún courier: el precio es el que tú fijes.',
          'En "Pagos", "Transferencia con Khipu" usa la llave de Khipu de tu empresa (Configuración → Datos de la empresa → "Cobro en línea (Khipu)"). "Tarjeta (Webpay Plus)" pide tu "Código de comercio" y tu "Llave secreta" (se guarda cifrada y no se vuelve a mostrar); empieza en "Integración (pruebas)" y pasa a "Producción" cuando Transbank te lo habilite.',
          '"Transferencia bancaria" muestra tus datos al comprador después de su pedido y guarda el pedido las horas que indiques; "Pagar al retirar" necesita el retiro encendido. Ambos los confirmas tú a mano en el pedido.',
          'Activa "Permitir pedir factura" si quieres que los compradores puedan pedirla (te entregan los datos de su empresa). Pulsa "Guardar cambios".',
        ],
        tip: 'Webpay Plus se prueba primero con las credenciales de integración que entrega Transbank. Un pedido solo se da por pagado después de consultar a la pasarela con el monto exacto.',
      },
      {
        id: 'atender-pedidos',
        title: 'Atender los pedidos',
        permission: 'store:fulfill',
        steps: [
          'En "Pedidos" usa las vistas "Por confirmar pago", "Por preparar", "En entrega", "Requieren atención" y "Cerrados", o busca por número, nombre, correo o teléfono. Cada compra nueva te avisa en la campanita.',
          'Abre un pedido para ver al cliente, la entrega, los productos y el historial. Si pagó por transferencia o va a pagar al retirar, pulsa "Confirmar pago recibido", elige la forma de pago y pulsa "Confirmar pago": se emite la boleta o factura, se descuenta la bodega y el comprador recibe su aviso.',
          'Avanza la entrega con "Empezar a preparar", "Marcar listo para retirar" o "Marcar despachado" (anota transportista, número y enlace de seguimiento si los tienes) y por último "Marcar entregado". El comprador ve cada paso en su página del pedido.',
          '"Descargar Excel" baja los pedidos filtrados (hasta 10.000); cada descarga queda en la bitácora porque contiene datos de clientes.',
        ],
      },
      {
        id: 'cancelar-reembolsar-reintentar',
        title: 'Cancelar, reembolsar y resolver lo que requiere atención',
        permission: 'store:write',
        steps: [
          '"Cancelar pedido" cierra el pedido, libera el stock apartado y avisa al comprador. Cancelar uno ya pagado lo hace un administrador de la tienda; si ya devolviste el dinero por la pasarela o el banco, marca "Ya le devolví el dinero". Aether no devuelve plata por la pasarela.',
          'Si el pago se recibió pero la venta no se pudo emitir (por ejemplo, alguien vendió el stock por otro canal), el pedido aparece en "Requieren atención" con el motivo: repón el stock y pulsa "Reintentar emitir la venta". El dinero recibido nunca se pierde.',
          'Si el pago llegó cuando el pedido ya estaba vencido o cancelado, un administrador puede "Reabrir el pedido" (si todavía hay stock) o "Registrar reembolso".',
        ],
        tip: 'Los pedidos sin pagar se liberan solos: 60 minutos si se paga en línea y las horas que configures para transferencia o pago al retirar.',
      },
      {
        id: 'como-compra-el-cliente',
        title: 'Cómo compra tu cliente',
        steps: [
          'Entra a la dirección de tu sitio (o a tu dominio propio) y ve "Tienda" en el menú: busca, filtra por colección, abre la ficha de un producto y lo agrega al carrito.',
          'En "Finalizar compra" ingresa sus datos, elige despacho (según su región) o retiro, boleta o factura y el medio de pago. Si paga en línea, lo llevamos a Khipu o a Webpay y vuelve a su página de pedido.',
          'Su página del pedido (el enlace llega por correo) muestra el estado, cómo pagar si falta, el seguimiento del envío y se actualiza sola mientras espera la confirmación del pago.',
        ],
      },
    ],
  },
];
