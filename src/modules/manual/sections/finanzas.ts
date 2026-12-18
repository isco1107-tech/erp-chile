import type { ManualSection } from '../types';

/** La plata: lo que te deben, lo que debes, el banco, y los compromisos de pago de mediano plazo. */
export const FINANZAS_SECTIONS: ManualSection[] = [
  {
    id: 'tesoreria',
    key: 'hasTreasury',
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Tesorería: cuentas por cobrar, por pagar y flujo de caja',
    summary:
      'Qué te deben tus clientes, qué le debes a tus proveedores y cuánto dinero entró y salió. Cada venta o compra a crédito aparece aquí sola hasta que registras su pago.',
    route: '/dashboard/treasury/cxc',
    topics: [
      {
        id: 'cxc',
        title: 'Cobrar una factura (Cuentas por Cobrar)',
        permission: 'treasury:write',
        steps: [
          'Ve a Finanzas → Cuentas por Cobrar: arriba ves el total por cobrar, lo vencido y lo cobrado este mes, y la antigüedad de la cartera.',
          'Busca el documento y presiona "Registrar pago".',
          'Ingresa el monto (puede ser un abono parcial), el medio de pago, la fecha y el N° de comprobante. Elige la cuenta bancaria donde entró: así se concilia sola al importar la cartola.',
          'Si el cliente paga con dos o más medios (por ejemplo una parte en efectivo y otra por transferencia), presiona "Agregar otro medio de pago": por cada medio escribe su monto, elige el medio y, si quieres, su N° de comprobante. Abajo ves el total y el saldo restante; al presionar "Registrar" se guardan todos juntos (si la suma supera el saldo, no se guarda ninguno).',
          'El documento queda "Pagado" o en "Abono parcial" con su saldo restante.',
        ],
      },
      {
        id: 'cxp',
        title: 'Pagar a un proveedor (Cuentas por Pagar)',
        permission: 'treasury:write',
        route: '/dashboard/treasury/cxp',
        steps: [
          'Ve a Finanzas → Cuentas por Pagar: verás el total por pagar, lo que vence en los próximos 7 días y lo ya vencido.',
          'Registra el pago de cada factura con "Registrar pago", igual que en Cuentas por Cobrar (también con "Agregar otro medio de pago" si pagas con dos o más medios).',
          'Para pagar muchas facturas de una vez por transferencia, usa Nóminas de pago.',
        ],
      },
      {
        id: 'recordatorio-pago',
        title: 'Enviar un recordatorio de pago a un cliente',
        steps: [
          'En Cuentas por Cobrar usa "Recordar por email" en el documento: le llega un correo al cliente con el detalle.',
          'Si aparece "Sin correo", el cliente no tiene correo registrado: agrégalo en su ficha de Clientes & Proveedores.',
          'Para recordatorios automáticos, configúralos en Finanzas → Cobranza.',
        ],
      },
      {
        id: 'flujo-caja',
        title: 'Ver el flujo de caja del período',
        route: '/dashboard/treasury/cashflow',
        steps: [
          'Ve a Finanzas → Flujo de Caja y elige el período con los botones rápidos.',
          'Verás ingresos, egresos y saldo neto, el consolidado por medio de pago y el gráfico de ingresos contra egresos.',
          'Usa "Exportar CSV" para llevar los movimientos a una planilla.',
        ],
        tip: 'Para proyectar la caja hacia adelante (13 semanas) usa Inteligencia de Negocio → Caja a 13 semanas, si tu plan lo incluye.',
      },
    ],
  },
  {
    id: 'cobranza',
    key: 'hasTreasury',
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Cobranza',
    summary: 'La antigüedad de la deuda de cada cliente, las gestiones y promesas de pago, y los recordatorios automáticos por correo que trabajan por ti cada mañana.',
    route: '/dashboard/treasury/collections',
    topics: [
      {
        id: 'gestionar-cliente',
        title: 'Registrar una gestión de cobranza',
        permission: 'treasury:write',
        steps: [
          'Ve a Finanzas → Cobranza. La tabla ordena a los clientes con deuda por saldo y antigüedad, con su última gestión y promesa.',
          'Haz clic en "Gestionar" en el cliente.',
          'Elige el tipo de gestión (llamada, correo, visita…), el documento si aplica, y si prometió pagar, la fecha ("Pagará el") y el monto comprometido.',
          'Escribe el detalle (ej. "Habló con finanzas, pagará el viernes por transferencia") y presiona "Guardar gestión". El historial queda en la ficha.',
        ],
      },
      {
        id: 'recordatorios-automaticos',
        title: 'Activar los recordatorios automáticos',
        permission: 'treasury:write',
        steps: [
          'En "Recordatorios automáticos" activa la opción y elige los momentos: días antes del vencimiento, el día que vence y días después.',
          'Cada mañana se envía un correo a los clientes con documentos que llegan a uno de esos momentos. Cada documento recibe cada aviso una sola vez.',
          'Para excluir a un cliente puntual, ábrelo con "Gestionar" y usa "Pausar recordatorios automáticos". Los clientes sin correo no reciben nada.',
          '"Enviar recordatorio ahora" manda el aviso de inmediato a un cliente.',
        ],
      },
    ],
  },
  {
    id: 'bancos-conciliacion',
    key: 'hasTreasury',
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Bancos y conciliación bancaria',
    summary: 'Tus cuentas bancarias con su saldo según el banco y según tus registros. Importas la cartola y el sistema concilia solo lo que calza; tú resuelves el resto con un clic.',
    route: '/dashboard/treasury/banks',
    topics: [
      {
        id: 'crear-cuenta',
        title: 'Registrar una cuenta bancaria',
        permission: 'treasury:write',
        steps: [
          'Ve a Finanzas → Bancos y conciliación y haz clic en "Agregar cuenta".',
          'Completa nombre, banco, tipo y N° de cuenta, el saldo inicial y la fecha desde la que conciliarás.',
        ],
      },
      {
        id: 'conciliar',
        title: 'Conciliar la cartola',
        permission: 'treasury:write',
        steps: [
          'En la cuenta, haz clic en "Conciliar" y sube la cartola que descargaste del banco.',
          'Presiona "Conciliar automáticamente": une cada movimiento del banco con el cobro o pago que calza.',
          'Para lo que queda "Por conciliar", acepta la sugerencia, usa "Buscar en registros" para elegir el pago correcto, o "Sin registro en libros" si el movimiento no tiene contraparte (comisiones, por ejemplo).',
          'La "Cuadratura" compara el saldo según banco con el saldo según registros. "Deshacer" revierte una conciliación equivocada.',
        ],
        tip: 'Si la cuadratura no cierra desde el inicio, revisa el saldo inicial y la fecha desde la que concilias.',
      },
    ],
  },
  {
    id: 'cheques',
    key: 'hasTreasury',
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Cheques',
    summary: 'La cartera de cheques recibidos de clientes (también a fecha) y los girados a proveedores. Al depositarlos, cobrarlos o protestarlos, el documento asociado se actualiza solo.',
    route: '/dashboard/treasury/cheques',
    topics: [
      {
        id: 'registrar-cheque',
        title: 'Registrar un cheque',
        permission: 'treasury:write',
        steps: [
          'Ve a Finanzas → Cheques, elige la vista "Recibidos" o "Girados" y haz clic en "Registrar cheque".',
          'Completa N° de cheque, banco, monto, fecha de emisión y fecha de cobro, girador y el documento que paga.',
        ],
      },
      {
        id: 'mover-cheque',
        title: 'Depositar, cobrar o protestar',
        permission: 'treasury:write',
        steps: [
          'En la fila del cheque usa "Depositar" (eligiendo la cuenta de depósito), "Cobrado", "Protestar" (con el motivo) o "Anular".',
          'Un cheque protestado devuelve la deuda al documento. Filtra por Pendientes, Cobrados o Protestados para revisar la cartera.',
        ],
      },
    ],
  },
  {
    id: 'egresos-tesoreria',
    key: 'hasTreasury',
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Egresos de Tesorería',
    summary: 'Registro de la plata que sale de la caja o del banco sin un documento de compra: un pago a un tercero, un traspaso entre tus cuentas o un depósito de efectivo. Genera su asiento contable y, si quieres, deja la trazabilidad hasta los cobros que la financiaron.',
    route: '/dashboard/treasury/outflows',
    topics: [
      {
        id: 'registrar-egreso',
        title: 'Registrar un egreso',
        permission: 'treasury:write',
        steps: [
          'Ve a Finanzas → Egresos y haz clic en "Registrar egreso".',
          'Elige el tipo: "Pago a un tercero" o "Traspaso entre cuentas propias". Completa fecha, monto, motivo, medio y la cuenta de la que salió.',
          'En un pago a un tercero, si llevas Contabilidad, elige la "Cuenta de gasto": el asiento (Debe gasto, Haber Caja o Banco) se genera solo.',
          'Haz clic en "Guardar egreso".',
        ],
        tip: 'Un traspaso entre dos cuentas bancarias propias no genera asiento porque ambas son la cuenta contable Banco; un depósito de efectivo sí (Debe Banco, Haber Caja).',
      },
      {
        id: 'trazabilidad-dinero',
        title: 'Dejar la trazabilidad del dinero (opcional)',
        permission: 'treasury:write',
        steps: [
          'En el formulario del egreso abre "Trazabilidad del dinero (opcional)".',
          'Anota el N° de operación del banco, una nota y, si quieres, adjunta el comprobante de la transferencia (foto JPG, PNG, WebP o PDF de hasta 4 MB).',
          'Si tienes Socios y Cobros, marca los cobros de los que salió esa plata e indica cuánto de cada uno: el total asignado no puede superar el monto del egreso ni el saldo disponible de cada cobro.',
        ],
      },
      {
        id: 'anular-egreso',
        title: 'Anular un egreso',
        permission: 'treasury:write',
        steps: [
          'En la fila del egreso haz clic en "Anular" y confirma. Queda en el historial como anulado, su asiento se reversa y los cobros trazados quedan libres.',
          'Para ver también los egresos ya anulados, marca "Ver también los anulados" sobre la lista.',
        ],
      },
    ],
  },
  {
    id: 'nominas-de-pago',
    key: 'hasTreasury',
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Nóminas de pago a proveedores',
    summary: 'Elige las facturas a pagar, descarga el archivo para el portal de tu banco y, cuando el banco confirme, márcala pagada: cada factura queda abonada con su asiento.',
    route: '/dashboard/treasury/payment-batches',
    topics: [
      {
        id: 'armar-nomina',
        title: 'Armar y pagar una nómina',
        permission: 'treasury:write',
        steps: [
          'Primero registra al menos una cuenta bancaria en Bancos y conciliación.',
          'Ve a Finanzas → Nóminas de pago y crea una nueva: elige la cuenta de origen, la fecha de pago y "Vencen hasta" para ver las facturas.',
          'Marca las facturas a pagar ("Marcar visibles" marca todas las filtradas). Puedes pagar un monto parcial editándolo.',
          'Descarga el archivo en Excel o CSV y súbelo al portal de tu banco.',
          'Cuando el banco confirme las transferencias, marca la nómina como pagada: se registra el pago de cada factura.',
        ],
        tip: 'Un proveedor sin datos bancarios aparece marcado: complétalos en su ficha antes de subir el archivo al banco. Las facturas que no coinciden con su orden de compra quedan bloqueadas.',
      },
    ],
  },
  {
    id: 'monedas-tipo-de-cambio',
    key: 'hasMultiCurrency',
    // Vive dentro de Tesorería: se documenta solo con los dos interruptores encendidos.
    anyOfFeatures: ['hasTreasury'],
    permission: 'treasury:read',
    chapter: 'Finanzas',
    title: 'Monedas y tipo de cambio',
    summary:
      'Un conversor entre las monedas del mundo y la moneda en que ves los montos de Tesorería. Los tipos de cambio se leen solos cada día de un proveedor público y puedes fijar el tuyo por moneda. Es una vista: lo guardado sigue en la moneda base de tu empresa (en Chile, pesos; el SII, el F29 y los DTE siempre en pesos).',
    route: '/dashboard/treasury/currency',
    topics: [
      {
        id: 'convertir-monedas',
        title: 'Convertir un monto entre dos monedas',
        steps: [
          'Ve a Finanzas → Monedas y tipo de cambio.',
          'En "Conversor" escribe el monto, elige la moneda en "De" y la moneda en "A". El botón de flechas las invierte.',
          'Debajo ves el resultado con los decimales propios de la moneda de destino y el valor de una unidad.',
        ],
        tip: 'Si falta el tipo de cambio de una moneda, la pantalla lo avisa en vez de inventar un número.',
      },
      {
        id: 'ver-tesoreria-en-otra-moneda',
        title: 'Ver Tesorería en otra moneda',
        steps: [
          'En "Moneda de visualización" elige la moneda en "Ver los montos en".',
          'Cuentas por cobrar y por pagar, flujo de caja, cobranza, bancos y cheques se muestran convertidos al tipo de cambio de hoy; arriba aparece un aviso con "Cambiar moneda".',
          'Para volver, elige CLP · peso chileno.',
        ],
        tip: 'Los formularios de pago, las nóminas y la conciliación bancaria siguen en la moneda base de tu empresa para que cuadren con tu banco y tu contabilidad. La preferencia es solo tuya.',
      },
      {
        id: 'emitir-en-otra-moneda',
        title: 'Emitir un documento en otra moneda',
        permission: 'sales:write',
        steps: [
          'Ve a Ventas → Nueva venta y elige el tipo de documento (también sirve para cotizaciones). Las notas de crédito y débito se emiten siempre en la moneda base.',
          'Debajo de "Forma de pago" aparece "Moneda del documento": elige la moneda. Los precios de las líneas se escriben en esa moneda (por ejemplo 12,50 dólares) y debajo del total ves "Total en" esa moneda.',
          'Al emitir, el tipo de cambio de ese día queda congelado en el documento. El impuesto, los totales tributarios, el stock y la contabilidad se calculan y guardan en la moneda base de tu empresa; el documento impreso muestra además el total en la moneda original y el tipo de cambio.',
        ],
        tip: 'Si cambias la moneda con líneas ya escritas, los precios se reexpresan (misma plata en otra moneda). Si falta el tipo de cambio de la moneda, no se puede emitir: fíjalo en Monedas y tipo de cambio.',
      },
      {
        id: 'cobrar-en-otra-moneda',
        title: 'Cobrar o pagar en otra moneda',
        permission: 'treasury:write',
        steps: [
          'En Cuentas por Cobrar (o por Pagar) abre "Registrar Abono / Pago" de un documento. Con Multimoneda aparece "Moneda del cobro" (o "del pago"); si el documento fue emitido en otra moneda, viene elegida esa.',
          'Escribe el monto en esa moneda. Si pagas en la moneda del documento se valoriza al tipo de cambio que quedó congelado en él; si es otra moneda, al de hoy. Debajo ves a cuánto equivale en tu moneda base y el saldo que queda.',
          'Presiona el botón de registrar. Al documento se le abona el equivalente en la moneda base, y el historial de pagos muestra además cuánto se pagó en la moneda original.',
        ],
        tip: 'Pagar exactamente el saldo en la moneda del documento lo deja pagado sin diferencias de redondeo. Por ahora no se calcula diferencia de cambio: el cobro en la moneda del documento se valoriza siempre a su tipo de cambio congelado.',
      },
      {
        id: 'fijar-tipo-de-cambio',
        title: 'Fijar tu propio tipo de cambio',
        permission: 'treasury:write',
        steps: [
          'En la tabla "Tipos de cambio" busca la moneda y presiona "Fijar valor".',
          'Escribe cuántas unidades de tu moneda base vale una unidad de esa moneda (por ejemplo, 1.050 pesos por dólar en una empresa chilena) y presiona "Guardar". Pasa a decir "Fijado por ti" y reemplaza al automático solo en tu empresa.',
          '"Volver al automático" deshace el cambio. "Actualizar ahora" vuelve a pedir los tipos de cambio al proveedor.',
        ],
        tip: 'Los tipos de cambio automáticos son referenciales: confírmalos con tu banco antes de operar.',
      },
    ],
  },
  {
    id: 'presupuestos',
    key: 'hasBudgets',
    permission: 'budgets:read',
    chapter: 'Finanzas',
    title: 'Presupuestos',
    summary: 'El plan de gastos del período por categoría (arriendo, sueldos, insumos…), con su avance y desviación.',
    route: '/dashboard/budgets',
    topics: [
      {
        id: 'crear-presupuesto',
        title: 'Armar el presupuesto del período',
        permission: 'budgets:write',
        steps: [
          'Ve a Finanzas → Presupuestos y haz clic en "Nuevo Presupuesto".',
          'Ponle nombre (ej. "Presupuesto operativo 2026"), el inicio y término del período y su estado.',
          'Abre el presupuesto y agrega una línea por categoría con su monto planificado.',
        ],
      },
      {
        id: 'seguir-presupuesto',
        title: 'Seguir el avance',
        steps: [
          'Cada línea muestra planificado, real, desviación y avance. Arriba ves los totales.',
          'Para que un gasto cuente, al pagar una factura de proveedor elige su "Línea de presupuesto" en "Registrar Pago a Proveedor", y al marcar una rendición como reembolsada elige su línea en "Línea de presupuesto".',
          'La columna Real suma esos pagos y rendiciones (con cuántos movimientos lleva) y Ejecutado muestra el porcentaje gastado. Un pago reversado (cheque protestado o anulado) se descuenta solo. Una desviación positiva significa que se gastó más de lo planificado.',
          'Abajo, "Gastos del período sin línea" lista los pagos a proveedor (también los de nóminas y cheques), de honorarios y las rendiciones reembolsadas dentro de las fechas del presupuesto que no tienen línea: elige la línea y presiona "Cargar". Un pago se carga junto con sus reversas.',
          'Para enterarte cuando una línea se pase, crea una automatización con el disparador "Línea de presupuesto sobreejecutada": avisa una vez por línea, la primera vez que el gasto real supera lo planificado, y vuelve a avisar si baja (o cambias su monto) y la vuelve a pasar.',
        ],
      },
    ],
  },
  {
    id: 'rendicion-de-gastos',
    key: 'hasExpenseReports',
    permission: 'expenses:submit',
    chapter: 'Finanzas',
    title: 'Rendición de gastos',
    summary: 'Cada persona rinde sus boletas de gastos; una jefatura aprueba o rechaza y finanzas registra el reembolso. Nadie aprueba su propia rendición.',
    route: '/dashboard/expenses',
    topics: [
      {
        id: 'rendir',
        title: 'Rendir mis gastos',
        steps: [
          'Ve a Finanzas → Rendición de Gastos y haz clic en "Nueva rendición" (ej. "Visita a clientes en Temuco"), opcionalmente asociada a un proyecto o evento.',
          'En "Agregar gasto" registra cada gasto con fecha, categoría, descripción, tipo y N° de documento, comercio y monto.',
          'Cuando esté completa, presiona "Enviar a aprobación". Si te la rechazan verás el comentario y podrás corregirla y reenviarla.',
        ],
      },
      {
        id: 'aprobar-reembolsar',
        title: 'Aprobar y reembolsar',
        steps: [
          'Quien aprueba (permiso de aprobar rendiciones) abre la rendición y usa "Aprobar" o "Rechazar" (el comentario es obligatorio si rechazas).',
          'Finanzas abre las aprobadas y usa "Marcar reembolsada" con la referencia del reembolso (N° de transferencia o cheque). Si la empresa usa Presupuestos, elige también la "Línea de presupuesto" a la que se carga.',
          'Arriba ves lo que espera aprobación, lo aprobado por reembolsar y lo reembolsado este mes, y el gasto por categoría de los últimos 90 días.',
        ],
      },
    ],
  },
  {
    id: 'activo-fijo',
    key: 'hasFixedAssets',
    permission: 'assets:read',
    chapter: 'Finanzas',
    title: 'Activo fijo',
    summary: 'Los bienes de uso de la empresa (computadores, vehículos, maquinaria, muebles) con su depreciación lineal o acelerada, su valor libro al día, mantenciones y etiqueta con código de barras.',
    route: '/dashboard/fixed-assets',
    topics: [
      {
        id: 'registrar-activo',
        title: 'Registrar un bien',
        permission: 'assets:write',
        steps: [
          'Ve a Finanzas → Activo Fijo y haz clic en "Registrar activo".',
          'Completa código (ej. AF-001), descripción y categoría: la categoría propone la vida útil de la tabla del SII (verifica la vigente).',
          'Elige el método (lineal o acelerado), el costo neto sin el IVA que recuperas, el valor residual, la fecha de adquisición, ubicación y responsable.',
        ],
      },
      {
        id: 'depreciacion',
        title: 'Contabilizar la depreciación del mes',
        permission: 'assets:write',
        steps: [
          'Con el módulo de Contabilidad, usa "Contabilizar depreciación" y elige el mes.',
          'Se crea un asiento de gasto por depreciación contra depreciación acumulada. Solo se permite uno por mes, así que revisa los bienes y sus fechas antes de confirmar.',
        ],
      },
      {
        id: 'mantenciones-etiquetas',
        route: '/dashboard/fixed-assets/labels',
        title: 'Mantenciones, etiquetas y bajas',
        permission: 'assets:write',
        steps: [
          'Abre "Ficha, mantenciones y etiqueta" del bien para registrar mantenciones (con próxima fecha para que el sistema te avise).',
          'Con el botón "Etiquetas" (arriba en Activo Fijo) imprime las etiquetas con código de barras para pegarlas en cada bien: el inventario físico se hace escaneando.',
          'Si el bien se vendió o se perdió, usa "Dar de baja" con la fecha y el precio de venta (0 si se desechó): queda el historial y el resultado de la venta.',
        ],
      },
    ],
  },
  {
    id: 'pagares',
    key: 'hasPromissoryNotes',
    permission: 'promissorynotes:read',
    chapter: 'Finanzas',
    title: 'Pagarés',
    summary: 'Registro de pagarés firmados por clientes o candidatas, con el documento escaneado, su vencimiento y los abonos recibidos.',
    route: '/dashboard/promissory-notes',
    topics: [
      {
        id: 'registrar-pagare',
        title: 'Registrar un pagaré',
        permission: 'promissorynotes:write',
        steps: [
          'Ve a Finanzas → Pagarés y haz clic en "Nuevo Pagaré".',
          'Elige el deudor (contacto) y, si respalda el compromiso de una candidata, también la candidata: se verá en su ficha.',
          'Indica monto, fechas de emisión y vencimiento, y sube el documento firmado.',
        ],
      },
      {
        id: 'abonar-pagare',
        title: 'Registrar abonos',
        permission: 'promissorynotes:write',
        steps: [
          'En el pagaré usa el registro de pago para actualizar el monto pagado y la forma de pago del abono.',
          'El pago acumulado no puede superar el monto del pagaré. Al completarse, el pagaré queda pagado.',
        ],
      },
    ],
  },
  {
    id: 'cuotas',
    key: 'hasInstallmentPlans',
    permission: 'paymentplans:read',
    chapter: 'Finanzas',
    title: 'Cuotas y mensualidades',
    summary: 'Planes de pago en cuotas para sponsors o candidatas, con vencimientos, multa por atraso, recordatorio automático y pago en línea por transferencia.',
    route: '/dashboard/payment-plans',
    topics: [
      {
        id: 'crear-plan-pago',
        title: 'Crear un plan de pago en cuotas',
        permission: 'paymentplans:write',
        steps: [
          'Ve a Finanzas → Cuotas & Mensualidades y haz clic en "Nuevo Plan de Pago".',
          'Elige el tipo de cliente (Sponsor o Candidata) y búscalo por nombre o RUT.',
          'Define monto total, número de cuotas, frecuencia y fecha de la primera cuota: verás la vista previa de cada cuota antes de guardar.',
          'Opcional: multa por atraso (% sobre la cuota vencida).',
        ],
        tip: 'El Asistente también puede crearlo: "arma un plan de $600.000 en 6 cuotas mensuales para la candidata Ana Rojas desde el 5 de noviembre".',
      },
      {
        id: 'cobrar-cuota',
        title: 'Registrar el pago de una cuota',
        permission: 'paymentplans:write',
        steps: [
          'Abre el plan y usa "Registrar pago" en la cuota: ingresa el monto pagado y guarda. Si paga con dos medios, presiona "+ Otro medio", escribe el monto y el medio de la segunda parte y guarda: quedan dos cobros en Tesorería.',
          'Cuando todas las cuotas están pagadas, el plan queda Completado. Si el acuerdo se cae, "Cancelar plan de pago" conserva el historial de lo pagado.',
        ],
      },
      {
        id: 'pago-en-linea',
        title: 'Cobrar las cuotas en línea (Khipu)',
        permission: 'paymentplans:write',
        steps: [
          'En "Pago en línea de cuotas", el Dueño o Administrador guarda la API key de Khipu de la empresa (define a qué cuenta llega el dinero).',
          'Presiona "Generar link del portal" y compártelo: las familias ingresan el RUT y la fecha de nacimiento de la candidata, eligen las cuotas y pagan por transferencia.',
          'Cuando Khipu confirma el pago, la cuota queda pagada sola y a quien pagó le llega el comprobante por correo.',
        ],
      },
      {
        id: 'recordatorio-mora',
        title: 'Recordatorios y multas automáticas',
        steps: [
          'El sistema envía un recordatorio por correo cuando una cuota vence y sigue impaga.',
          'Si definiste multa por atraso, se aplica sola sobre las cuotas vencidas y se ve en la columna "Multa aplicada".',
        ],
      },
    ],
  },
  {
    id: 'socios-cobros',
    key: 'hasMemberBilling',
    permission: 'memberbilling:read',
    chapter: 'Finanzas',
    title: 'Socios y cobros',
    summary: 'Anota personas (socios, alumnos, arrendatarios), cóbrales mensualidades o cuotas, registra sus pagos y envíales recordatorios y su estado de cuenta por correo.',
    route: '/dashboard/member-billing',
    topics: [
      {
        id: 'anotar-persona',
        title: 'Anotar una persona',
        permission: 'memberbilling:write',
        steps: [
          'Ve a Finanzas → Socios y Cobros y haz clic en "Anotar persona".',
          'Escribe el nombre. El RUT es opcional (si lo pones, se valida y no puede repetirse). Sin correo, la persona no recibe recordatorios automáticos.',
          'Guarda: se abre su ficha para crearle cobros. Para dejar de cobrarle usa "Dar de baja": se conserva todo el historial.',
        ],
      },
      {
        id: 'grupos-socios',
        title: 'Ordenar a las personas en grupos',
        permission: 'memberbilling:write',
        steps: [
          'En Socios y Cobros haz clic en "Grupos". Escribe el nombre (por ejemplo un curso, una sede o una categoría) y usa "Crear grupo".',
          'Al "Anotar persona" elige su grupo en el campo Grupo. A alguien ya anotado se le cambia desde su ficha, en el selector Grupo.',
          'En la lista, el selector "Todos los grupos" muestra solo a las personas de un grupo (o a las que están "Sin grupo").',
          'En "Grupos" puedes "Renombrar" o "Eliminar" un grupo. Al eliminarlo nadie se borra: sus personas quedan sin grupo.',
        ],
        tip: 'Cada persona está en un grupo o en ninguno. Los reportes se pueden filtrar por grupo y traen una tabla «Por grupo».',
      },
      {
        id: 'importar-socios',
        title: 'Importar desde tu planilla de Excel',
        permission: 'memberbilling:write',
        steps: [
          'En Socios y Cobros haz clic en "Importar". Puedes subir tu propia planilla tal como está o descargar la plantilla con "Descargar plantilla" (trae las hojas «Personas» y «Pagos»).',
          'Sube el archivo (.xlsx o .csv). En «Revisa cómo se leyó tu planilla» elige si contiene «Personas» o «Historial de pagos», la hoja y la fila de los encabezados, y confirma qué columna de tu archivo es cada dato (nombre, RUT, mensualidad, fecha de pago…). Lo que no necesites déjalo en «No importar».',
          'Haz clic en "Ver cómo quedará": ves cuántas filas "Se importan", cuántas se omiten y cuáles tienen error, fila por fila y con el motivo, y un resumen de lo que se va a guardar.',
          'Confirma con "Confirmar e importar". Con personas: los grupos que no existían se crean solos, las mensualidades empiezan a generar sus cobros y la deuda anterior queda como un cobro «Saldo anterior» que vence el día de la importación. Con pagos: cada pago se aplica a los cobros pendientes de la persona, del más antiguo al más nuevo.',
        ],
        tip: 'Para migrar con historial: primero importa las personas con su mensualidad (con el primer vencimiento en el mes en que empezó) y después el historial de pagos. Volver a subir el mismo archivo no duplica nada: quien ya está anotado y los pagos ya importados se omiten.',
      },
      {
        id: 'mensualidad-cuotas',
        title: 'Crear una mensualidad, un plan de cuotas o un cobro único',
        permission: 'memberbilling:write',
        steps: [
          'En la ficha de la persona elige "Nueva mensualidad", "Plan de cuotas" o "Cobro único".',
          'Mensualidad: monto y primer vencimiento; vence el mismo día de cada mes, sin fin salvo que pongas un último vencimiento, y cada mes se genera sola su cobro. Puedes pausarla o reanudarla.',
          'Plan de cuotas: total y número de cuotas; se reparte sin perder pesos y vence una por mes.',
          'Cobro único: un concepto, un monto y una fecha.',
        ],
      },
      {
        id: 'registrar-pago-socios',
        title: 'Registrar un pago o abono',
        permission: 'memberbilling:write',
        steps: [
          'En la tabla de Cobros usa "Registrar pago" en el cobro correspondiente.',
          'Indica monto (puede ser un abono), fecha, medio y una nota opcional. Si quieres dejar la trazabilidad, elige la cuenta donde cayó el dinero y escribe el N° de operación (ambos opcionales). Guarda con "Guardar pago".',
          'No se puede pagar más de lo que falta. Un cobro sin pagos se puede "Anular"; con pagos se conserva.',
        ],
        tip: 'Este módulo es control de cobranza: no emite boletas ni facturas ni genera asientos contables.',
      },
      {
        id: 'pago-varias-cuotas-socios',
        title: 'Ponerse al día o pagar por adelantado (varias cuotas de una vez)',
        permission: 'memberbilling:write',
        steps: [
          'En la ficha de la persona, sobre la tabla de Cobros, haz clic en "Pagar varias cuotas".',
          'Escribe el "Monto pagado" o usa un atajo: "Lo vencido" (solo lo atrasado) o "Todo lo pendiente". Si tiene una mensualidad activa, en "Adelantar mensualidades hasta" elige el mes hasta el que quiere dejar pagado.',
          'Revisa la tabla: el pago se aplica del cobro más antiguo al más nuevo y, si no alcanza para el último, ese queda con abono. Lo que sobra después de saldar todo paga las mensualidades siguientes («por adelantado»).',
          'Completa fecha, medio y, si quieres, nota, cuenta y N° de operación, y confirma con "Registrar pago en N cobros". Si incluye mensualidades por adelantado, se te pide confirmarlo.',
        ],
        tip: 'Cada cobro queda con su propio pago y su comprobante; a la persona le llega un solo correo con todos los comprobantes juntos en un PDF. Se puede adelantar hasta 24 meses, y solo a personas activas con su mensualidad activa.',
      },
      {
        id: 'comprobante-pago-socios',
        title: 'Generar el comprobante de un pago',
        permission: 'memberbilling:read',
        steps: [
          'En la ficha de la persona, en «Pagos registrados», haz clic en "Comprobante": se abre un PDF numerado (N° 000001, correlativo por empresa) con quién pagó, el concepto, el medio, la fecha y el saldo que queda del cobro.',
          'Al registrar un pago, si la persona tiene correo, el comprobante le llega solo por correo con el PDF adjunto. Si no tenía correo o el envío falló, el pago queda registrado igual y "Enviar" lo reenvía.',
        ],
        tip: 'El comprobante no es un documento tributario (no es boleta ni factura): acredita que recibiste el pago. Los pagos importados desde Excel se numeran la primera vez que alguien pide su comprobante.',
      },
      {
        id: 'recordatorios-socios',
        title: 'Recordatorios y estado de cuenta',
        permission: 'memberbilling:write',
        steps: [
          'En "Recordatorios" defines desde cuántos días antes avisar, si avisar el día del vencimiento, cada cuántos días repetir el aviso de atraso y cuántas veces como máximo.',
          'En "Cómo pagar" escribes los datos de transferencia: van al pie de cada correo.',
          'Una vez al día el sistema envía un solo correo por persona con lo que le toca; cada aviso sale una sola vez.',
          'En la ficha, "Enviar estado de cuenta" manda al instante todo lo que la persona tiene pendiente.',
        ],
      },
      {
        id: 'reportes-socios',
        title: 'Reportes mensuales y Excel',
        permission: 'memberbilling:read',
        steps: [
          'En Socios y Cobros haz clic en "Reportes". Se abre el reporte del mes en curso; elige otro mes en el selector de arriba.',
          'Arriba ves lo emitido (lo que vence en el mes), lo cobrado (pagos con fecha en el mes), la tasa de cobranza (cuánto de lo ya vencido está pagado) y lo vencido al corte con la cantidad de personas morosas. Si hay grupos, elige uno en el selector o mira la tabla «Por grupo».',
          'Más abajo: el gráfico de los últimos 12 meses (con su tabla en "Ver la tabla de los 12 meses"), la antigüedad de la deuda por tramos de atraso, lo cobrado por medio de pago, lo que viene en los próximos 3 meses, el detalle por concepto y la lista de morosos con enlace a su ficha.',
          '"Descargar Excel" baja el mismo reporte con las hojas Resumen, Morosos, Deuda vencida, Cobros del mes, Pagos del mes y Personas. Cada descarga queda en la bitácora.',
          'Un mes ya cerrado se calcula a su último día: un pago registrado después, con fecha posterior, no cambia el reporte de ese mes.',
        ],
        tip: 'El día 1 de cada mes llega por correo el informe del mes anterior, con el Excel adjunto, a quienes pueden ver Socios y Cobros. Se apaga en "Recordatorios" → "Enviar el informe mensual al equipo".',
      },
    ],
  },
  {
    id: 'honorarios',
    key: 'hasFeeDocuments',
    permission: 'fees:read',
    chapter: 'Finanzas',
    title: 'Boletas de honorarios',
    summary: 'Registro de las boletas de honorarios de personas que trabajan contigo de forma independiente, con la retención de 2ª categoría calculada sola.',
    route: '/dashboard/fees',
    topics: [
      {
        id: 'registrar-boleta',
        title: 'Registrar una boleta de honorarios',
        permission: 'fees:write',
        steps: [
          'Ve a Finanzas → Boletas de Honorarios y haz clic en "Registrar Boleta de Honorarios".',
          'Busca al prestador (debe estar marcado como proveedor), escribe el folio de la boleta, la fecha, el monto bruto y la descripción del servicio. Opcional: asóciala a un proyecto.',
          'El sistema calcula la retención y el líquido a pagar con la tasa configurada en tu empresa.',
          'Cuando le pagues, usa "Marcar como pagada".',
        ],
      },
    ],
  },
];
