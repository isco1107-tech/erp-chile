import React from 'react';
import ModuleGate from '@/components/ModuleGate';

/** El club tiene su propio interruptor dentro de Fidelización: `ModuleGate` exige el suyo y el del padre. */
export default function LoyaltyClubLayout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate moduleKey="hasLoyaltyClub" permission="customercare:read">
      {children}
    </ModuleGate>
  );
}
