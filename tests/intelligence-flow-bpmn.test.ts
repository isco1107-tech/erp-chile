import { readFileSync } from 'fs';
import path from 'path';
import { DOMParser } from '@xmldom/xmldom';
import { BPMN_PALETTE, buildFlowBpmn, flowBpmnXml, wrapLabel, type BpmnDiagram } from '@/lib/intelligence/flow-bpmn';
import { leadToDeal, orderToCash, procureToPay } from '@/lib/intelligence/process-flows';

/**
 * Los flujos del negocio en BPMN 2.0 al estilo Bizagi
 * (`.claude/rules/documentos-y-diagramas.md`): el modelo respeta la notación
 * y el `.bpmn` que se descarga es el mismo dibujo, con su diseño.
 */

const DAY = 24 * 60 * 60 * 1000;
const d = (iso: string) => new Date(iso);

const o2c = orderToCash({
  quotes: [{ issueDate: d('2026-05-20'), totalAmount: 1000 }],
  invoices: [{ issueDate: d('2026-06-01'), dueDate: d('2026-07-01'), totalAmount: 1000, paidAmount: 1000, fullyPaidAt: new Date(d('2026-06-01').getTime() + 10 * DAY) }],
});
const o2cWithoutQuotes = orderToCash({ quotes: [], invoices: [{ issueDate: d('2026-06-01'), dueDate: null, totalAmount: 500, paidAmount: 0, fullyPaidAt: null }] });
const p2p = procureToPay({
  orders: [{ issueDate: d('2026-06-01'), totalAmount: 100, firstReceiptAt: d('2026-06-03'), cancelled: false }],
  invoices: [{ issueDate: d('2026-06-04'), totalAmount: 100, paidAmount: 100, fullyPaidAt: d('2026-06-20'), fromOrder: true, mismatched: false, pendingApproval: false }],
});
const p2pWithoutOrders = procureToPay({
  orders: [],
  invoices: [{ issueDate: d('2026-06-04'), totalAmount: 100, paidAmount: 0, fullyPaidAt: null, fromOrder: false, mismatched: false, pendingApproval: false }],
});
const l2d = leadToDeal({ opportunities: [{ stage: 'WON', amount: 100, createdAt: d('2026-01-01'), closedAt: d('2026-02-01') }] });

const ALL = [o2c, o2cWithoutQuotes, p2p, p2pWithoutOrders, l2d].map((flow) => ({ flow, diagram: buildFlowBpmn(flow) }));

function names(diagram: BpmnDiagram) {
  return diagram.nodes.map((node) => node.name);
}

function inside(inner: { x: number; y: number; width: number; height: number }, outer: { x: number; y: number; width: number; height: number }) {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}

describe('modelo BPMN de los flujos', () => {
  it('de la cotización al cobro: carriles, actividades y compuerta con repetición', () => {
    const diagram = buildFlowBpmn(o2c);
    expect(diagram.lanes.map((lane) => lane.name)).toEqual(['Ventas y caja', 'Cobranza']);
    expect(names(diagram)).toEqual(['Cliente quiere comprar', 'Emitir cotización', 'Emitir venta', 'Registrar cobro', '¿Queda saldo por cobrar?', 'Venta cobrada 100%']);
    const loop = diagram.edges.find((edge) => edge.sourceId === 'Compuerta_Saldo' && edge.targetId === 'Tarea_Cobrar');
    expect(loop?.name).toBe('Sí');
    expect(diagram.edges.find((edge) => edge.sourceId === 'Compuerta_Saldo' && edge.targetId === 'Fin_Cobrada')?.name).toBe('No');
    expect(diagram.nodes.find((node) => node.id === 'Fin_Cobrada')?.stage?.key).toBe('collected');
  });

  it('sin cotizaciones ni órdenes de compra no dibuja esas actividades (ni el carril de Bodega)', () => {
    expect(names(buildFlowBpmn(o2cWithoutQuotes))).not.toContain('Emitir cotización');
    const diagram = buildFlowBpmn(p2pWithoutOrders);
    expect(names(diagram)).toEqual(['Hace falta comprar', 'Registrar factura de proveedor', 'Pagar factura', '¿Queda saldo por pagar?', 'Factura pagada 100%']);
    expect(diagram.lanes.map((lane) => lane.name)).toEqual(['Compras', 'Tesorería']);
    expect(buildFlowBpmn(p2p).lanes.map((lane) => lane.name)).toEqual(['Compras', 'Bodega', 'Tesorería']);
  });

  it('del prospecto al negocio: decisión con dos fines', () => {
    const diagram = buildFlowBpmn(l2d);
    const ends = diagram.nodes.filter((node) => node.kind === 'end').map((node) => node.name);
    expect(ends).toEqual(['Negocio ganado', 'Negocio perdido']);
    expect(diagram.edges.find((edge) => edge.targetId === 'Fin_Ganado')?.name).toBe('Sí');
    expect(diagram.edges.find((edge) => edge.targetId === 'Fin_Perdido')?.name).toBe('No');
  });

  it.each(ALL.map(({ flow, diagram }) => [flow.title + ` (${diagram.nodes.length} elementos)`, diagram] as const))(
    'respeta la notación: %s',
    (_title, diagram) => {
      const starts = diagram.nodes.filter((node) => node.kind === 'start');
      expect(starts).toHaveLength(1);
      for (const node of diagram.nodes) {
        const inEdges = diagram.edges.filter((edge) => edge.targetId === node.id);
        const outEdges = diagram.edges.filter((edge) => edge.sourceId === node.id);
        // Todo elemento se alcanza y todo camino termina en un evento de fin.
        if (node.kind !== 'start') expect(inEdges.length).toBeGreaterThan(0);
        if (node.kind !== 'end') expect(outEdges.length).toBeGreaterThan(0);
        if (node.kind === 'end') expect(outEdges).toHaveLength(0);
        // Actividades «verbo en infinitivo + objeto»; compuertas como pregunta con salidas Sí / No.
        if (node.kind === 'task') expect(node.name).toMatch(/^[A-ZÁÉÍÓÚ][a-záéíóúñ]+(ar|er|ir) \S/);
        if (node.kind === 'gateway') {
          expect(node.name).toMatch(/^¿.+\?$/);
          expect(outEdges.map((edge) => edge.name).sort()).toEqual(['No', 'Sí']);
        }
        // Cada elemento dentro de su carril, y los carriles dentro del pool.
        const lane = diagram.lanes.find((candidate) => candidate.id === node.laneId)!;
        expect(inside(node, lane)).toBe(true);
      }
      for (const lane of diagram.lanes) expect(inside(lane, diagram.pool)).toBe(true);
      // Elementos sin encimarse.
      for (const [i, a] of diagram.nodes.entries()) {
        for (const b of diagram.nodes.slice(i + 1)) {
          const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
          expect(overlap).toBe(false);
        }
      }
      // Conectores ortogonales, de borde a borde.
      for (const edge of diagram.edges) {
        for (let k = 1; k < edge.waypoints.length; k += 1) {
          const [p, q] = [edge.waypoints[k - 1]!, edge.waypoints[k]!];
          expect(p.x === q.x || p.y === q.y).toBe(true);
        }
      }
    }
  );
});

