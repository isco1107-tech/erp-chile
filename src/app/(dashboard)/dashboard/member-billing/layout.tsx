import React from 'react';
import ModuleGate from '@/components/ModuleGate';

export default function MemberBillingLayout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate moduleKey="hasMemberBilling" permission="memberbilling:read">
      {children}
    </ModuleGate>
  );
}
