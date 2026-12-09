import React, { Suspense } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import BoardClient from '@/components/agents/BoardClient';

export const metadata = { title: 'Directorio IA' };
/** Cada turno del directorio es una llamada al modelo dentro de una Server Action. */
export const maxDuration = 60;

export default function BoardPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agentes"
        title="Directorio IA"
        description="Plantea un tema y el gerente general, finanzas, operaciones, logística y comercial lo discuten con los datos reales de tu empresa. Al final queda un acta con acuerdos para que los apruebes: nada se ejecuta solo."
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <BoardClient />
      </Suspense>
    </div>
  );
}
