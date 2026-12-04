'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, MessageCircleQuestion } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { cn } from '@/lib/utils';
import { AI_PROVIDERS, AI_PROVIDER_INFO, type AiProvider } from '@/modules/personal-ai/catalog';
import {
  connectPersonalAiAction,
  disconnectPersonalAiAction,
  listPersonalAiModelsAction,
  setPersonalAiModelAction,
} from '@/modules/personal-ai/actions/personal-ai.actions';

/** Quién contesta en el panel: el asistente incluido de Aether, o Claude / GPT con la clave de la persona. */
export type AssistantEngine = 'aether' | AiProvider;

export interface PersonalAiStatus {
  allowed: boolean;
  connections: { provider: AiProvider; keyHint: string; model: string }[];
}

export function isAssistantEngine(value: unknown): value is AssistantEngine {
  return value === 'aether' || AI_PROVIDERS.includes(value as AiProvider);
}

export function engineLabel(engine: AssistantEngine): string {
  return engine === 'aether' ? 'Aether' : AI_PROVIDER_INFO[engine].label;
}

function ProviderLogo({ provider }: { provider: AiProvider }) {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- archivo local opcional; si no está, queda solo el nombre
    <img src={AI_PROVIDER_INFO[provider].logoSrc} alt="" width={16} height={16} className="size-4 object-contain" onError={() => setMissing(true)} />
  );
}

export function EnginePicker({ engine, onChange, disabled }: { engine: AssistantEngine; onChange: (engine: AssistantEngine) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" aria-label="Con qué IA conversar" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
      {(['aether', ...AI_PROVIDERS] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={engine === option}
          disabled={disabled}
          onClick={() => onChange(option)}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium disabled:opacity-60',
            engine === option ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option === 'aether' ? <MessageCircleQuestion className="size-4 text-primary" aria-hidden="true" /> : <ProviderLogo provider={option} />}
          {engineLabel(option)}
        </button>
      ))}
    </div>
  );
}

/** Con la clave ya conectada: qué modelo contesta y cómo quitarla. */
export function ConnectedBar({ connection, canUse, onChanged }: { connection: PersonalAiStatus['connections'][number]; canUse: boolean; onChanged: () => void }) {
  const { provider, model, keyHint } = connection;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canUse) return;
    let alive = true;
    void listPersonalAiModelsAction(provider)
      .then((result) => {
        if (alive && result.success) setModels(result.data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [provider, canUse]);

  async function run(task: () => Promise<{ success: true } | { success: false; error: string }>) {
    setBusy(true);
    try {
      const result = await task();
      if (!result.success) toast.error(result.error);
      else onChanged();
    } catch {
      toast.error('No se pudo guardar el cambio. Revisa tu conexión.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <select
        aria-label={`Modelo de ${AI_PROVIDER_INFO[provider].label}`}
        value={model}
        disabled={busy || !canUse}
        onChange={(event) => void run(() => setPersonalAiModelAction({ provider, model: event.target.value }))}
        className="h-7 min-w-0 flex-1 rounded-lg border border-input bg-card px-2 text-xs text-foreground"
      >
        {(models.includes(model) ? models : [model, ...models]).map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
      <span className="shrink-0">Clave …{keyHint}</span>
      <button type="button" disabled={busy} onClick={() => void run(() => disconnectPersonalAiAction(provider))} className="shrink-0 font-medium text-primary hover:underline disabled:opacity-50">
        Quitar
      </button>
    </div>
  );
}

/** Lo que se ve al elegir Claude o GPT sin estar listo para usarlo. */
export function ProviderSetup({ provider, status, onConnected, onNavigate }: { provider: AiProvider; status: PersonalAiStatus; onConnected: () => void; onNavigate: () => void }) {
  const info = AI_PROVIDER_INFO[provider];
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!status.allowed) {
    return (
      <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Tu empresa todavía no permite usar IA personal</p>
        <p>Un administrador puede activarlo en Configuración → Empresa, en &ldquo;Conector MCP (IA personal)&rdquo;.</p>
        <Link href="/dashboard/settings/company" onClick={onNavigate} className="text-xs font-medium text-primary hover:underline">
          Ir a Configuración
        </Link>
      </div>
    );
  }

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await connectPersonalAiAction({ provider, apiKey });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setApiKey('');
      onConnected();
    } catch {
      setError('No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={connect} className="space-y-3 rounded-xl border border-border bg-muted/40 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium text-foreground">
        <ProviderLogo provider={provider} /> Usa {info.label} dentro de Aether
      </p>
      <p className="text-muted-foreground">
        Pega una clave de API de {info.company}. No es tu contraseña, y el uso lo cobra {info.company} en esa cuenta, aparte de tu suscripción.
      </p>
      <a href={info.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
        Crear una clave en {info.company} <ExternalLink className="size-3" aria-hidden="true" />
      </a>
      <PasswordInput
        aria-label={`Clave de API de ${info.company}`}
        placeholder={info.keyPlaceholder}
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="sm" disabled={busy || !apiKey.trim()}>
        {busy ? 'Comprobando…' : `Conectar ${info.label}`}
      </Button>
      <p className="text-xs text-muted-foreground">
        Lo que preguntes, la conversación abierta y los datos de la empresa que consulte para responderte se envían a {info.company} con tu cuenta. La clave se
        guarda cifrada y puedes quitarla cuando quieras.
      </p>
    </form>
  );
}
