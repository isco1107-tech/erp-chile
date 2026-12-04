import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { registerMcpTools } from '@/modules/mcp/tools';
import { resolveMcpSession } from '@/modules/mcp/services/tokens.service';
import { platformBaseUrl } from '@/lib/hosting/custom-domain';

/**
 * Servidor MCP de Aether: lo que alguien conecta desde su Claude o ChatGPT
 * PERSONAL, iniciando sesión (OAuth, `/oauth/authorize`) o con un token de
 * solo lectura de Configuración → Mi Perfil (en ambos casos solo si la
 * empresa activó el conector en Configuración → Empresa). El proxy
 * (`src/proxy.ts`) no intercepta `/api`, así que la autenticación vive
 * enteramente acá — no hay sesión de cookie que la cubra.
 */

const mcpHandler = createMcpHandler(
  (server) => {
    registerMcpTools(server);
  },
  { serverInfo: { name: 'Aether ERP', version: '1.0.0' } }
);

const handler = withMcpAuth(
  mcpHandler,
  async (_req, bearerToken) => {
    if (!bearerToken) return undefined;
    const session = await resolveMcpSession(bearerToken);
    if (!session) return undefined;
    // `AuthInfo` no tiene un campo libre para companyId/permisos: cada tool
    // vuelve a resolver la sesión completa desde el token crudo
    // (`ctx.http.authInfo.token`), nunca desde este objeto — ver `tools.ts`.
    return { token: bearerToken, clientId: session.userId, scopes: [] };
  },
  // El 401 apunta a los metadatos OAuth con el dominio de la plataforma, que es el que escribe la persona.
  { required: true, resourceUrl: platformBaseUrl() }
);

export { handler as GET, handler as POST };
