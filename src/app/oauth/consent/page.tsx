import { redirect } from 'next/navigation';
import { AuthError, TenantInactiveError, getAuthContext } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';
import { parseAuthorizeParams } from '@/modules/mcp/oauth/core';
import { findClient } from '@/modules/mcp/services/oauth.service';
import ConsentForm from './ConsentForm';

export const metadata = { title: 'Autorizar conexión · Aether', robots: { index: false } };

function Message({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-md space-y-2 rounded-lg border border-border bg-card p-6">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
    </main>
  );
}

export default async function ConsentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const request = parseAuthorizeParams(params);
  const client = request ? await findClient(request.clientId, request.redirectUri) : null;
  // Sin cliente y dirección válidos NO se redirige a ninguna parte: sería un redireccionador abierto.
  if (!request || !client) return <Message title="Solicitud inválida" text="Vuelve a tu aplicación e inicia la conexión de nuevo." />;

  let context;
  try {
    context = await getAuthContext();
  } catch (error) {
    if (error instanceof TenantInactiveError) return <Message title="Cuenta no activa" text={error.message} />;
    if (!(error instanceof AuthError)) throw error;
    if (error.status === 403) return <Message title="Acceso restringido" text={error.message} />;
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (typeof value === 'string') query.set(key, value);
    redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/consent?${query.toString()}`)}`);
  }
  if (context.mustChangePassword) return <Message title="Cambia tu contraseña" text="Entra a Aether, define tu nueva contraseña y vuelve a conectar la aplicación." />;

  const settings = await prisma.companySettings.findUnique({
    where: { companyId: context.companyId },
    select: { mcpConnectorEnabled: true, mcpWriteEnabled: true },
  });
  if (!settings?.mcpConnectorEnabled) {
    return <Message title="Conector no activado" text="Tu empresa no ha activado el conector de IA. Pídeselo al Dueño o a un Administrador en Configuración → Empresa." />;
  }

  return (
    <ConsentForm
      appName={client.name}
      redirectHost={new URL(request.redirectUri).host}
      companyName={context.companyName}
      userEmail={context.email}
      writeAllowed={settings.mcpWriteEnabled}
      request={Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))}
    />
  );
}
