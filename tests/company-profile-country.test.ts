const companyUpdate = jest.fn();
const settingsUpsert = jest.fn();
const settingsFind = jest.fn();
const companyFind = jest.fn();
const transaction = jest.fn(async (ops: unknown[]) => Promise.all(ops));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    company: { update: (a: unknown) => companyUpdate(a), findUnique: (a: unknown) => companyFind(a) },
    companySettings: { findUnique: (a: unknown) => settingsFind(a), upsert: (a: unknown) => settingsUpsert(a) },
    $transaction: (ops: unknown[]) => transaction(ops),
  },
}));

import { updateCompanyProfile } from '@/lib/services/company.service';

const base = { rut: '', businessName: 'Empresa SA' };

beforeEach(() => {
  jest.clearAllMocks();
  companyUpdate.mockResolvedValue({ id: 'c1' });
  settingsUpsert.mockResolvedValue({});
  companyFind.mockResolvedValue({ rut: null });
});

describe('updateCompanyProfile: país de la empresa', () => {
  it('sin countryCode no toca la configuración del país', async () => {
    settingsFind.mockResolvedValue({ countryCode: 'AR' });
    await updateCompanyProfile('c1', base);
    expect(settingsUpsert).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('cambia SOLO el país al salir de Chile (moneda e impuesto intactos)', async () => {
    settingsFind.mockResolvedValue({ countryCode: 'CL' });
    await updateCompanyProfile('c1', { ...base, countryCode: 'PE' });
    expect(settingsUpsert).toHaveBeenCalledWith({ where: { companyId: 'c1' }, create: { companyId: 'c1', countryCode: 'PE' }, update: { countryCode: 'PE' } });
  });

  it('al entrar a Chile fija el IVA del 19% (no editable)', async () => {
    settingsFind.mockResolvedValue({ countryCode: 'AR' });
    await updateCompanyProfile('c1', { ...base, countryCode: 'CL' });
    expect(settingsUpsert.mock.calls[0][0].update).toEqual({ countryCode: 'CL', taxName: 'IVA', taxRateBps: 1900 });
  });

  it('valida el identificador con el país NUEVO y no cambia nada si falla', async () => {
    settingsFind.mockResolvedValue({ countryCode: 'CL' });
    await expect(updateCompanyProfile('c1', { ...base, rut: '12.345.678-5', taxIdType: 'RUT', countryCode: 'AR' })).rejects.toThrow();
    expect(companyUpdate).not.toHaveBeenCalled();
    expect(settingsUpsert).not.toHaveBeenCalled();
  });

  it('rechaza un país que no existe', async () => {
    settingsFind.mockResolvedValue({ countryCode: 'CL' });
    await expect(updateCompanyProfile('c1', { ...base, countryCode: 'XX' })).rejects.toThrow('País no reconocido');
  });
});