describe('archivo .bpmn', () => {
  it.each(ALL.map(({ flow, diagram }) => [flow.title, diagram] as const))('es BPMN 2.0 XML válido con su diseño: %s', (_title, diagram) => {
    const xml = flowBpmnXml(diagram, { describe: (node) => (node.stage ? `${node.stage.label}: ${node.stage.count}` : null) });
    const errors: string[] = [];
    const doc = new DOMParser({ onError: (_level, message) => errors.push(String(message)) }).parseFromString(xml, 'text/xml');
    expect(errors).toEqual([]);
    const BPMN = 'http://www.omg.org/spec/BPMN/20100524/MODEL';
    const BPMNDI = 'http://www.omg.org/spec/BPMN/20100524/DI';
    const ids = new Set<string>();
    for (const el of Array.from(doc.getElementsByTagName('*'))) {
      const id = el.getAttribute('id');
      if (id) {
        expect(ids.has(id)).toBe(false);
        ids.add(id);
      }
    }
    // Toda figura y conector del modelo tiene su forma en el BPMNDI, y toda referencia existe.
    const shapes = Array.from(doc.getElementsByTagNameNS(BPMNDI, 'BPMNShape')).map((el) => el.getAttribute('bpmnElement'));
    const edges = Array.from(doc.getElementsByTagNameNS(BPMNDI, 'BPMNEdge')).map((el) => el.getAttribute('bpmnElement'));
    for (const node of diagram.nodes) expect(shapes).toContain(node.id);
    for (const lane of diagram.lanes) expect(shapes).toContain(lane.id);
    for (const edge of diagram.edges) expect(edges).toContain(edge.id);
    for (const flow of Array.from(doc.getElementsByTagNameNS(BPMN, 'sequenceFlow'))) {
      expect(ids.has(flow.getAttribute('sourceRef')!)).toBe(true);
      expect(ids.has(flow.getAttribute('targetRef')!)).toBe(true);
    }
    expect(doc.getElementsByTagNameNS(BPMN, 'userTask').length).toBe(diagram.nodes.filter((node) => node.kind === 'task').length);
    expect(xml).toContain(`bioc:fill="${BPMN_PALETTE.start.fill}"`);
  });

  it('escapa el texto y lleva la documentación de cada elemento', () => {
    const diagram = buildFlowBpmn(o2c);
    const xml = flowBpmnXml({ ...diagram, processName: 'Ventas <B&B>' }, { describe: () => 'Cifras "reales"' });
    expect(xml).toContain('name="Ventas &lt;B&amp;B&gt;"');
    expect(xml).toContain('Cifras &quot;reales&quot;');
    expect(xml).toContain('el cobro queda registrado con la venta');
  });
});

describe('utilidades', () => {
  it('parte el texto sin cortar palabras', () => {
    expect(wrapLabel('Registrar factura de proveedor', 18)).toEqual(['Registrar factura', 'de proveedor']);
    expect(wrapLabel('Pagar', 18)).toEqual(['Pagar']);
  });

  it('la pantalla usa la misma paleta que el archivo (tokens --bpmn-* de globals.css)', () => {
    const css = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8').toLowerCase();
    for (const [kind, colors] of Object.entries(BPMN_PALETTE)) {
      expect(css).toContain(`--bpmn-${kind}: ${colors.fill.toLowerCase()};`);
      expect(css).toContain(`--bpmn-${kind}-line: ${colors.stroke.toLowerCase()};`);
    }
  });
});
