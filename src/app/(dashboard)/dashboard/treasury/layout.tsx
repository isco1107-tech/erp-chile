import React from 'react';
import ModuleGate from '@/components/ModuleGate';
import DisplayCurrencyScope from '@/components/currency/DisplayCurrencyScope';

export default function TreasuryLayout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate moduleKey="hasTreasury" permission="treasury:read">
      <DisplayCurrencyScope>{children}</DisplayCurrencyScope>
    </ModuleGate>
  );
}
