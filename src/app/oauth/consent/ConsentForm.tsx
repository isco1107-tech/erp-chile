'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { decideMcpConsentAction } from '@/modules/mcp/actions/mcp-oauth.actions';

interface Props {
  appName: string;
  redirectHost: string;
  companyName: string;
  userEmail: string;
  writeAllowed: boolean;
  request: Record<string, string>;
}

export default function ConsentForm({ appName, redirectHost, companyName, userEmail, writeAllowed, request }: Props) {
  const [canWrite, setCanWrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    const result = await decideMcpConsentAction({ request, approve, canWrite });
    if (!result.success) {
      setError(result.error);
      setBusy(false);
      return;
    }
    window.location.assign(result.data.redirectTo);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Conectar «{appName}» con Aether</h1>
          <p className="text-sm text-muted-foreground">
            Entrará a <strong>{companyName}</strong> como {userEmail} y volverá a <strong>{redirectHost}</strong>.
          </p>
        </div>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="sr-only">Qué puede hacer</legend>
          <label className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
            <input type="radio" name="scope" checked={!canWrite} onChange={() => setCanWrite(false)} className="mt-1" />
            <span><strong>Solo consultar</strong><br />Ve los datos que tú ya puedes ver.</span>
          </label>
          <label className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
            <input type="radio" name="scope" checked={canWrite} onChange={() => setCanWrite(true)} disabled={!writeAllowed} className="mt-1" />
            <span>
              <strong>Consultar y crear</strong><br />
              {writeAllowed
                ? 'Además crea contactos, productos, cotizaciones, tareas y otros registros según tus permisos, sin confirmación dentro de Aether.'
                : 'Tu empresa no lo permite todavía (Configuración → Empresa).'}
            </span>
          </label>
        </fieldset>

        <p className="text-xs text-muted-foreground">
          Lo que consultes sale hacia tu cuenta en esa aplicación. Puedes desconectarla cuando quieras en Mi Perfil.
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => decide(false)}>Cancelar</Button>
          <Button type="button" disabled={busy} onClick={() => decide(true)}>{busy ? 'Conectando…' : 'Autorizar'}</Button>
        </div>
      </div>
    </main>
  );
}
