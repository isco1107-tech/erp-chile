import type { BusinessFlow, FlowStage } from './process-flows';

/**
 * Los flujos del negocio como diagramas de proceso BPMN 2.0 al estilo Bizagi
 * Modeler (regla `.claude/rules/documentos-y-diagramas.md`). Puro y sin E/S:
 * arma el modelo —pool, carriles por área, eventos, actividades «verbo +
 * objeto», compuertas con pregunta y respuestas— con sus coordenadas, y de ese
 * MISMO modelo salen el dibujo de la pantalla y el archivo `.bpmn` (BPMN 2.0
 * XML con BPMNDI) que se abre editable en Bizagi, Camunda o bpmn.io.
 *
 * Cada actividad es un documento real de Aether (cotización, venta, cobro,
 * orden de compra, recepción, factura de proveedor, pago, oportunidad del
 * CRM) y sus cifras son las de `process-flows.ts`: aquí no se calcula nada.
 * Una actividad cuya etapa no existe en el flujo (sin cotizaciones, sin
 * órdenes de compra) no se dibuja.
 */

/** Paleta de la casa al estilo Bizagi; la pantalla usa los mismos valores como tokens `--bpmn-*` de globals.css. */
export const BPMN_PALETTE = {
  start: { fill: '#E6FF97', stroke: '#62A716' },
  end: { fill: '#EEAAAA', stroke: '#A50000' },
  task: { fill: '#ECEFFF', stroke: '#03689A' },
  gateway: { fill: '#FFF7C2', stroke: '#B38F00' },
  pool: { fill: '#FFFFFF', stroke: '#4A4A4A' },
} as const;

export type BpmnNodeKind = 'start' | 'task' | 'gateway' | 'end';
/** Actividad de usuario: una persona la hace en una pantalla de Aether. */
export type BpmnTaskType = 'user';

export interface BpmnPoint {
  x: number;
  y: number;
}

export interface BpmnBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BpmnLane extends BpmnBounds {
  id: string;
  name: string;
}

export interface BpmnNode extends BpmnBounds {
  id: string;
  kind: BpmnNodeKind;
  name: string;
  laneId: string;
  taskType?: BpmnTaskType;
  /** Etapa de `process-flows` cuyas cifras van bajo el elemento. */
  stage: FlowStage | null;
  /** Nota del modelo: va como documentación del elemento en el `.bpmn` y como nota bajo el diagrama. */
  note?: string;
}

export interface BpmnEdge {
  id: string;
  sourceId: string;
  targetId: string;
  /** Respuesta de la compuerta («Sí» / «No»). */
  name?: string;
  waypoints: BpmnPoint[];
  /** Punto de anclaje (izquierda, línea base) del nombre del conector. */
  labelAt?: BpmnPoint;
}

export interface BpmnDiagram {
  flowKey: BusinessFlow['key'];
  processName: string;
  width: number;
  height: number;
  pool: BpmnBounds;
  lanes: BpmnLane[];
  nodes: BpmnNode[];
  edges: BpmnEdge[];
}

// ── Plantillas por flujo ───────────────────────────────────────────────────

interface StepSpec {
  id: string;
  kind: BpmnNodeKind;
  name: string;
  lane: string;
  stageKey?: string;
  /** Se dibuja solo si su etapa existe en el flujo. */
  optional?: boolean;
  note?: string;
  /** Compuerta con repetición: «Sí» vuelve a esta actividad, «No» sigue. */
  loopBackTo?: string;
  /** Compuerta de decisión: «Sí» sigue, «No» va a este fin (en la fila de abajo). */
  alternativeTo?: string;
  /** Fila de abajo, alineada con el elemento anterior (fin alternativo). */
  lowerRow?: boolean;
}

interface FlowTemplate {
  lanes: Array<{ id: string; name: string }>;
  steps: StepSpec[];
}

