import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { platformBaseUrl } from '@/lib/hosting/custom-domain';

/**
 * Piezas puras del servidor OAuth 2.1 del conector de IA: clientes públicos, registro dinámico
 * (RFC 7591) y código de autorización con PKCE S256. Sin I/O.
 */

export const SCOPE_READ = 'read';
export const SCOPE_WRITE = 'write';

export const CODE_TTL_MS = 5 * 60_000;
export const ACCESS_TTL_MS = 60 * 60_000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;

export const ACCESS_PREFIX = 'aether_oat_';
export const REFRESH_PREFIX = 'aether_ort_';
export const CODE_PREFIX = 'aether_code_';

/**
 * A dónde se puede devolver un código. Lista cerrada a propósito: el registro es abierto, y sin ella
 * cualquiera registraría una app llamada "Claude" que se quede con el permiso de quien la autorice.
 */
const ALLOWED_REDIRECT_HOSTS = ['claude.ai', 'claude.com', 'chatgpt.com'];
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1'];

export function parseRedirectUri(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return null;
    if (url.protocol === 'https:' && ALLOWED_REDIRECT_HOSTS.includes(url.hostname) && !url.port) return url;
    if (url.protocol === 'http:' && LOOPBACK_HOSTS.includes(url.hostname)) return url;
    return null;
  } catch {
    return null;
  }
}

/** Coincidencia exacta; en loopback el puerto cambia en cada sesión (RFC 8252 §7.3). */
export function redirectUriMatches(registered: readonly string[], requested: string): boolean {
  const target = parseRedirectUri(requested);
  if (!target) return false;
  return registered.some((entry) => {
    if (entry === requested) return true;
    const known = parseRedirectUri(entry);
    if (!known || !LOOPBACK_HOSTS.includes(known.hostname)) return false;
    return known.hostname === target.hostname && known.pathname === target.pathname && known.search === target.search;
  });
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function newSecret(prefix: string): string {
  return `${prefix}${randomBytes(32).toString('base64url')}`;
}

export function isValidCodeChallenge(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

export function mcpResourceUrl(base: string = platformBaseUrl()): string {
  return `${base}/api/mcp`;
}

export function protectedResourceMetadata(base: string = platformBaseUrl()) {
  return {
    resource: mcpResourceUrl(base),
    authorization_servers: [base],
    scopes_supported: [SCOPE_READ, SCOPE_WRITE],
    bearer_methods_supported: ['header'],
    resource_name: 'Aether ERP',
  };
}

export function authorizationServerMetadata(base: string = platformBaseUrl()) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE_READ, SCOPE_WRITE],
  };
}

export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
}

/** Lee y valida la forma de la petición de autorización; el cliente y su dirección se comprueban contra la base. */
export function parseAuthorizeParams(params: Record<string, string | string[] | undefined>): AuthorizeRequest | null {
  const one = (key: string) => (typeof params[key] === 'string' ? (params[key] as string) : '');
  const clientId = one('client_id');
  const redirectUri = one('redirect_uri');
  const codeChallenge = one('code_challenge');
  if (!clientId || clientId.length > 100 || !parseRedirectUri(redirectUri)) return null;
  if (one('response_type') !== 'code' || one('code_challenge_method') !== 'S256') return null;
  if (!isValidCodeChallenge(codeChallenge)) return null;
  const state = one('state');
  return { clientId, redirectUri, codeChallenge, state: state ? state.slice(0, 1000) : null };
}

export function redirectWith(redirectUri: string, values: Record<string, string | null>): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(values)) if (value !== null) url.searchParams.set(key, value);
  return url.toString();
}
