import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import ProfileClient from '@/components/settings/ProfileClient';
import McpTokensCard from '@/components/settings/McpTokensCard';
import McpAppsCard from '@/components/settings/McpAppsCard';
import { listConnectedApps } from '@/modules/mcp/services/oauth.service';
import MyLanguageCard from '@/components/settings/MyLanguageCard';
import { isLocale, resolveLocale } from '@/lib/i18n/locales';
import { listMcpTokensAction } from '@/modules/mcp/actions/mcp-tokens.actions';
import { getAuthContext } from '@/lib/auth/guards';
import { prisma } from '@/lib/prisma';

export const metadata = { title: 'Mi Perfil' };

export default async function ProfilePage() {
  const context = await getAuthContext();
  // Lectura directa, sin pasar por `settings:company`: si el conector está
  // prendido o apagado no es sensible, cualquiera en la empresa puede verlo
  // acá — solo CAMBIARLO exige ese permiso (Configuración → Empresa).
  const [settings, tokensResult, me, apps] = await Promise.all([
    prisma.companySettings.findUnique({ where: { companyId: context.companyId }, select: { mcpConnectorEnabled: true, locale: true } }),
    listMcpTokensAction(),
    prisma.user.findUnique({ where: { id: context.id }, select: { locale: true } }),
    listConnectedApps(context.companyId, context.id),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Mi Perfil</h1>
          <p className="text-sm text-muted-foreground">
            Tus datos de contacto y tu actividad reciente en la plataforma.
          </p>
        </div>
        <Link href="/dashboard/settings" className={buttonVariants({ variant: 'outline' })}>← Volver</Link>
      </div>
      <ProfileClient />
      <MyLanguageCard userLocale={isLocale(me?.locale) ? me.locale : null} companyLocale={resolveLocale(null, settings?.locale)} />
      {settings?.mcpConnectorEnabled && <McpAppsCard initialApps={apps} />}
      <McpTokensCard connectorEnabled={settings?.mcpConnectorEnabled ?? false} initialTokens={tokensResult.success ? tokensResult.data : []} />
    </div>
  );
}
