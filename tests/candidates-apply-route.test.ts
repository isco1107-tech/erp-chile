import { NextResponse } from 'next/server';

jest.mock('jose', () => ({ jwtVerify: jest.fn(), SignJWT: jest.fn() }));
jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), after: jest.fn() }));
jest.mock('@/lib/prisma', () => ({ prisma: { project: { findUnique: jest.fn() } } }));
jest.mock('@/lib/security/durable-rate-limit', () => ({ checkLayeredRateLimit: jest.fn().mockResolvedValue({ allowed: true }), allowVisitorConfirmationEmail: jest.fn() }));
jest.mock('@/lib/security/turnstile', () => ({ TURNSTILE_FIELD: 'cf-turnstile-response', verifyTurnstile: jest.fn().mockResolvedValue({ ok: true }) }));
jest.mock('@/modules/candidates/services/candidates.service', () => ({
  ...jest.requireActual('@/modules/candidates/services/candidates.service'),
  submitCandidateRegistration: jest.fn().mockResolvedValue({ candidate: { id: 'cand-1' }, folio: 'MT-2027-0001' }),
}));

import { prisma } from '@/lib/prisma';
import { submitCandidateRegistration } from '@/modules/candidates/services/candidates.service';
import { POST } from '@/app/api/public/candidates/[token]/apply/route';

/** La ruta copia campo por campo lo que llega: una casilla que se olvide acá deja a todas las postulantes afuera. */
async function apply(extra: Record<string, unknown>): Promise<NextResponse> {
  const body = JSON.stringify({
    fullName: 'Ana Pérez',
    rut: '12.345.678-5',
    age: 20,
    comuna: 'Temuco',
    phone: '+56 9 1234 5678',
    email: 'ana@example.cl',
    motivacion: 'Quiero participar y crecer',
    aceptaTratamientoDatos: true,
    ...extra,
  });
  const request = new Request('https://aether.test/api/public/candidates/tk/apply', { method: 'POST', body, headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) } });
  return POST(request, { params: Promise.resolve({ token: 'tk' }) });
}

describe('POST /api/public/candidates/[token]/apply — declaraciones de la postulante', () => {
  const submitted = () => (submitCandidateRegistration as jest.Mock).mock.calls.at(-1)?.[1];
  beforeEach(() => (prisma.project.findUnique as jest.Mock).mockResolvedValue({ companyId: 'c1', candidateFullProfile: false }));

  it('entrega al servicio que declaró ser oriunda de la comuna y chilena', async () => {
    const response = await apply({ declaraOrigen: true, declaraNacionalidadChilena: true });
    expect(response.status).toBe(200);
    expect(submitted()).toMatchObject({ declaraOrigen: true, declaraNacionalidadChilena: true });
  });

  it('solo cuenta una casilla marcada de verdad', async () => {
    await apply({ declaraOrigen: 'true' });
    expect(submitted().declaraOrigen).toBeUndefined();
  });
});