const TEMPLATES: Record<BusinessFlow['key'], FlowTemplate> = {
  'order-to-cash': {
    lanes: [
      { id: 'Carril_Ventas', name: 'Ventas y caja' },
      { id: 'Carril_Cobranza', name: 'Cobranza' },
    ],
    steps: [
      { id: 'Inicio', kind: 'start', name: 'Cliente quiere comprar', lane: 'Carril_Ventas' },
      { id: 'Tarea_Cotizar', kind: 'task', name: 'Emitir cotización', lane: 'Carril_Ventas', stageKey: 'quotes', optional: true },
      {
        id: 'Tarea_Vender',
        kind: 'task',
        name: 'Emitir venta',
        lane: 'Carril_Ventas',
        stageKey: 'invoiced',
        note: 'Facturas, boletas (también las de caja) y notas de débito emitidas.',
      },
      {
        id: 'Tarea_Cobrar',
        kind: 'task',
        name: 'Registrar cobro',
        lane: 'Carril_Cobranza',
        stageKey: 'collecting',
        note: 'En una venta al contado (caja o boleta pagada) el cobro queda registrado con la venta; a crédito, en Tesorería → Cobranza.',
      },
      { id: 'Compuerta_Saldo', kind: 'gateway', name: '¿Queda saldo por cobrar?', lane: 'Carril_Cobranza', loopBackTo: 'Tarea_Cobrar' },
      { id: 'Fin_Cobrada', kind: 'end', name: 'Venta cobrada 100%', lane: 'Carril_Cobranza', stageKey: 'collected' },
    ],
  },
  'procure-to-pay': {
    lanes: [
      { id: 'Carril_Compras', name: 'Compras' },
      { id: 'Carril_Bodega', name: 'Bodega' },
      { id: 'Carril_Tesoreria', name: 'Tesorería' },
    ],
    steps: [
      { id: 'Inicio', kind: 'start', name: 'Hace falta comprar', lane: 'Carril_Compras' },
      { id: 'Tarea_Ordenar', kind: 'task', name: 'Emitir orden de compra', lane: 'Carril_Compras', stageKey: 'orders', optional: true },
      { id: 'Tarea_Recibir', kind: 'task', name: 'Recibir mercadería', lane: 'Carril_Bodega', stageKey: 'received', optional: true },
      { id: 'Tarea_Facturar', kind: 'task', name: 'Registrar factura de proveedor', lane: 'Carril_Compras', stageKey: 'invoiced' },
      { id: 'Tarea_Pagar', kind: 'task', name: 'Pagar factura', lane: 'Carril_Tesoreria' },
      { id: 'Compuerta_Saldo', kind: 'gateway', name: '¿Queda saldo por pagar?', lane: 'Carril_Tesoreria', loopBackTo: 'Tarea_Pagar' },
      { id: 'Fin_Pagada', kind: 'end', name: 'Factura pagada 100%', lane: 'Carril_Tesoreria', stageKey: 'paid' },
    ],
  },
  'lead-to-deal': {
    lanes: [{ id: 'Carril_Ventas', name: 'Ventas (CRM)' }],
    steps: [
      { id: 'Inicio', kind: 'start', name: 'Aparece un posible cliente', lane: 'Carril_Ventas' },
      { id: 'Tarea_Prospecto', kind: 'task', name: 'Registrar prospecto', lane: 'Carril_Ventas', stageKey: 'LEAD' },
      { id: 'Tarea_Calificar', kind: 'task', name: 'Calificar prospecto', lane: 'Carril_Ventas', stageKey: 'QUALIFIED' },
      { id: 'Tarea_Proponer', kind: 'task', name: 'Enviar propuesta', lane: 'Carril_Ventas', stageKey: 'PROPOSAL' },
      { id: 'Tarea_Negociar', kind: 'task', name: 'Negociar condiciones', lane: 'Carril_Ventas', stageKey: 'NEGOTIATION' },
      { id: 'Compuerta_Acepta', kind: 'gateway', name: '¿El cliente acepta?', lane: 'Carril_Ventas', alternativeTo: 'Fin_Perdido' },
      { id: 'Fin_Ganado', kind: 'end', name: 'Negocio ganado', lane: 'Carril_Ventas', stageKey: 'WON' },
      {
        id: 'Fin_Perdido',
        kind: 'end',
        name: 'Negocio perdido',
        lane: 'Carril_Ventas',
        lowerRow: true,
        note: 'Una oportunidad puede marcarse perdida en cualquier etapa; el embudo la cuenta solo como prospecto.',
      },
    ],
  },
};

// ── Medidas (px de pantalla = unidades del BPMNDI) ─────────────────────────

