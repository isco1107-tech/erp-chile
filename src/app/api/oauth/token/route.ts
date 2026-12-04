import { NextResponse } from 'next/server';
import { captureException } from '@/lib/observability';
import { getClientIp } from '@/lib/security/cloudflare';
import { checkLayeredRateLimit } from '@/lib/security/durable-rate-limit';
import { MCP_OAUTH_TOKEN_RATE_LIMIT } from '@/lib/security/rate-limiter';
import { exchangeCode, refreshTokens } from '@/modules/mcp/services/oauth.service';

/**
 * Canje y renovación de tokens (RFC 6749, formulario). Pública: la autoriza el propio código de un
 * solo uso con su verificador PKCE, o el token de renovación.
 */

function answer(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  try {
    const limit = await checkLayeredRateLimit(getClientIp(req.headers) ?? 'sin-ip', MCP_OAUTH_TOKEN_RATE_LIMIT);
    if (!limit.allowed) return answer({ error: 'temporarily_unavailable' }, 429);

    const form = new URLSearchParams(await req.text());
    const field = (name: string) => form.get(name) ?? '';
    const grantType = field('grant_type');
    const clientId = field('client_id');
    if (!clientId) return answer({ error: 'invalid_request' }, 400);

    if (grantType === 'authorization_code') {
      const tokens = await exchangeCode({ code: field('code'), clientId, redirectUri: field('redirect_uri'), codeVerifier: field('code_verifier') });
      return tokens ? answer(tokens) : answer({ error: 'invalid_grant' }, 400);
    }
    if (grantType === 'refresh_token') {
      const tokens = await refreshTokens({ refreshToken: field('refresh_token'), clientId });
      return tokens ? answer(tokens) : answer({ error: 'invalid_grant' }, 400);
    }
    return answer({ error: 'unsupported_grant_type' }, 400);
  } catch (error) {
    captureException(error, { module: 'mcp', extra: { reason: 'oauth-token' } });
    return answer({ error: 'server_error' }, 500);
  }
}
