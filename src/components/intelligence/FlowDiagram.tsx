'use client';

import { useMemo } from 'react';
import { Download, Gauge, Timer } from 'lucide-react';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { Button } from '@/components/ui/button';
import { downloadBlob } from '@/lib/client-download';
import { buildFlowBpmn, flowBpmnXml } from '@/lib/intelligence/flow-bpmn';
import { formatPct } from '@/lib/intelligence/format';
import type { BusinessFlow } from '@/lib/intelligence/process-flows';
import { cn } from '@/lib/utils';
import { BpmnFlowCanvas } from './BpmnFlowCanvas';

/** Nombre de archivo sin tildes ni espacios: «De la compra al pago» → flujo-de-la-compra-al-pago.bpmn */
function bpmnFileName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `flujo-${slug || 'proceso'}.bpmn`;
}

/**
 * Un flujo de punta a punta como diagrama de proceso BPMN 2.0 al estilo
 * Bizagi (regla `.claude/rules/documentos-y-diagramas.md`), con las cifras
 * de cada etapa bajo su actividad. «Descargar BPMN» entrega el mismo
 * diagrama como archivo editable para Bizagi Modeler u otra herramienta BPMN.
 */
export function FlowDiagram({ flow, windowDays }: { flow: BusinessFlow; windowDays: number }) {
  const { formatBase: formatCurrency } = useMoney();
  const diagram = useMemo(() => buildFlowBpmn(flow), [flow]);
  const notes = diagram.nodes.filter((node) => node.note);

  function downloadBpmn() {
    const xml = flowBpmnXml(diagram, {
      describe: (node) => {
        const stage = node.stage;
        if (!stage) return null;
        const conversion = stage.conversionPct === null ? '' : ` (${formatPct(stage.conversionPct, 0)} de la etapa anterior)`;
        return `${stage.label}: ${stage.count.toLocaleString('es-CL')} · ${formatCurrency(stage.amount)}${conversion}. Últimos ${windowDays} días.`;
      },
    });
    downloadBlob(new Blob([xml], { type: 'application/xml' }), bpmnFileName(flow.title));
  }

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-card">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{flow.title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{flow.description}</p>
        </div>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {flow.highlights.map((highlight) => (
              <div key={highlight.label} className="text-right">
                <dt className="text-[11px] text-muted-foreground">{highlight.label}</dt>
                <dd className="text-sm font-semibold tabular-nums text-foreground">{highlight.value}</dd>
              </div>
            ))}
          </dl>
          <Button type="button" variant="outline" size="sm" onClick={downloadBpmn}>
            <Download aria-hidden="true" />
            Descargar BPMN
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border border-border bg-bpmn-pool p-2">
        <BpmnFlowCanvas diagram={diagram} formatAmount={formatCurrency} className="mx-auto" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Diagrama de proceso en notación BPMN 2.0: cada actividad es un documento real de Aether y bajo ella van su volumen y monto de los últimos {windowDays} días.
      </p>
      {notes.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
          {notes.map((node) => (
            <li key={node.id}>
              <span className="font-medium text-foreground">{node.name}:</span> {node.note}
            </li>
          ))}
        </ul>
      )}


      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
        {flow.leadTimes.map((lt) => {
          const slow = lt.medianDays !== null && lt.medianDays > lt.targetDays;
          return (
            <div key={lt.key} className="flex items-start gap-3 rounded-md border border-border p-3">
              <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-md', slow ? 'bg-warning-soft' : 'bg-success-soft')}>
                <Timer className={cn('size-[18px]', slow ? 'text-warning' : 'text-success')} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{lt.label}</p>
                {lt.medianDays === null ? (
                  <p className="text-xs text-muted-foreground">Sin casos completados en la ventana analizada.</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Mediana <span className="font-semibold text-foreground tabular-nums">{lt.medianDays.toLocaleString('es-CL')} días</span>
                    {lt.p75Days !== null && <> · 1 de cada 4 tarda más de {lt.p75Days.toLocaleString('es-CL')} días</>} · referencia {lt.targetDays} días · {lt.sampleSize} casos
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {flow.bottleneck && (
        <div className="mt-4 flex items-start gap-3 rounded-md bg-warning-soft p-3">
          <Gauge className="mt-0.5 size-5 shrink-0 text-warning" strokeWidth={1.75} aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-warning">Cuello de botella: {flow.bottleneck.label}</p>
            <p className="text-xs text-foreground">{flow.bottleneck.detail}</p>
          </div>
        </div>
      )}
    </section>
  );
}
