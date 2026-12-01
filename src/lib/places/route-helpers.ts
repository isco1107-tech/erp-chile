import 'server-only';
import { NextResponse } from 'next/server';
import { AuthError, authErrorMessage, getAuthContext, type AuthContext } from '@/lib/auth/guards';
import { checkLayeredRateLimit, retryAfterSeconds } from '@/lib/security/durable-rate-limit';
import type { RateLimitConfig } from '@/lib/security/rate-limiter';

/** Cada sugerencia cuesta en la cuenta de Google: tope por persona, compartido entre instancias. */
export const PLACES_RATE_LIMIT: RateLimitConfig = { prefix: 'places', limit: 120, windowMs: 60_000 };

/**
 * Sesión obligatoria (cualquier persona de la empresa: buscar una dirección no
 * expone datos de la empresa) y tope por persona. Devuelve el contexto o la
 * respuesta de error JSON.
 */
export async function guardPlacesRequest(): Promise<{ context: AuthContext } | { response: NextResponse }> {
  let context: AuthContext;
  try {
    context = await getAuthContext();
  } catch (error) {
    const message = authErrorMessage(error) ?? 'Sesión inválida o expirada';
    const status = error instanceof AuthError ? error.status : 401;
    return { response: NextResponse.json({ success: false, error: message }, { status }) };
  }
  const limit = await checkLayeredRateLimit(context.id, PLACES_RATE_LIMIT);
  if (!limit.allowed) {
    return {
      response: NextResponse.json(
        { success: false, error: 'Demasiadas búsquedas seguidas. Espera un momento.' },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds(limit)) } }
      ),
    };
  }
  return { context };
}
