import React from 'react';
import ModuleGate from '@/components/ModuleGate';
import { DisplayCurrencyBanner } from '@/components/currency/DisplayCurrencyProvider';

export default function TreasuryLayout({ children }: { children: React.ReactNode }) {
  return (
    <ModuleGate moduleKey="hasTreasury" permission="treasury:read">
      <DisplayCurrencyBanner />
      {children}
    </ModuleGate>
  );
}
