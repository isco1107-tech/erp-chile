'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-provider';
import { formatRelative } from '@/lib/format';
import { publicUrl } from '@/lib/public-url';
import { revokeMcpAppAction } from '@/modules/mcp/actions/mcp-oauth.actions';
import type { McpAppSummary } from '@/modules/mcp/services/oauth.service';

/** Claude, ChatGPT u otra aplicación que la persona conectó iniciando sesión. */
export default function McpAppsCard({ initialApps }: { initialApps: McpAppSummary[] }) {
  const confirm = useConfirm();
  const [apps, setApps] = useState(initialApps);

  async function disconnect(app: McpAppSummary) {
    if (!(await confirm({ title: '¿Desconectar esta aplicación?', description: `"${app.name}" perderá el acceso de inmediato.`, confirmLabel: 'Desconectar', destructive: true }))) return;
    const result = await revokeMcpAppAction(app.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setApps((prev) => prev.filter((item) => item.id !== app.id));
    toast.success(result.message);
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-semibold">Conecta tu Claude o ChatGPT</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Agrega esta dirección como conector en tu aplicación e inicia sesión: <code className="rounded bg-muted px-1 py-0.5 text-xs">{publicUrl('/api/mcp')}</code>
        </p>
      </div>
      {apps.length > 0 && (
        <ul className="divide-y divide-border">
          {apps.map((app) => (
            <li key={app.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{app.name}</p>
                <p className="text-xs text-muted-foreground">
                  {app.canWrite ? 'Consulta y crea' : 'Solo consulta'} · conectada {formatRelative(app.createdAt)} · {app.lastUsedAt ? `usada ${formatRelative(app.lastUsedAt)}` : 'nunca usada'}
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => disconnect(app)}>Desconectar</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