const SIZE: Record<BpmnNodeKind, { width: number; height: number }> = {
  start: { width: 36, height: 36 },
  end: { width: 36, height: 36 },
  task: { width: 128, height: 64 },
  gateway: { width: 50, height: 50 },
};
const MARGIN = 8;
const POOL_HEADER = 30;
const LANE_HEADER = 30;
const CONTENT_PAD = 28;
const GAP = 64;
const RIGHT_PAD = 56;
/** Centro vertical de la fila principal y de la de abajo, desde el borde superior del carril. */
const ROW_Y = [64, 200] as const;
const LANE_HEIGHT = 170;
const LANE_HEIGHT_TWO_ROWS = 250;
/** Altura del tramo horizontal de una repetición, desde el borde superior del carril. */
const LOOP_Y = 16;

/** Ancho de la cabecera del pool y de cada carril (donde va su nombre vertical), para dibujarlas. */
export const BPMN_HEADERS = { pool: POOL_HEADER, lane: LANE_HEADER } as const;

export const BPMN_TEXT = {
  /** Caracteres por línea dentro de una actividad y bajo un evento o compuerta. */
  taskLineChars: 18,
  labelLineChars: 16,
  lineHeight: 13,
} as const;

/** Parte un texto en líneas de hasta `max` caracteres sin cortar palabras. */
export function wrapLabel(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > max) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function centerX(node: BpmnBounds): number {
  return node.x + node.width / 2;
}

function centerY(node: BpmnBounds): number {
  return node.y + node.height / 2;
}

/** Conector ortogonal de izquierda a derecha: recto en el mismo carril, en escalón entre carriles. */
function forwardWaypoints(from: BpmnNode, to: BpmnNode): BpmnPoint[] {
  const start = { x: from.x + from.width, y: centerY(from) };
  const end = { x: to.x, y: centerY(to) };
  if (start.y === end.y) return [start, end];
  const middle = Math.round((start.x + end.x) / 2);
  return [start, { x: middle, y: start.y }, { x: middle, y: end.y }, end];
}

export function buildFlowBpmn(flow: BusinessFlow): BpmnDiagram {
  const template = TEMPLATES[flow.key];
  const stageByKey = new Map(flow.stages.map((stage) => [stage.key, stage]));
  const steps = template.steps.filter((step) => !step.optional || (step.stageKey !== undefined && stageByKey.has(step.stageKey)));

  // Carriles: solo los que tienen algún elemento, en el orden de la plantilla.
  const usedLanes = template.lanes.filter((lane) => steps.some((step) => step.lane === lane.id));
  const laneX = MARGIN + POOL_HEADER;
  let laneTop = MARGIN;
  const laneTops = new Map<string, number>();
  const laneHeights = new Map<string, number>();
  for (const lane of usedLanes) {
    const height = steps.some((step) => step.lane === lane.id && step.lowerRow) ? LANE_HEIGHT_TWO_ROWS : LANE_HEIGHT;
    laneTops.set(lane.id, laneTop);
    laneHeights.set(lane.id, height);
    laneTop += height;
  }

  // Elementos: de izquierda a derecha; un fin alternativo va debajo del anterior.
  const nodes: BpmnNode[] = [];
  let cursor = laneX + LANE_HEADER + CONTENT_PAD;
  for (const step of steps) {
    const size = SIZE[step.kind];
    const top = laneTops.get(step.lane)!;
    const previous = nodes[nodes.length - 1];
    const cx = step.lowerRow && previous ? centerX(previous) : cursor + size.width / 2;
    const cy = top + ROW_Y[step.lowerRow ? 1 : 0];
    nodes.push({
      id: step.id,
      kind: step.kind,
      name: step.name,
      laneId: step.lane,
      taskType: step.kind === 'task' ? 'user' : undefined,
      stage: step.stageKey ? (stageByKey.get(step.stageKey) ?? null) : null,
      note: step.note,
      x: Math.round(cx - size.width / 2),
      y: Math.round(cy - size.height / 2),
      width: size.width,
      height: size.height,
    });
    if (!step.lowerRow) cursor += size.width + GAP;
  }

  // Conectores.
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges: BpmnEdge[] = [];
  const mainPath = steps.filter((step) => !step.lowerRow);
  for (let i = 0; i < mainPath.length - 1; i += 1) {
    const step = mainPath[i]!;
    const from = byId.get(step.id)!;
    const to = byId.get(mainPath[i + 1]!.id)!;
    const isGateway = step.kind === 'gateway';
    const name = isGateway ? (step.loopBackTo ? 'No' : 'Sí') : undefined;
    edges.push({
      id: `Flujo_${from.id}_${to.id}`,
      sourceId: from.id,
      targetId: to.id,
      name,
      waypoints: forwardWaypoints(from, to),
      labelAt: name ? { x: from.x + from.width + 8, y: centerY(from) - 6 } : undefined,
    });
  }
  for (const step of steps) {
    if (step.kind !== 'gateway') continue;
    const gateway = byId.get(step.id)!;
    const gx = centerX(gateway);
    if (step.loopBackTo) {
      const target = byId.get(step.loopBackTo)!;
      const loopY = laneTops.get(step.lane)! + LOOP_Y;
      edges.push({
        id: `Flujo_${gateway.id}_${target.id}`,
        sourceId: gateway.id,
        targetId: target.id,
        name: 'Sí',
        waypoints: [
          { x: gx, y: gateway.y },
          { x: gx, y: loopY },
          { x: centerX(target), y: loopY },
          { x: centerX(target), y: target.y },
        ],
        labelAt: { x: gx - 20, y: gateway.y - 8 },
      });
    }
    if (step.alternativeTo) {
      const target = byId.get(step.alternativeTo)!;
      edges.push({
        id: `Flujo_${gateway.id}_${target.id}`,
        sourceId: gateway.id,
        targetId: target.id,
        name: 'No',
        waypoints: [
          { x: gx, y: gateway.y + gateway.height },
          { x: gx, y: centerY(target) },
          { x: target.x, y: centerY(target) },
        ],
        labelAt: { x: gx - 22, y: gateway.y + gateway.height + 16 },
      });
    }
  }

  const contentRight = Math.max(...nodes.map((node) => node.x + node.width)) + RIGHT_PAD;
  const pool = { x: MARGIN, y: MARGIN, width: contentRight - MARGIN, height: laneTop - MARGIN };
  const lanes: BpmnLane[] = usedLanes.map((lane) => ({
    id: lane.id,
    name: lane.name,
    x: laneX,
    y: laneTops.get(lane.id)!,
    width: pool.x + pool.width - laneX,
    height: laneHeights.get(lane.id)!,
  }));

  return {
    flowKey: flow.key,
    processName: flow.title,
    width: pool.x + pool.width + MARGIN,
    height: pool.y + pool.height + MARGIN,
    pool,
    lanes,
    nodes,
    edges,
  };
}

