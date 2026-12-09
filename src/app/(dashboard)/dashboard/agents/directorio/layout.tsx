import React from 'react';
import ModuleGate from '@/components/ModuleGate';

/** El Directorio IA tiene interruptor propio dentro de Agentes: exige el suyo y el de Agentes. */
export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate moduleKey="hasAiBoard" permission="agents:view">
      {children}
    </ModuleGate>
  );
}
