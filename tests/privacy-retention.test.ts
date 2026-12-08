import { prisma } from '@/lib/prisma';
import { RETENTION_RULES, retentionCutoff, runRetention } from '@/lib/privacy/retention';
import { buildBreachNotice } from '@/lib/privacy/incidents';

jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));

const NOW = new Date('2027-10-20T12:00:00Z');

afterEach(() => jest.restoreAllMocks());

describe('retención de datos personales', () => {
  it('calcula la fecha de corte restando meses', () => {
    expect(retentionCutoff(NOW, 24).toISOString().slice(0, 10)).toBe('2025-10-20');
    expect(retentionCutoff(NOW, 3).toISOString().slice(0, 10)).toBe('2027-07-20');
  });

  it('ninguna regla toca datos con obligación legal de conservación', () => {
    const keys = RETENTION_RULES.map((r) => r.key);
    expect(keys).toEqual(['webMessages', 'expiredInvitations', 'oldSessions', 'candidateTechnicalData']);
    for (const rule of RETENTION_RULES) expect(rule.months).toBeGreaterThanOrEqual(3);
  });

  it('en simulación solo cuenta: no elimina ni modifica nada', async () => {
    const counts = [
      jest.spyOn(prisma.webSiteMessage, 'count').mockResolvedValue(5),
      jest.spyOn(prisma.invitation, 'count').mockResolvedValue(2),
      jest.spyOn(prisma.userSession, 'count').mockResolvedValue(9),
      jest.spyOn(prisma.candidate, 'count').mockResolvedValue(1),
    ];
    const writes = [
      jest.spyOn(prisma.webSiteMessage, 'deleteMany'),
      jest.spyOn(prisma.invitation, 'deleteMany'),
      jest.spyOn(prisma.userSession, 'deleteMany'),
      jest.spyOn(prisma.candidate, 'updateMany'),
    ];
    const result = await runRetention({ execute: false, now: NOW });
    expect(result.executed).toBe(false);
    expect(result.rules.map((r) => r.affected)).toEqual([5, 2, 9, 1]);
    counts.forEach((c) => expect(c).toHaveBeenCalledTimes(1));
    writes.forEach((w) => expect(w).not.toHaveBeenCalled());
  });

  it('ejecutando, elimina solo lo anterior al corte de cada regla', async () => {
    const del = jest.spyOn(prisma.webSiteMessage, 'deleteMany').mockResolvedValue({ count: 3 });
    jest.spyOn(prisma.invitation, 'deleteMany').mockResolvedValue({ count: 0 });
    jest.spyOn(prisma.userSession, 'deleteMany').mockResolvedValue({ count: 0 });
    jest.spyOn(prisma.candidate, 'updateMany').mockResolvedValue({ count: 0 });
    const result = await runRetention({ execute: true, now: NOW });
    expect(result.rules[0]!.affected).toBe(3);
    expect(del.mock.calls[0]![0]).toEqual({ where: { createdAt: { lt: retentionCutoff(NOW, 24) } } });
  });
});

describe('aviso de brecha a los afectados', () => {
  it('trae qué pasó, qué datos, consecuencias y medidas, en lenguaje claro', () => {
    const notice = buildBreachNotice({
      companyName: 'Chakra', contactEmail: 'contacto@chakra.cl', description: 'Se accedió a una planilla sin autorización.',
      dataCategoriesAffected: 'nombre y correo', effectsDescription: 'podrías recibir correos engañosos', preventiveMeasures: 'cambiamos las claves y activamos doble factor',
    });
    for (const part of ['nombre y correo', 'correos engañosos', 'doble factor', 'contacto@chakra.cl']) expect(notice.text).toContain(part);
    expect(notice.subject).toContain('Chakra');
  });
});
