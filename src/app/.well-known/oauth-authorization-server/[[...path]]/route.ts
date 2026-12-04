import { NextResponse } from 'next/server';
import { authorizationServerMetadata } from '@/modules/mcp/oauth/core';

/** Metadatos del servidor de autorización (RFC 8414). Públicos. */
export function GET() {
  return NextResponse.json(authorizationServerMetadata(), { headers: { 'Access-Control-Allow-Origin': '*' } });
}
