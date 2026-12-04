import { buildIssue, errorFingerprint, reportErrorToGithub, sanitizeForIssue } from '@/lib/observability/github-issues';

describe('Puente error → GitHub issue', () => {
  it('sanea correos, RUT, ids, números largos y tokens antes de publicar', () => {
    const texto = sanitizeForIssue(
      'Falla con ana@empresa.cl rut 12.345.678-5 id 3f2b8c1e-1a2b-4c3d-8e9f-0123456789ab folio 1234567 key ABCDEFGHIJKLMNOPQRSTUVWXYZabcd',
    );
    expect(texto).not.toMatch(/ana@empresa\.cl|12\.345\.678|3f2b8c1e|1234567|ABCDEFGHIJKLMNOPQRSTUVWXYZabcd/);
    expect(texto).toContain('[correo]');
    expect(texto).toContain('[rut]');
  });

  it('la huella no cambia con ids ni números, pero sí con otro módulo', () => {
    const base = { level: 'error' as const, module: 'ventas', message: 'Folio 123456 no disponible' };
    expect(errorFingerprint(base)).toBe(errorFingerprint({ ...base, message: 'Folio 987654 no disponible' }));
    expect(errorFingerprint(base)).not.toBe(errorFingerprint({ ...base, module: 'dte' }));
  });

  it('el issue lleva la marca de la huella y no lleva companyId ni extra', () => {
    const { title, body } = buildIssue({ level: 'error', module: 'ventas', message: 'Boom', error: new Error('Boom') }, 'abc123def456');
    expect(title).toContain('[auto-fix] ventas');
    expect(body).toContain('err:abc123def456');
    expect(body).not.toMatch(/companyId|userId/);
  });

  it('sin variables o fuera de producción no hace ninguna llamada de red', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await reportErrorToGithub({ level: 'error', module: 'ventas', message: 'Boom' });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
