'use client';

import { useId } from 'react';
import { formatPct } from '@/lib/intelligence/format';
import { BPMN_HEADERS, BPMN_TEXT, nodeLabelBounds, wrapLabel, type BpmnDiagram, type BpmnNode } from '@/lib/intelligence/flow-bpmn';
import { cn } from '@/lib/utils';

/**
 * Dibuja un flujo del negocio en BPMN 2.0 al estilo Bizagi Modeler: pool con
 * carriles por área, eventos de inicio (verde) y fin (rojo), actividades de
 * usuario (azul) y compuertas exclusivas (amarillo), con conectores
 * ortogonales. Las coordenadas salen de `buildFlowBpmn`, las mismas del
 * `.bpmn` que se descarga. Bajo cada elemento con datos van sus cifras.
 */

const SHAPE_CLASS: Record<BpmnNode['kind'], string> = {
  start: 'fill-bpmn-start stroke-bpmn-start-line',
  end: 'fill-bpmn-end stroke-bpmn-end-line',
  task: 'fill-bpmn-task stroke-bpmn-task-line',
  gateway: 'fill-bpmn-gateway stroke-bpmn-gateway-line',
};

function Lines({ lines, x, y, anchor = 'middle', className }: { lines: string[]; x: number; y: number; anchor?: 'start' | 'middle'; className?: string }) {
  return (
    <text x={x} y={y} textAnchor={anchor} className={className}>
      {lines.map((line, index) => (
        <tspan key={index} x={x} dy={index === 0 ? 0 : BPMN_TEXT.lineHeight}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function NodeShape({ node }: { node: BpmnNode }) {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  if (node.kind === 'start' || node.kind === 'end') {
    return <circle cx={cx} cy={cy} r={node.width / 2} strokeWidth={node.kind === 'end' ? 4 : 2} className={SHAPE_CLASS[node.kind]} />;
  }
  if (node.kind === 'gateway') {
    const half = node.width / 2;
    const arm = half * 0.36;
    return (
      <g>
        <polygon points={`${cx},${node.y} ${node.x + node.width},${cy} ${cx},${node.y + node.height} ${node.x},${cy}`} strokeWidth={2} className={SHAPE_CLASS.gateway} />
        <path d={`M${cx - arm},${cy - arm} L${cx + arm},${cy + arm} M${cx + arm},${cy - arm} L${cx - arm},${cy + arm}`} strokeWidth={4} strokeLinecap="round" className="stroke-bpmn-gateway-line" />
      </g>
    );
  }
  const lines = wrapLabel(node.name, BPMN_TEXT.taskLineChars);
  return (
    <g>
      <rect x={node.x} y={node.y} width={node.width} height={node.height} rx={10} strokeWidth={2} className={SHAPE_CLASS.task} />
      {/* Marcador de actividad de usuario (persona), como en Bizagi. */}
      <g className="fill-bpmn-pool stroke-bpmn-task-line" strokeWidth={1.2}>
        <path d={`M${node.x + 7},${node.y + 21} q0,-7 7,-7 q7,0 7,7 z`} />
        <circle cx={node.x + 14} cy={node.y + 10} r={3.6} />
      </g>
      <Lines lines={lines} x={cx} y={cy + 6 - ((lines.length - 1) * BPMN_TEXT.lineHeight) / 2} className="fill-bpmn-ink text-[12px]" />
    </g>
  );
}

export function BpmnFlowCanvas({ diagram, formatAmount, className }: { diagram: BpmnDiagram; formatAmount: (amount: number) => string; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const arrowId = `${uid}-flecha`;
  const titleId = `${uid}-titulo`;
  const descId = `${uid}-desc`;
  const { pool } = diagram;

  return (
    <svg
      viewBox={`0 0 ${diagram.width} ${diagram.height}`}
      role="img"
      aria-labelledby={`${titleId} ${descId}`}
      className={cn('h-auto w-full', className)}
      style={{ minWidth: Math.round(diagram.width * 0.72), maxWidth: Math.round(diagram.width * 1.2) }}
    >
      <title id={titleId}>{`Diagrama de proceso BPMN: ${diagram.processName}`}</title>
      <desc id={descId}>
        {diagram.nodes
          .map((node) => (node.stage ? `${node.name}: ${node.stage.count.toLocaleString('es-CL')} (${node.stage.label})` : node.name))
          .join('. ')}
      </desc>
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX={10} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="fill-bpmn-ink" />
        </marker>
      </defs>

      {/* Pool y carriles */}
      <rect x={pool.x} y={pool.y} width={pool.width} height={pool.height} strokeWidth={1.5} className="fill-bpmn-pool stroke-bpmn-pool-line" />
      <line x1={pool.x + BPMN_HEADERS.pool} y1={pool.y} x2={pool.x + BPMN_HEADERS.pool} y2={pool.y + pool.height} strokeWidth={1.5} className="stroke-bpmn-pool-line" />
      <text
        transform={`rotate(-90 ${pool.x + BPMN_HEADERS.pool / 2} ${pool.y + pool.height / 2})`}
        x={pool.x + BPMN_HEADERS.pool / 2}
        y={pool.y + pool.height / 2 + 4}
        textAnchor="middle"
        className="fill-bpmn-ink text-[12px] font-semibold"
      >
        {diagram.processName}
      </text>
      {diagram.lanes.map((lane) => (
        <g key={lane.id}>
          <rect x={lane.x} y={lane.y} width={lane.width} height={lane.height} fill="none" strokeWidth={1} className="stroke-bpmn-pool-line" />
          <line x1={lane.x + BPMN_HEADERS.lane} y1={lane.y} x2={lane.x + BPMN_HEADERS.lane} y2={lane.y + lane.height} strokeWidth={1} className="stroke-bpmn-pool-line" />
          <text
            transform={`rotate(-90 ${lane.x + BPMN_HEADERS.lane / 2} ${lane.y + lane.height / 2})`}
            x={lane.x + BPMN_HEADERS.lane / 2}
            y={lane.y + lane.height / 2 + 4}
            textAnchor="middle"
            className="fill-bpmn-ink text-[12px]"
          >
            {lane.name}
          </text>
        </g>
      ))}

      {/* Flujos de secuencia */}
      {diagram.edges.map((edge) => (
        <g key={edge.id}>
          <polyline
            points={edge.waypoints.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none"
            strokeWidth={1.5}
            strokeLinejoin="round"
            markerEnd={`url(#${arrowId})`}
            className="stroke-bpmn-ink"
          />
          {edge.name && edge.labelAt && (
            <text x={edge.labelAt.x} y={edge.labelAt.y} className="fill-bpmn-ink text-[11px] font-medium">
              {edge.name}
            </text>
          )}
        </g>
      ))}

      {/* Eventos, actividades y compuertas, con sus cifras */}
      {diagram.nodes.map((node) => {
        const label = nodeLabelBounds(node);
        const labelLines = label ? wrapLabel(node.name, BPMN_TEXT.labelLineChars) : [];
        const cx = node.x + node.width / 2;
        const metricsTop = label && node.kind !== 'gateway' ? label.y + label.height + 12 : node.y + node.height + 16;
        const stage = node.stage;
        return (
          <g key={node.id}>
            {node.note && <title>{node.note}</title>}
            <NodeShape node={node} />
            {label && (
              <Lines
                lines={labelLines}
                x={node.kind === 'gateway' ? label.x : cx}
                y={label.y + 10}
                anchor={node.kind === 'gateway' ? 'start' : 'middle'}
                className="fill-bpmn-ink text-[11px]"
              />
            )}
            {stage && (
              <text x={cx} y={metricsTop} textAnchor="middle" className="text-[11px] tabular-nums">
                <tspan x={cx} className="fill-foreground font-semibold">
                  {`${stage.count.toLocaleString('es-CL')} · ${stage.label}`}
                </tspan>
                <tspan x={cx} dy={BPMN_TEXT.lineHeight} className="fill-muted-foreground">
                  {formatAmount(stage.amount)}
                </tspan>
                {stage.conversionPct !== null && (
                  <tspan x={cx} dy={BPMN_TEXT.lineHeight} className={stage.conversionPct < 50 ? 'fill-warning' : 'fill-success'}>
                    {`${formatPct(stage.conversionPct, 0)} de la etapa anterior`}
                  </tspan>
                )}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
