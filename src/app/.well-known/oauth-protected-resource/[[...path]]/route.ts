import { NextResponse } from 'next/server';
import { protectedResourceMetadata } from '@/modules/mcp/oauth/core';

/** Metadatos del recurso protegido (RFC 9728): le dicen a la IA dónde iniciar sesión. Públicos. */
export function GET() {
  return NextResponse.json(protectedResourceMetadata(), { headers: { 'Access-Control-Allow-Origin': '*' } });
}
