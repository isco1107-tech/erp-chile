import { NextResponse } from 'next/server';
import { z } from 'zod';
import { captureException } from '@/lib/observability';
import { getClientIp } from '@/lib/security/cloudflare';
import { checkLayeredRateLimit } from '@/lib/security/durable-rate-limit';
import { MCP_OAUTH_REGISTER_RATE_LIMIT } from '@/lib/security/rate-limiter';
import { parseRedirectUri } from '@/modules/mcp/oauth/core';
import { registerClient } from '@/modules/mcp/services/oauth.service';

/**
 * Registro dinámico de clientes (RFC 7591). Pública por definición (la IA aún no tiene sesión): no
 * da acceso a nada, solo anota un cliente cuyas direcciones de retorno están en la lista permitida.
 */

const schema = z.object({
  client_name: z.string().trim().min(1).max(80).optional(),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
});

function fail(error: string, description: string, status = 400) {
  return NextResponse.json({ error, error_description: description }, { status });
}

export async function POST(req: Request) {
  try {
    const limit = await checkLayeredRateLimit(getClientIp(req.headers) ?? 'sin-ip', MCP_OAUTH_REGISTER_RATE_LIMIT);
    if (!limit.allowed) return fail('temporarily_unavailable', 'Demasiados registros. Intenta más tarde.', 429);

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail('invalid_client_metadata', 'Datos de registro inválidos');
    if (!parsed.data.redirect_uris.every((uri) => parseRedirectUri(uri))) {
      return fail('invalid_redirect_uri', 'Solo se admiten Claude, ChatGPT o una dirección local (localhost)');
    }

    const client = await registerClient(parsed.data.client_name ?? 'Aplicación sin nombre', parsed.data.redirect_uris);
    return NextResponse.json(
      {
        client_id: client.id,
        client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
      { status: 201 }
    );
  } catch (error) {
    captureException(error, { module: 'mcp', extra: { reason: 'oauth-register' } });
    return fail('server_error', 'No se pudo registrar la aplicación', 500);
  }
}
