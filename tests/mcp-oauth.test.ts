import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { authorizationServerMetadata, parseAuthorizeParams, parseRedirectUri, protectedResourceMetadata, redirectUriMatches, redirectWith, sha256Hex, verifyPkce } from '@/modules/mcp/oauth/core';
import { exchangeCode, refreshTokens } from '@/modules/mcp/services/oauth.service';

/**
 * OAuth del conector de IA: el registro de clientes es abierto, así que la seguridad descansa en la
 * lista cerrada de direcciones de retorno, PKCE y códigos/tokens de un solo uso.
 */

const verifier = 'a'.repeat(64);
const challenge = createHash('sha256').update(verifier).digest('base64url');

afterEach(() => jest.restoreAllMocks());

describe('direcciones de retorno', () => {
  it.each(['https://claude.ai/api/mcp/auth_callback', 'https://chatgpt.com/connector_platform_oauth_redirect', 'http://localhost:5555/callback', 'http://127.0.0.1/callback'])('acepta %s', (uri) => {
    expect(parseRedirectUri(uri)).not.toBeNull();
  });

  it.each(['https://evil.example/cb', 'https://claude.ai.evil.example/cb', 'https://claude.ai@evil.example/cb', 'http://claude.ai/cb', 'https://claude.ai:8443/cb', 'javascript:alert(1)', 'https://claude.ai/cb#x', 'no es url'])('rechaza %s', (uri) => {
    expect(parseRedirectUri(uri)).toBeNull();
  });

  it('exige coincidencia exacta, salvo el puerto en loopback', () => {
    expect(redirectUriMatches(['https://claude.ai/api/mcp/auth_callback'], 'https://claude.ai/otra')).toBe(false);
    expect(redirectUriMatches(['http://localhost:1000/callback'], 'http://localhost:2000/callback')).toBe(true);
    expect(redirectUriMatches(['http://localhost:1000/callback'], 'http://localhost:2000/otra')).toBe(false);
  });
});

describe('petición de autorización', () => {
  const valid = { response_type: 'code', client_id: 'c', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz' };

  it('acepta una petición completa y exige PKCE S256', () => {
    expect(parseAuthorizeParams(valid)).toMatchObject({ clientId: 'c', state: 'xyz' });
    expect(parseAuthorizeParams({ ...valid, code_challenge_method: 'plain' })).toBeNull();
    expect(parseAuthorizeParams({ ...valid, code_challenge: undefined })).toBeNull();
    expect(parseAuthorizeParams({ ...valid, response_type: 'token' })).toBeNull();
  });

  it('PKCE y retorno con state', () => {
    expect(verifyPkce(verifier, challenge)).toBe(true);
    expect(verifyPkce('b'.repeat(64), challenge)).toBe(false);
    expect(redirectWith(valid.redirect_uri, { code: 'k', state: null })).toBe(`${valid.redirect_uri}?code=k`);
  });

  it('los metadatos apuntan al mismo dominio', () => {
    expect(protectedResourceMetadata('https://aether.test').resource).toBe('https://aether.test/api/mcp');
    expect(authorizationServerMetadata('https://aether.test').token_endpoint).toBe('https://aether.test/api/oauth/token');
  });
});

describe('canje y renovación', () => {
  const grant = { id: 'g1', companyId: 'c1', clientId: 'cli', redirectUri: 'https://claude.ai/cb', codeChallenge: challenge, canWrite: false, revokedAt: null, codeExpiresAt: new Date(Date.now() + 60_000), refreshExpiresAt: new Date(Date.now() + 60_000) };
  const input = { code: 'aether_code_x', clientId: 'cli', redirectUri: 'https://claude.ai/cb', codeVerifier: verifier };

  it('canjea un código válido, guarda solo hashes y no sube el alcance', async () => {
    jest.spyOn(prisma.mcpOAuthGrant, 'findUnique').mockResolvedValue(grant as never);
    const update = jest.spyOn(prisma.mcpOAuthGrant, 'updateMany').mockResolvedValue({ count: 1 });
    const tokens = await exchangeCode(input);
    expect(tokens?.scope).toBe('read');
    expect(update.mock.calls[0][0].data).toMatchObject({ accessTokenHash: sha256Hex(tokens!.access_token), codeHash: null });
    expect(JSON.stringify(update.mock.calls[0][0].data)).not.toContain(tokens!.access_token);
  });

  it.each([{ codeVerifier: 'b'.repeat(64) }, { clientId: 'otro' }, { redirectUri: 'https://claude.ai/otra' }])('rechaza %o', async (change) => {
    jest.spyOn(prisma.mcpOAuthGrant, 'findUnique').mockResolvedValue(grant as never);
    const update = jest.spyOn(prisma.mcpOAuthGrant, 'updateMany');
    expect(await exchangeCode({ ...input, ...change })).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });

  it('un código vencido o ya canjeado por otra petición no entrega tokens', async () => {
    jest.spyOn(prisma.mcpOAuthGrant, 'findUnique').mockResolvedValue({ ...grant, codeExpiresAt: new Date(Date.now() - 1) } as never);
    expect(await exchangeCode(input)).toBeNull();
    jest.spyOn(prisma.mcpOAuthGrant, 'findUnique').mockResolvedValue(grant as never);
    jest.spyOn(prisma.mcpOAuthGrant, 'updateMany').mockResolvedValue({ count: 0 });
    expect(await exchangeCode(input)).toBeNull();
  });

  it('reusar un token de renovación ya rotado revoca la conexión', async () => {
    jest.spyOn(prisma.mcpOAuthGrant, 'findUnique').mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'g1', companyId: 'c1' } as never);
    const update = jest.spyOn(prisma.mcpOAuthGrant, 'updateMany').mockResolvedValue({ count: 1 });
    expect(await refreshTokens({ refreshToken: 'aether_ort_viejo', clientId: 'cli' })).toBeNull();
    expect(update.mock.calls[0][0].data).toEqual({ revokedAt: expect.any(Date) });
  });
});