// ── BPMN 2.0 XML (con BPMNDI y colores) ────────────────────────────────────

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const ELEMENT: Record<BpmnNodeKind, string> = {
  start: 'bpmn:startEvent',
  end: 'bpmn:endEvent',
  task: 'bpmn:userTask',
  gateway: 'bpmn:exclusiveGateway',
};

function colorAttrs(kind: keyof typeof BPMN_PALETTE): string {
  const { fill, stroke } = BPMN_PALETTE[kind];
  return `bioc:stroke="${stroke}" bioc:fill="${fill}" color:border-color="${stroke}" color:background-color="${fill}"`;
}

function boundsXml(bounds: BpmnBounds): string {
  return `<dc:Bounds x="${Math.round(bounds.x)}" y="${Math.round(bounds.y)}" width="${Math.round(bounds.width)}" height="${Math.round(bounds.height)}" />`;
}

/** Caja del nombre de un evento o compuerta, como la deja Bizagi: bajo el evento, arriba a la derecha de la compuerta. */
export function nodeLabelBounds(node: BpmnNode): BpmnBounds | null {
  if (node.kind === 'task') return null;
  const lines = wrapLabel(node.name, BPMN_TEXT.labelLineChars).length;
  const height = lines * BPMN_TEXT.lineHeight + 2;
  if (node.kind === 'gateway') {
    return { x: centerX(node) + 10, y: node.y - 6 - height, width: 110, height };
  }
  return { x: centerX(node) - 55, y: node.y + node.height + 4, width: 110, height };
}

export interface BpmnXmlOptions {
  /** Texto adicional de la documentación de cada elemento (p. ej. sus cifras del período). */
  describe?: (node: BpmnNode) => string | null;
}

