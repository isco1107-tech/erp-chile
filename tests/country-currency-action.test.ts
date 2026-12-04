/**
 * País, moneda base e impuesto: cualquier empresa los elige (no depende de
 * Multimoneda), pero solo un Dueño o Administrador (`settings:company`).
 */
jest.mock('jose', () => ({ jwtVerify: jest.fn(), SignJWT: jest.fn() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/observability', () => ({ captureException: jest.fn() }));
jest.mock('@/lib/auth/audit', () => ({ createAuditLog: jest.fn() }));
jest.mock('@/lib/auth/guards', () => ({ ...jest.requireActual('@/lib/auth/guards'), requireAuthWithPermission: jest.fn() }));
jest.mock('@/modules/currency/services/country.service', () => ({
  ...jest.requireActual('@/modules/currency/services/country.service'),
  saveCountryCurrency: jest.fn(async () => ({ frozenFrom: null })),
}));

import { saveCountryCurrencyAction } from '@/modules/currency/actions/country.actions';
import { AuthError, requireAuthWithPermission } from '@/lib/auth/guards';
import { BaseCurrencyConfirmationRequiredError, saveCountryCurrency } from '@/modules/currency/services/country.service';
import { MODULE_KEYS, type CompanyFeatureFlags } from '@/lib/auth/modules';

const requireAuth = requireAuthWithPermission as jest.Mock;
const save = saveCountryCurrency as jest.Mock;
const noModules = Object.fromEntries(MODULE_KEYS.map((key) => [key, false])) as CompanyFeatureFlags;

beforeEach(() => {
  jest.clearAllMocks();
  requireAuth.mockResolvedValue({ id: 'u1', email: 'a@b.c', companyId: 'co1', features: noModules });
});

it('guarda el país aunque la empresa no tenga Multimoneda', async () => {
  const result = await saveCountryCurrencyAction({ countryCode: 'MX', baseCurrency: 'MXN', taxName: 'IVA', taxRatePercent: 16 });
  expect(result.success).toBe(true);
  expect(requireAuth).toHaveBeenCalledWith('settings:company');
  expect(save).toHaveBeenCalledWith('co1', { countryCode: 'MX', baseCurrency: 'MXN', taxName: 'IVA', taxRatePercent: 16 }, { userId: 'u1', userEmail: 'a@b.c', acceptFrozenHistory: undefined });
});

it('sin permiso de configurar la empresa no guarda nada', async () => {
  requireAuth.mockRejectedValue(new AuthError('No tienes permisos para realizar esta acción', 403));
  const result = await saveCountryCurrencyAction({ countryCode: 'MX', baseCurrency: 'MXN', taxName: 'IVA', taxRatePercent: 16 });
  expect(result.success).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it('rechaza un país que no existe', async () => {
  const result = await saveCountryCurrencyAction({ countryCode: 'XX', baseCurrency: 'MXN', taxName: 'IVA', taxRatePercent: 16 });
  expect(result).toEqual({ success: false, error: 'País no reconocido' });
  expect(save).not.toHaveBeenCalled();
});

it('con datos guardados pide confirmar y deja el mensaje al usuario', async () => {
  save.mockRejectedValueOnce(new BaseCurrencyConfirmationRequiredError());
  const result = await saveCountryCurrencyAction({ countryCode: 'US', baseCurrency: 'USD', taxName: 'Sales tax', taxRatePercent: 7 });
  expect(result.success).toBe(false);
  expect(result.success === false && result.error).toContain('Confirma el cambio');
});

it('pasa la confirmación del historial congelado al servicio y la deja en la bitácora', async () => {
  save.mockResolvedValueOnce({ frozenFrom: 'CLP' });
  const result = await saveCountryCurrencyAction({ countryCode: 'US', baseCurrency: 'USD', taxName: 'Sales tax', taxRatePercent: 7, acceptFrozenHistory: true });
  expect(result.success).toBe(true);
  expect(save).toHaveBeenCalledWith('co1', { countryCode: 'US', baseCurrency: 'USD', taxName: 'Sales tax', taxRatePercent: 7 }, { userId: 'u1', userEmail: 'a@b.c', acceptFrozenHistory: true });
  const { createAuditLog } = jest.requireMock('@/lib/auth/audit');
  expect(createAuditLog).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ baseCurrencyChangedFrom: 'CLP', historyFrozen: true }) }));
});
