/**
 * Chequeo de vida público para el monitor de caídas (Apps Script de la
 * planilla de errores, `docs/error-sheet/`). Responde 200 si la app y la base
 * contestan, 503 si la base no.
 *
 * Es público a propósito (el proxy no intercepta `/api/*`) y por eso no
 * devuelve nada sensible: ni versión, ni nombre de la base, ni el error.
 */
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { captureException } from '@/lib/observability';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, ms: Date.now() - started }, { headers: NO_STORE });
  } catch (error) {
    captureException(error, { module: 'health', extra: { reason: 'database_unreachable' } });
    return NextResponse.json({ ok: false }, { status: 503, headers: NO_STORE });
  }
}
