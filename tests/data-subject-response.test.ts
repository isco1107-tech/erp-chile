/**
 * Respuesta al titular y bloqueo temporal (Ley 21.719, arts. 8 ter y 11).
 *  - la denegación siempre lleva causal y el aviso de los 30 días hábiles para reclamar a la Agencia;
 *  - la respuesta sale SOLO al correo de la solicitud y deja la prueba; si el correo no sale, no se cierra;
 *  - el bloqueo se aplica desde que se pide y se responde en 2 días hábiles, sin prórroga.
 */

jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('server-only', () => ({}), { virtual: true });
jest.mock('@/lib/email/mailer', () => ({ sendEmail: jest.fn(), getAppUrl: () => 'https://app.test' }));

import { sendEmail } from '@/lib/email/mailer';
import { prisma } from '@/lib/prisma';
import { addBusinessDays } from '@/lib/chile/business-days';
import { computeDueDate } from '@/lib/privacy/deadlines';
import { AGENCY_COMPLAINT_BUSINESS_DAYS, DENIAL_CAUSES, buildResponseDraft, responseProblem } from '@/lib/privacy/response';
import { createDataSubjectRequest, extendDataSubjectRequest } from '@/modules/data-protection/services/requests.service';
import { isSubjectBlocked, releaseBlock, startBlock } from '@/modules/data-protection/services/blocks.service';
import { respondToDataSubjectRequest } from '@/modules/data-protection/services/response.service';

const COMPANY = 'company-a';
const NOW = new Date('2027-10-20T12:00:00Z');
type Row = Record<string, unknown>;