/** El diagrama como BPMN 2.0 XML con BPMNDI: se abre con su diseño y colores en Bizagi Modeler, Camunda Modeler o bpmn.io. */
export function flowBpmnXml(diagram: BpmnDiagram, options: BpmnXmlOptions = {}): string {
  const processId = `Proceso_${diagram.flowKey.replace(/-/g, '_')}`;
  const participantId = `Pool_${diagram.flowKey.replace(/-/g, '_')}`;
  const name = escapeXml(diagram.processName);
  const incoming = (id: string) => diagram.edges.filter((edge) => edge.targetId === id).map((edge) => `<bpmn:incoming>${edge.id}</bpmn:incoming>`);
  const outgoing = (id: string) => diagram.edges.filter((edge) => edge.sourceId === id).map((edge) => `<bpmn:outgoing>${edge.id}</bpmn:outgoing>`);

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:bioc="http://bpmn.io/schema/bpmn/biocolor/1.0" xmlns:color="http://www.omg.org/spec/BPMN/non-normative/color/1.0" id="Definiciones" targetNamespace="https://aether.cl/procesos" exporter="Aether ERP" exporterVersion="1.0">',
    `  <bpmn:collaboration id="Colaboracion">`,
    `    <bpmn:participant id="${participantId}" name="${name}" processRef="${processId}" />`,
    `  </bpmn:collaboration>`,
    `  <bpmn:process id="${processId}" name="${name}" isExecutable="false">`,
    `    <bpmn:laneSet id="Carriles">`,
  ];
  for (const lane of diagram.lanes) {
    lines.push(`      <bpmn:lane id="${lane.id}" name="${escapeXml(lane.name)}">`);
    for (const node of diagram.nodes.filter((n) => n.laneId === lane.id)) lines.push(`        <bpmn:flowNodeRef>${node.id}</bpmn:flowNodeRef>`);
    lines.push('      </bpmn:lane>');
  }
  lines.push('    </bpmn:laneSet>');
  for (const node of diagram.nodes) {
    const documentation = [node.note, options.describe?.(node)].filter((text): text is string => Boolean(text)).join('\n');
    lines.push(`    <${ELEMENT[node.kind]} id="${node.id}" name="${escapeXml(node.name)}">`);
    if (documentation) lines.push(`      <bpmn:documentation>${escapeXml(documentation)}</bpmn:documentation>`);
    for (const ref of [...incoming(node.id), ...outgoing(node.id)]) lines.push(`      ${ref}`);
    lines.push(`    </${ELEMENT[node.kind]}>`);
  }
  for (const edge of diagram.edges) {
    const edgeName = edge.name ? ` name="${escapeXml(edge.name)}"` : '';
    lines.push(`    <bpmn:sequenceFlow id="${edge.id}"${edgeName} sourceRef="${edge.sourceId}" targetRef="${edge.targetId}" />`);
  }
  lines.push('  </bpmn:process>');

  lines.push(`  <bpmndi:BPMNDiagram id="Diagrama" name="${name}">`, `    <bpmndi:BPMNPlane id="Plano" bpmnElement="Colaboracion">`);
  lines.push(`      <bpmndi:BPMNShape id="${participantId}_di" bpmnElement="${participantId}" isHorizontal="true" ${colorAttrs('pool')}>${boundsXml(diagram.pool)}</bpmndi:BPMNShape>`);
  for (const lane of diagram.lanes) {
    lines.push(`      <bpmndi:BPMNShape id="${lane.id}_di" bpmnElement="${lane.id}" isHorizontal="true" ${colorAttrs('pool')}>${boundsXml(lane)}</bpmndi:BPMNShape>`);
  }
  for (const node of diagram.nodes) {
    const label = nodeLabelBounds(node);
    const marker = node.kind === 'gateway' ? ' isMarkerVisible="true"' : '';
    lines.push(
      `      <bpmndi:BPMNShape id="${node.id}_di" bpmnElement="${node.id}"${marker} ${colorAttrs(node.kind)}>${boundsXml(node)}${
        label ? `<bpmndi:BPMNLabel>${boundsXml(label)}</bpmndi:BPMNLabel>` : ''
      }</bpmndi:BPMNShape>`
    );
  }
  for (const edge of diagram.edges) {
    const points = edge.waypoints.map((point) => `<di:waypoint x="${Math.round(point.x)}" y="${Math.round(point.y)}" />`).join('');
    const label =
      edge.name && edge.labelAt
        ? `<bpmndi:BPMNLabel>${boundsXml({ x: edge.labelAt.x, y: edge.labelAt.y - 11, width: edge.name.length * 8 + 4, height: 14 })}</bpmndi:BPMNLabel>`
        : '';
    lines.push(`      <bpmndi:BPMNEdge id="${edge.id}_di" bpmnElement="${edge.id}">${points}${label}</bpmndi:BPMNEdge>`);
  }
  lines.push('    </bpmndi:BPMNPlane>', '  </bpmndi:BPMNDiagram>', '</bpmn:definitions>', '');
  return lines.join('\n');
}
