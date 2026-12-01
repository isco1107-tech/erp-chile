import React from 'react';
import ModuleGate from '@/components/ModuleGate';

/** Funcionalidad con interruptor propio dentro de Tesorería (el layout padre ya exige el suyo). */
export default function CurrencyLayout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate moduleKey="hasMultiCurrency" permission="treasury:read">
      {children}
    </ModuleGate>
  );
}