const request = (over: Row = {}) => ({
  id: 'r1', companyId: COMPANY, type: 'ACCESS', status: 'IN_PROGRESS', requesterName: 'Ana', requesterEmail: 'ana@test.cl', requesterRutClean: null,
  receivedAt: NOW, dueAt: computeDueDate(NOW), extendedUntil: null, identityVerifiedAt: NOW, resolvedAt: null, resolutionNote: null, responseSentAt: null, ...over,
});

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  jest.spyOn(prisma.company, 'findUnique').mockResolvedValue({ businessName: 'Chakra', email: 'contacto@chakra.cl' } as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('plantilla de respuesta', () => {
  it('una denegación siempre trae la causal y el aviso de reclamo ante la Agencia', () => {
    const draft = buildResponseDraft({ companyName: 'Chakra', requestType: 'ERASURE', kind: 'DENIED', cause: 'LEGAL_RETENTION', message: 'Debemos conservar tus facturas seis años.' });
    expect(draft.text).toContain(DENIAL_CAUSES.LEGAL_RETENTION);
    expect(draft.text).toContain(`${AGENCY_COMPLAINT_BUSINESS_DAYS} días hábiles`);
    expect(draft.text).toContain('Agencia de Protección de Datos Personales');
  });

  it('una respuesta acogida no lleva el aviso de reclamo', () => {
    const draft = buildResponseDraft({ companyName: 'Chakra', requestType: 'ACCESS', kind: 'FULFILLED', message: 'Te adjuntamos la copia de tus datos.' });
    expect(draft.text).not.toContain('Agencia');
  });

  it('exige mensaje suficiente y, si se deniega, una causal válida', () => {
    expect(responseProblem({ kind: 'FULFILLED', message: 'corto' })).toMatch(/mínimo/);
    expect(responseProblem({ kind: 'DENIED', message: 'Este es un mensaje suficientemente largo.' })).toMatch(/causal/);
    expect(responseProblem({ kind: 'DENIED', message: 'Este es un mensaje suficientemente largo.', cause: 'NO_DATA_HELD' })).toBeNull();
    expect(responseProblem({ kind: 'FULFILLED', message: 'Este es un mensaje suficientemente largo.' })).toBeNull();
  });
});

describe('plazo del bloqueo temporal', () => {
  it('un bloqueo se responde en 2 días hábiles; el resto, en 30 días corridos', () => {
    expect(computeDueDate(NOW, 'BLOCKING')).toEqual(addBusinessDays(NOW, 2));
    expect(computeDueDate(NOW, 'ACCESS').getTime() - NOW.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('un bloqueo no admite prórroga', async () => {
    jest.spyOn(prisma.dataSubjectRequest, 'findFirst').mockResolvedValue(request({ type: 'BLOCKING' }) as never);
    await expect(extendDataSubjectRequest(COMPANY, 'r1', { extendedUntil: new Date('2027-11-30T12:00:00Z'), reason: 'Necesitamos más tiempo para revisar' })).rejects.toThrow(/no admite prórroga/);
  });

  it('pedir un bloqueo lo aplica desde ese momento, dentro de la empresa', async () => {
    jest.spyOn(prisma.dataSubjectRequest, 'create').mockImplementation((async ({ data }: { data: Row }) => ({ id: 'r9', ...data })) as never);
    jest.spyOn(prisma.dataSubjectBlock, 'findFirst').mockResolvedValue(null);
    const create = jest.spyOn(prisma.dataSubjectBlock, 'create').mockResolvedValue({ id: 'b1' } as never);
    await createDataSubjectRequest(COMPANY, { type: 'BLOCKING', requesterName: 'Ana', requesterEmail: 'ANA@test.cl' }, 'PUBLIC_FORM');
    expect((create.mock.calls[0]![0] as { data: Row }).data).toMatchObject({ companyId: COMPANY, email: 'ana@test.cl', requestId: 'r9' });
  });
});

describe('bloqueo temporal', () => {
  it('consulta solo bloqueos vigentes de la empresa, por correo en minúsculas o RUT', async () => {
    const find = jest.spyOn(prisma.dataSubjectBlock, 'findFirst').mockResolvedValue({ id: 'b1' } as never);
    expect(await isSubjectBlocked(COMPANY, { email: ' Ana@Test.cl ', rutClean: '123456785' })).toBe(true);
    expect((find.mock.calls[0]![0] as { where: Row }).where).toEqual({ companyId: COMPANY, releasedAt: null, OR: [{ email: 'ana@test.cl' }, { rutClean: '123456785' }] });
  });

  it('sin identificadores no consulta nada', async () => {
    const find = jest.spyOn(prisma.dataSubjectBlock, 'findFirst');
    expect(await isSubjectBlocked(COMPANY, {})).toBe(false);
    expect(find).not.toHaveBeenCalled();
  });

  it('no duplica un bloqueo vigente', async () => {
    jest.spyOn(prisma.dataSubjectBlock, 'findFirst').mockResolvedValue({ id: 'b1' } as never);
    const create = jest.spyOn(prisma.dataSubjectBlock, 'create');
    expect(await startBlock(COMPANY, { email: 'ana@test.cl', reason: 'x' })).toEqual({ id: 'b1' });
    expect(create).not.toHaveBeenCalled();
  });

  it('levantar un bloqueo ajeno o ya levantado falla', async () => {
    const update = jest.spyOn(prisma.dataSubjectBlock, 'updateMany').mockResolvedValue({ count: 0 });
    await expect(releaseBlock(COMPANY, 'b1', 'u1')).rejects.toThrow(/no existe/);
    expect((update.mock.calls[0]![0] as { where: Row }).where).toEqual({ id: 'b1', companyId: COMPANY, releasedAt: null });
  });
});

describe('responder al titular', () => {
  const ok = 'Te entregamos copia de tus datos adjunta a este mensaje.';

  it('envía al correo de la solicitud, deja la prueba y cierra', async () => {
    jest.spyOn(prisma.dataSubjectRequest, 'findFirst').mockResolvedValue(request() as never);
    (sendEmail as jest.Mock).mockResolvedValue({ status: 'sent', provider: 'brevo' });
    const update = jest.spyOn(prisma.dataSubjectRequest, 'updateMany').mockResolvedValue({ count: 1 });
    await respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'FULFILLED', message: ok });
    expect((sendEmail as jest.Mock).mock.calls[0]![0]).toMatchObject({ to: 'ana@test.cl', companyId: COMPANY });
    const call = update.mock.calls[0]![0] as { where: Row; data: Row };
    expect(call.where).toEqual({ id: 'r1', companyId: COMPANY, responseSentAt: null });
    expect(call.data).toMatchObject({ status: 'RESOLVED', responseTo: 'ana@test.cl', responseDelivery: 'sent' });
    expect(call.data.responseBody).toContain(ok);
  });

  it('una denegación queda como rechazada, con su causal', async () => {
    jest.spyOn(prisma.dataSubjectRequest, 'findFirst').mockResolvedValue(request() as never);
    (sendEmail as jest.Mock).mockResolvedValue({ status: 'sent', provider: 'brevo' });
    const update = jest.spyOn(prisma.dataSubjectRequest, 'updateMany').mockResolvedValue({ count: 1 });
    await respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'DENIED', cause: 'LEGAL_RETENTION', message: 'Debemos conservar tus facturas por obligación legal.' }).catch(() => undefined);
    expect((update.mock.calls[0]![0] as { data: Row }).data).toMatchObject({ status: 'REJECTED', denialCause: 'LEGAL_RETENTION' });
  });

  it('si el correo no sale, no se cierra ni se guarda como enviada', async () => {
    jest.spyOn(prisma.dataSubjectRequest, 'findFirst').mockResolvedValue(request() as never);
    const update = jest.spyOn(prisma.dataSubjectRequest, 'updateMany');
    for (const status of ['failed', 'logged']) {
      (sendEmail as jest.Mock).mockResolvedValue({ status, provider: 'none' });
      await expect(respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'FULFILLED', message: ok })).rejects.toThrow(/correo|proveedor/);
    }
    expect(update).not.toHaveBeenCalled();
  });

  it('no entrega datos sin identidad verificada, pero sí permite negar por no poder verificarla', async () => {
    jest.spyOn(prisma.dataSubjectRequest, 'findFirst').mockResolvedValue(request({ identityVerifiedAt: null }) as never);
    (sendEmail as jest.Mock).mockResolvedValue({ status: 'sent', provider: 'brevo' });
    jest.spyOn(prisma.dataSubjectRequest, 'updateMany').mockResolvedValue({ count: 1 });
    await expect(respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'FULFILLED', message: ok })).rejects.toThrow(/verifica la identidad/);
    expect(sendEmail).not.toHaveBeenCalled();
    await respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'DENIED', cause: 'IDENTITY_NOT_VERIFIED', message: 'No pudimos comprobar que seas el titular.' }).catch(() => undefined);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('no responde dos veces ni una solicitud ajena', async () => {
    const find = jest.spyOn(prisma.dataSubjectRequest, 'findFirst').mockResolvedValue(request({ responseSentAt: NOW }) as never);
    await expect(respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'FULFILLED', message: ok })).rejects.toThrow(/ya tiene una respuesta/);
    find.mockResolvedValue(null);
    await expect(respondToDataSubjectRequest(COMPANY, 'r1', 'u1', { kind: 'FULFILLED', message: ok })).rejects.toThrow(/no encontrada/);
    expect((find.mock.calls[0]![0] as { where: Row }).where).toEqual({ id: 'r1', companyId: COMPANY });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
