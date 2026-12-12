import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ApplicationInstallProvider } from '@/components/apps/InstallApplication';
import { appMetadata, appViewport } from '@/lib/apps/manifest';

export const metadata: Metadata = appMetadata('puerta');
export const viewport: Viewport = appViewport('puerta');

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="theme-saas-light bodega-app min-h-dvh bg-background text-foreground">
      <ApplicationInstallProvider app="puerta">{children}</ApplicationInstallProvider>
    </div>
  );
}
