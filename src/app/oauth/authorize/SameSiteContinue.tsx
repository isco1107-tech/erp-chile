'use client';

import { useEffect } from 'react';

export default function SameSiteContinue({ href }: { href: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-center">
      <p className="text-sm text-muted-foreground">
        Abriendo Aether… <a className="underline" href={href}>Continuar</a>
      </p>
    </main>
  );
}
