import type { ManualSection } from '../types';

/** Lo que pasa dentro de la empresa: fabricar, reparar, controlar calidad y repartir el trabajo. */
export const OPERACIONES_SECTIONS: ManualSection[] = [
  {
    id: 'produccion',
    key: 'hasProduction',
    permission: 'manufacturing:read',
    chapter: 'Operaciones',
    title: 'Producción (recetas y órdenes de producción)',
    summary:
      'Para lo que fabricas o elaboras: la receta dice qué insumos lleva cada producto, y cada orden de producción descuenta esos insumos y deja el producto terminado en bodega a su costo real (insumos al PMP más mano de obra).',
    route: '/dashboard/manufacturing',
    topics: [
      {
        id: 'crear-receta',
        title: 'Crear la receta de un producto',
        permission: 'manufacturing:write',
        route: '/dashboard/manufacturing/boms',
        steps: [
          'Ve a Operaciones → Recetas y haz clic en "Nueva receta".',
          'Busca el producto terminado, ponle nombre a la receta e indica cuánto produce (ej. 10 unidades).',
          'Agrega cada insumo con su cantidad. Abajo verás el costo de insumos por unidad.',
          'Escribe las notas del proceso si sirven, deja la receta activa y guarda.',
        ],
        tip: 'Los insumos y el producto terminado deben existir en el Catálogo de Productos antes de armar la receta.',
      },
      {
        id: 'orden-produccion',
        title: 'Fabricar con una orden de producción',
        permission: 'manufacturing:write',
        steps: [
          'Ve a Operaciones → Producción y haz clic en "Nueva orden": elige la receta, la cantidad a producir, la fecha y la bodega (de donde salen los insumos y a la que entra el producto).',
          'Abre la orden y presiona "Iniciar". La tabla de insumos muestra lo planificado y lo disponible en bodega; si falta algo, avisa antes de terminar.',
          'Al terminar, presiona "Terminar producción": confirma la cantidad producida, el consumo real de insumos y la mano de obra y otros costos.',
          'El producto entra a bodega con su costo unitario real. "Anular" cancela una orden que no se hizo (no mueve inventario).',
        ],
      },
    ],
  },
  {
    id: 'servicio-tecnico',
    key: 'hasServiceDesk',
    permission: 'service:read',
    chapter: 'Operaciones',
    title: 'Servicio técnico',
    summary:
      'Recepción de equipos, diagnóstico, presupuesto que el cliente aprueba desde su enlace, reparación y entrega. El cliente sigue el estado de su equipo sin llamar, y el cobro sale como nota de venta.',
    route: '/dashboard/service',
    topics: [
      {
        id: 'recibir-equipo',
        title: 'Recibir un equipo',
        permission: 'service:write',
        route: '/dashboard/service/new',
        steps: [
          'Ve a Operaciones → Servicio técnico y haz clic en "Recibir equipo".',
          'Registra el cliente, el equipo, su N° de serie, los accesorios que deja y la falla reportada.',
          'Al guardar se abre el comprobante para imprimir o enviar, con el enlace de seguimiento del cliente.',
        ],
        tip: 'Si el cliente no tiene correo registrado no le llegarán los avisos automáticos: compártele el enlace por WhatsApp.',
      },
      {
        id: 'diagnostico-presupuesto',
        title: 'Diagnosticar y presupuestar',
        permission: 'service:write',
        steps: [
          'Abre la orden y usa "Iniciar diagnóstico". Escribe "Qué tiene el equipo" (lo ve el cliente), asigna técnico, fecha comprometida y prioridad, y presiona "Guardar".',
          'En "Presupuesto" agrega repuestos del catálogo y "Mano de obra", y presiona "Guardar presupuesto".',
          'Usa "Enviar presupuesto al cliente": lo verá en su enlace (con IVA) y podrá aprobarlo o rechazarlo. Si lo aprueba en persona, marca "Aprobado en mesón".',
        ],
      },
      {
        id: 'reparar-entregar',
        title: 'Reparar, avisar y entregar',
        permission: 'service:write',
        steps: [
          'Con el presupuesto aprobado, "Pasar a reparación" y luego "Listo para retiro".',
          'Cada cambio de estado puede llevar una nota; marca "Visible para el cliente" si quieres que la vea en su enlace. La bitácora guarda todo el historial.',
          'Cuando retira, "Entregar al cliente".',
        ],
      },
      {
        id: 'cobrar-servicio',
        title: 'Cobrar la reparación',
        permission: 'service:write',
        steps: [
          'En la sección "Cobro", elige la bodega de los repuestos y la forma de pago y presiona "Generar nota de venta": los repuestos quedan reservados.',
          'Desde ahí usa "Emitir boleta o factura". Una reparación en garantía se cierra sin cobro.',
        ],
      },
      {
        id: 'tablero-servicio',
        title: 'Controlar el taller',
        steps: [
          'Arriba del listado ves cuántos equipos hay en taller, esperando aprobación, listos para retiro y atrasados.',
          'Filtra por estado y busca por N°, cliente, equipo o serie.',
        ],
      },
    ],
  },
  {
    id: 'calidad',
    key: 'hasQuality',
    permission: 'quality:read',
    chapter: 'Operaciones',
    title: 'Calidad y procedimientos',
    summary:
      'Procedimientos escritos con acuse de lectura del equipo, inspecciones de calidad por plantilla (materia prima, proceso y producto terminado) y la ficha de tus productores y proveedores con su % de lotes aprobados.',
    route: '/dashboard/quality',
    topics: [
      {
        id: 'procedimientos-gestionar',
        title: 'Documentar procedimientos y confirmar su lectura',
        steps: [
          'Ve a la pestaña Procedimientos. Con "Cargar paquete inicial" se crean 7 procedimientos en borrador y 4 plantillas de inspección para ajustar a tu forma de trabajar.',
          'Crea un "Nuevo procedimiento" o usa Editar. Si editas uno vigente, sube de versión y el equipo debe leerlo de nuevo.',
          'Publica el borrador cuando esté listo; usa "Marcar revisado" en los vigentes y Archivar en los que ya no se usan.',
          'Cada persona abre el procedimiento con Leer y confirma con "Leí y entendí". En cada tarjeta ves cuántas personas del equipo ya lo leyeron.',
        ],
      },
      {
        id: 'inspecciones-realizar',
        title: 'Registrar una inspección de calidad',
        permission: 'quality:write',
        steps: [
          'Ve a la pestaña Inspecciones y haz clic en "Nueva inspección".',
          'Elige la plantilla; en una de recepción elige también al productor. Agrega el número de lote.',
          'Completa cada parámetro: una medición, o "Cumple" / "No cumple". Verás "Aprobaría" o "No aprobaría" antes de guardar.',
          'Si no aprueba, anota la "Acción correctiva" (qué harás con el lote): es obligatoria y se avisa en la campanita.',
        ],
        tip: 'El resultado lo calcula el sistema con los rangos de la plantilla: no se puede "aprobar a mano" una inspección que no cumple.',
      },
      {
        id: 'productores-ver',
        title: 'Conocer a tus productores y proveedores',
        steps: [
          'Ve a la pestaña Productores: aparecen los contactos marcados como proveedor en Clientes & Proveedores.',
          'Haz clic en "Completar ficha" (o "Editar ficha") para anotar el tipo, qué te entrega y sus certificaciones.',
          'Revisa el porcentaje de lotes aprobados en las inspecciones de recepción de cada uno.',
        ],
      },
      {
        id: 'plantillas-parametros',
        title: 'Fijar los rangos de las plantillas de inspección',
        permission: 'quality:manage',
        steps: [
          'Ve a la pestaña Plantillas y haz clic en Editar.',
          'En cada medición define unidad, mínimo y máximo. Las plantillas iniciales vienen sin límites: fíjalos según la resolución sanitaria de tu producto.',
          'Agrega o quita parámetros y guarda la plantilla.',
        ],
      },
    ],
  },
  {
    id: 'tareas',
    key: 'hasTeamTasks',
    permission: 'tasks:read',
    chapter: 'Operaciones',
    title: 'Tareas y delegación',
    summary:
      'Quién hace qué y para cuándo, con rutinas que se repiten solas, y las decisiones que cada persona puede tomar sin consultar al dueño (y hasta qué monto).',
    route: '/dashboard/tasks',
    topics: [
      {
        id: 'tareas-crear-gestionar',
        title: 'Crear tareas y hacer que se repitan solas',
        steps: [
          'En la pestaña Mis tareas haz clic en "Nueva tarea".',
          'Define la fecha, la prioridad, el responsable y "Se repite" (cada día, semana o mes). Solo el dueño y los administradores pueden asignar tareas a otras personas.',
          'Con "Cargar rutinas recomendadas" se crean las rutinas de cierre semanal, stock, canal de origen, clientes inactivos y revisión de procedimientos.',
          'Usa Empezar, Hecha, Editar o Eliminar en cada tarea. Al marcar Hecha una tarea que se repite, se crea la siguiente.',
        ],
        tip: 'También puedes pedírselo al Asistente: "créame una tarea para revisar el stock todos los lunes".',
      },
      {
        id: 'tareas-equipo-ver',
        title: 'Ver las tareas del equipo y las ya cerradas',
        steps: [
          'La pestaña "Todo el equipo" muestra las tareas abiertas de todas las personas (para quien no administra, "Creadas por mí").',
          'Las vencidas se marcan en rojo y suman en el indicador de la parte superior.',
          'La pestaña Cerradas guarda las tareas hechas o canceladas.',
        ],
      },
      {
        id: 'delegacion-reglas',
        title: 'Escribir qué decisiones puede tomar cada persona',
        steps: [
          'Ve a la pestaña Delegación y haz clic en "Nueva regla" (o parte de una de las ideas sugeridas).',
          'Elige la decisión, la persona o el rol, y el monto y porcentaje máximos (vacío significa sin tope). Puedes agregar condiciones.',
          'Cualquier persona puede consultar "¿Puedo decidir esto yo?" e indicar un monto para saber si actúa sola o consulta al dueño.',
          'Las reglas orientan al equipo; los permisos de cada rol siguen mandando en el sistema.',
        ],
      },
    ],
  },
  {
    id: 'academia',
    key: 'hasAcademy',
    permission: 'academy:read',
    chapter: 'Operaciones',
    title: 'Academia',
    summary:
      'Para una academia de modelaje o similar: un calendario de clases con sus horas, la lista de asistencia de cada clase, el material de estudio que llega al correo de las alumnas, la ficha de cada alumna y el control de qué mensualidades están pagadas.',
    route: '/dashboard/academy',
    topics: [
      {
        id: 'academia-calendario',
        title: 'Ver y programar las clases en el calendario',
        steps: [
          'Al entrar a Academia se abre la pestaña Calendario. Arriba ves cuántas clases hay hoy, a cuántas les falta pasar lista, cuántas hay en el mes y cuántas alumnas activas tienes.',
          'Con las flechas cambias de mes (o de semana) y con "Hoy" vuelves al día de hoy. El botón "Mes" muestra el mes completo y "Semana" muestra cada día con sus horas.',
          'Cada grupo tiene su color. Haz clic en el nombre de un grupo para ver solo sus clases, y en "Todos los grupos" para volver a verlas todas.',
          'Haz clic en un día para ver sus clases a la derecha. Para crear una, haz clic en "Programar clase" (o en "Programar clase este día", o en el signo + de la casilla del día). En la vista Semana también sirve hacer clic en un espacio vacío: la clase parte a esa hora.',
          'Elige el grupo, el día y la hora ("Desde" y "Hasta"; los botones de duración completan la hora de término). Si quieres, escribe el tema, el lugar y notas, y haz clic en "Programar clase".',
          'Para una clase que se repite, marca "Repetir cada semana", escribe "Durante cuántas semanas" y elige "Los días". Verás cuántas clases se crearán; el botón dice, por ejemplo, "Programar 8 clases". Si un día ya tenía clase de ese grupo, se deja como estaba.',
          'Haz clic en una clase del calendario para abrirla. En "Detalles" puedes "Editar clase" (en una serie, también la hora y el lugar de las siguientes), "Cancelar clase" (queda tachada y se puede reactivar con "Reactivar clase") o "Eliminar".',
        ],
        tip: 'Un grupo tiene una clase por día: la lista de asistencia es por día. Si cambias de día una clase a la que ya le pasaste lista, el sistema te lo impide: cancélala y programa otra.',
      },
      {
        id: 'academia-grupos',
        title: 'Crear los grupos de clases',
        steps: [
          'Ve a la pestaña Grupos y haz clic en "Nuevo grupo".',
          'Escribe el nombre (por ejemplo "Modelaje juvenil"), el horario y, si quieres, la mensualidad en pesos. Con ella, marcar un mes como pagado no pide el monto.',
          'Haz clic en "Guardar grupo". Solo el dueño y los administradores pueden crear o desactivar grupos.',
          'La pestaña Grupos es un tablero: una columna por grupo y una "Sin grupo". Arrastra a cada alumna a la columna de su grupo, o cámbialo con el selector de su tarjeta.',
        ],
      },
      {
        id: 'academia-inscripcion',
        title: 'Que las alumnas ingresen sus propios datos (link y QR de inscripción)',
        steps: [
          'En la pestaña Alumnas haz clic en "Link para que se inscriban" (o ve a la pestaña Inscripciones) y luego en "Ver link y QR".',
          'Con "Copiar" llevas el link al portapapeles para compartirlo por WhatsApp, Instagram o tu sitio web; con "Descargar QR" guardas el QR para imprimirlo o mostrarlo en la sala, y con "Abrir formulario" ves lo que verá la alumna.',
          'Quien se inscribe indica el nombre y teléfono de su contacto de emergencia. Si es menor de edad, también completa los datos de su apoderado. Luego acepta el aviso de privacidad.',
          'Por defecto la inscripción queda pendiente: te llega un aviso a la campanita y la pestaña muestra "Inscripciones" con el número por revisar. En cada una elige el grupo y el primer mes de cobro, y haz clic en "Aprobar" para crear su ficha de alumna, o en "Rechazar".',
          'Si prefieres que la ficha se cree sola, activa "Crear la ficha de la alumna al instante" (solo dueño y administradores): cada inscripción queda directo en Alumnas, cobrando desde el mes en curso y sin grupo hasta que se lo asignes desde su ficha (el grupo que eligió queda anotado en la observación), y aparece en el historial de Inscripciones como aprobada.',
          'Si el link se difundió donde no debía, "Generar link nuevo" (solo dueño y administradores) invalida el anterior y su QR.',
        ],
        tip: 'El link solo funciona con el módulo Academia activo. Quien ya es alumna o ya tiene una inscripción pendiente no genera un duplicado.',
      },
      {
        id: 'academia-sitio',
        title: 'Publicar el sitio web de la academia',
        steps: [
          'Ve a la pestaña "Sitio web". La primera vez, escribe el nombre y la dirección del sitio (por ejemplo "academia-cr"); si ya compraste un dominio, escríbelo en "Dominio propio (opcional)". Para partir con un borrador, haz clic en "Cargar textos de ejemplo". Luego haz clic en "Crear sitio".',
          'Elige el "Color de acento", completa la frase de portada, la promoción vigente (opcional), el título de "Quiénes somos" y la presentación. En "Portada" haz clic en "Subir foto" para la imagen grande de arriba, y en "Logo (opcional)" sube el logo.',
          'En "Cifras destacadas" haz clic en "Agregar cifra" para mostrar al pie de la portada números reales, como "+15 · certámenes".',
          'Agrega tus clases con "Agregar clase" (con "Foto", la tarjeta lleva la imagen de fondo), los pasos de "Cómo funciona" con "Agregar paso", lo que recibe una alumna con "Agregar beneficio" y las preguntas con "Agregar pregunta". Con las flechas cambias el orden.',
          'En "Carrusel de fotos" haz clic en "Agregar fotos" (puedes elegir varias); en el sitio se amplían al tocarlas. En "Testimonios" haz clic en "Agregar testimonio" para sumar lo que cuentan alumnas o apoderadas, con su autorización.',
          'Cuenta tu historia y suma "Hitos" con "Agregar hito" (año y qué pasó). Si quieres, agrega a la dirección de la academia con su foto y reseña.',
          'En "Mensualidad y horarios" escribe la mensualidad si quieres publicarla (vacía = no se muestra) y decide si se muestran los grupos con su horario y cuántas alumnas tienes. Los grupos se leen en vivo de la pestaña Grupos.',
          'En "Contacto" escribe el WhatsApp, el correo y uno o varios Instagram separados por coma.',
          'Revisa "Qué le falta a tu sitio": los puntos marcados como obligatorios impiden publicar. Cuando esté listo, haz clic en "Publicar sitio". Con "Despublicar" el sitio deja de verse. Haz clic en la dirección que aparece arriba para verlo.',
        ],
        tip: 'El botón "Inscríbete" del sitio lleva al formulario de inscripción; al publicar se crea el link si aún no existía. El sitio nunca muestra alumnas, RUT, contactos ni pagos: solo lo que escribes aquí, los grupos con su horario y, si lo activas, el número de alumnas.',
      },
      {
        id: 'academia-sitio-web-enlazado',
        title: 'Usar un sitio de Sitios web como el sitio de la academia',
        steps: [
          'En Sitios web, agrega al sitio una sección de formulario cuyo destino sea la academia (por ejemplo, la ficha de inscripción) y publícalo.',
          'En Academia, la pestaña "Sitio web" muestra ese sitio arriba, con su dominio: cada envío de su formulario llega a la pestaña Inscripciones.',
          'Haz clic en "Editar en Sitios web" para cambiarlo, o en "Ver sitio" para abrirlo.',
          'El micrositio propio de la academia queda más abajo, en "Micrositio propio de la academia". Su dirección /academia/... ahora lleva al sitio web (si el micrositio tiene un dominio propio verificado, ese dominio sigue mostrándolo).',
        ],
        tip: 'Si hay varios sitios publicados que inscriben en la academia, arriba aparece el que tiene dominio propio, y los demás se nombran debajo.',
      },
      {
        id: 'academia-dominio',
        title: 'Publicar el sitio de la academia en su propio dominio',
        steps: [
          'Compra el dominio en el proveedor que prefieras (NIC Chile, GoDaddy, Cloudflare…).',
          'En la pestaña "Sitio web", baja hasta "Dominio propio", escríbelo (ej. miacademia.cl) y haz clic en "Guardar dominio".',
          'Crea en tu proveedor los registros DNS que aparecen y haz clic en "Revisar estado". Puede tardar hasta 24 horas.',
          'Cuando queda "Verificado", el sitio se ve en la raíz de tu dominio y la dirección /academia/... redirige a él. El formulario de inscripción también funciona bajo tu dominio.',
        ],
        tip: 'Un dominio solo puede usarlo un sitio, certamen o academia a la vez. Con "Quitar dominio" el sitio vuelve a verse en /academia/....',
      },
      {
        id: 'academia-fichas',
        title: 'Crear y consultar la ficha de una alumna',
        steps: [
          'En la pestaña Alumnas haz clic en "Nueva alumna".',
          'Completa nombre, RUT, fecha de nacimiento, dirección, contacto, contacto de emergencia, tallas (pantalón, polera, zapatos), observación especial (alergias), grupo y el "Primer mes de cobro". Si es menor de edad, agrega a su apoderado, y marca la autorización de imagen cuando la entregue.',
          'Haz clic en "Guardar ficha". Para verla de nuevo, haz clic en su nombre: muestra sus datos, los meses que debe y su asistencia.',
          'Con "Editar ficha" cambias sus datos y con "Dar de baja" (solo dueño y administradores) deja de aparecer en las listas, sin perder su historial. Con "Eliminar" (solo dueño y administradores) se borra la ficha, pero las mensualidades que pagó quedan registradas.',
        ],
        tip: 'En la lista, "Debe N meses" y "N ausencias seguidas" te avisan a quién hay que contactar.',
      },
      {
        id: 'academia-asistencia',
        title: 'Pasar lista',
        steps: [
          'En el Calendario haz clic en la clase y elige la pestaña "Pasar lista" (también aparece como el botón "Pasar lista" en el detalle del día y en el aviso "Falta pasar lista").',
          'Marca a cada alumna como Presente, Atrasada, Ausente o Justificada. "Todas presentes" marca a todas de una vez, "Limpiar" quita todas las marcas, y vuelves a tocar un botón para quitar la marca de una alumna.',
          'Haz clic en "Guardar lista". Si vuelves a abrir la clase, la lista está como la dejaste. En el calendario, la clase muestra una señal verde cuando la lista está completa y una naranja cuando falta.',
          'Una ausencia justificada no baja el porcentaje de asistencia de la alumna.',
          'Para pasar lista de un día sin clase programada, usa la pestaña "Pasar lista": elige el grupo y la fecha.',
        ],
        tip: 'Solo se pasa lista desde el día de la clase en adelante, y una clase cancelada no lleva lista.',
      },
      {
        id: 'academia-asistencia-qr',
        title: 'Que cada alumna registre su asistencia con un QR',
        steps: [
          'El día de la clase, abre "Pasar lista" (desde la clase del Calendario o desde la pestaña "Pasar lista", con la fecha de hoy).',
          'En "Asistencia con QR" elige cuánto tiempo queda abierto en "Abierto durante" y, en "Atrasada desde las", la hora desde la que se considera atraso (viene con la hora de inicio de la clase si está en el calendario; déjala vacía para que todas queden presentes). Haz clic en "Mostrar QR de asistencia". Con "Pantalla completa" lo muestras en grande para proyectarlo o dejarlo a la entrada.',
          'Cada alumna escanea el QR con la cámara del celular y escribe su RUT: antes de la hora de atraso queda Presente y desde esa hora (incluida) queda Atrasada. La lista se actualiza sola cada pocos segundos y muestra "Con QR a las…" bajo su nombre.',
          'Para cambiar la hora de atraso con el QR abierto, edita "Atrasada desde las" y haz clic en "Guardar hora": vale para quienes escaneen desde ese momento; las marcas que ya llegaron no cambian.',
          'Lo que ya marcaste a mano no se cambia: si marcaste Ausente a alguien que después escanea, se le pide que te avise y tú corriges la marca. Guarda los cambios que hagas con "Guardar lista".',
          '"Extender desde ahora" lo deja abierto más tiempo con el mismo QR, "QR nuevo" invalida el anterior (por si alguien lo compartió con quien no está en la sala) y "Cerrar registro" deja de recibir asistencia.',
        ],
        tip: 'El QR solo sirve para la clase de hoy y solo encuentra a alumnas activas de ese grupo. A la alumna solo se le muestra su primer nombre.',
      },
      {
        id: 'academia-material',
        title: 'Subir material y enviarlo al correo de las alumnas',
        steps: [
          'Para el material de una clase, ábrela en el Calendario y elige la pestaña "Material". Para el material general de un grupo, usa la pestaña "Material" de Academia.',
          'Haz clic en "Agregar material" y arrastra el archivo o haz clic en "Elegir archivo". Se aceptan PDF, Word, PowerPoint, Excel, OpenDocument e imágenes (JPG, PNG, WEBP) de hasta 4 MB. Si pesa más, usa "Pegar enlace" con un enlace de Drive, OneDrive o YouTube.',
          'Escribe el título (si lo dejas vacío usa el nombre del archivo) y, si quieres, un mensaje para las alumnas. En la pestaña de material general, elige también el grupo.',
          'Deja marcado "Enviar por correo a las alumnas del grupo" para que les llegue apenas se suba. Debajo ves a cuántos correos llegará (el de cada alumna activa y el de su apoderado, sin repetir) y quiénes no tienen correo, para que lo agregues en su ficha.',
          'Haz clic en "Subir y enviar a N correos". Con la casilla desmarcada el botón dice "Subir sin enviar" y se guarda sin enviar.',
          'En la lista de material, "Abrir" muestra el archivo, "Enviar por correo" (o "Reenviar") lo manda al grupo y el ícono de papelera lo elimina; un archivo eliminado deja de abrirse con los enlaces que ya se enviaron.',
        ],
        tip: 'El correo lleva un botón para descargar el archivo, no el archivo adjunto: así funciona igual con presentaciones pesadas y desde el celular. Quien reciba el enlace puede abrirlo; no lo subas si no quieres que se comparta.',
      },
      {
        id: 'academia-mensualidades',
        title: 'Cobrar y verificar mensualidades',
        steps: [
          'Define el monto de la mensualidad en Grupos. En Mensualidades elige el mes, busca a la alumna y usa "Compartir enlace".',
          'Si Khipu está conectado, el enlace permite pagar en línea. Para cobrar por transferencia, abre "Datos de transferencia" y guarda la cuenta bancaria que verá la alumna.',
          'La alumna adjunta su comprobante debajo de los datos bancarios. En "Comprobantes por verificar", haz clic en "Descargar comprobante" y comprueba el abono en la cuenta.',
          'Si recibiste el monto indicado, usa "Aprobar y marcar pagada". Si rechazas el comprobante, escribe un motivo para que la alumna pueda corregirlo y volver a enviarlo.',
          'Para registrar un pago presencial usa "Marcar pagada". Si su grupo no tiene mensualidad, escribe primero el monto. "Desmarcar" deshace ese registro manual.',
        ],
      },
    ],
  },
];
