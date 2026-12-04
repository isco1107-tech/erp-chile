'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Bot } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { updateMcpConnectorEnabledAction, updateMcpWriteEnabledAction } from '@/modules/mcp/actions/mcp-settings.actions';

interface Props {
  initialEnabled: boolean;
  initialWriteEnabled: boolean;
}

/**
 * Interruptor de empresa: deja que cualquier usuario se genere un token
 * personal (Configuración → Mi Perfil) para conectar su propio Claude o
 * ChatGPT al ERP. Apagado por defecto — ver `mcp-settings.actions.ts`.
 */
export default function McpConnectorForm({ initialEnabled, initialWriteEnabled }: Props) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [writeEnabled, setWriteEnabled] = useState(initialWriteEnabled);
  const [saving, setSaving] = useState(false);

  async function toggle(next: boolean) {
    setEnabled(next);
    setSaving(true);
    try {
      const result = await updateMcpConnectorEnabledAction({ enabled: next });
      if (!result.success) {
        toast.error(result.error);
        setEnabled(!next);
        return;
      }
      toast.success(result.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleWrite(next: boolean) {
    setWriteEnabled(next);
    setSaving(true);
    try {
      const result = await updateMcpWriteEnabledAction({ enabled: next });
      if (!result.success) {
        toast.error(result.error);
        setWriteEnabled(!next);
        return;
      }
      toast.success(result.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Bot className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold">Conector MCP (IA personal)</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Deja que cada persona del equipo conecte su propio Claude o ChatGPT al ERP (iniciando sesión, o con un token desde su perfil) para consultar datos y pedir ayuda para navegar el sistema, o use Claude o GPT en el panel del Asistente con su propia clave de API. El conector externo por sí solo es de solo lectura; en el panel, la IA solo crea algo cuando la persona pulsa Confirmar. Al activarlo, lo que cada persona le pregunte a su IA sale de la empresa hacia la cuenta personal de Anthropic u OpenAI de esa persona, fuera del control de la empresa.
            </p>
          </div>
        </div>
        <Switch checked={enabled} onCheckedChange={toggle} disabled={saving} label="Activar conector MCP" />
      </div>
      {enabled && (
        <div className="flex items-start justify-between gap-4 border-t border-border pt-3">
          <div>
            <h3 className="text-sm font-semibold">Permitir que la IA cree registros</h3>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Quien lo autorice al conectar podrá crear, según sus permisos, contactos, productos, cotizaciones en borrador, tareas, negocios, proyectos, solicitudes de compra, candidatas, asistencias y planes de pago. Se crean sin confirmación dentro de Aether y quedan en Auditoría. No emite documentos tributarios, no mueve stock ni registra pagos.
            </p>
          </div>
          <Switch checked={writeEnabled} onCheckedChange={toggleWrite} disabled={saving} label="Permitir que la IA cree registros" />
        </div>
      )}
    </div>
  );
}
