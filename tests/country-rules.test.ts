import { CHILE_ONLY_FEATURES, DEFAULT_FEATURES, withCountryRules, type CompanyFeatureFlags } from '@/lib/auth/modules';
import { allCountryCodes, countryName, isChileCountry, isCountryCode } from '@/lib/country';
import { buildAvailableWorkspaceNav } from '@/lib/navigation/workspace-nav';
import { ALL_PERMISSIONS } from '@/lib/auth/permissions';
import { MODULE_KEYS } from '@/lib/auth/modules';

const ALL_ON = Object.fromEntries(MODULE_KEYS.map((key) => [key, true])) as CompanyFeatureFlags;

describe('país de la empresa', () => {
  it('solo Chile activa lo tributario chileno', () => {
    expect(isChileCountry('CL')).toBe(true);
    expect(isChileCountry(undefined)).toBe(true); // empresas anteriores al campo
    expect(isChileCountry('MX')).toBe(false);
  });

  it('reconoce códigos ISO y da el nombre en español', () => {
    expect(isCountryCode('AR')).toBe(true);
    expect(isCountryCode('XX')).toBe(false);
    expect(countryName('MX')).toBe('México');
    expect(allCountryCodes()).toContain('CL');
  });

  it('fuera de Chile se apagan honorarios y remuneraciones sin tocar el resto', () => {
    const features = { ...DEFAULT_FEATURES, ...ALL_ON };
    const outside = withCountryRules(features, false);
    for (const key of CHILE_ONLY_FEATURES) expect(outside[key]).toBe(false);
    expect(outside.hasInventory).toBe(true);
    expect(outside.hasTreasury).toBe(true);
    expect(withCountryRules(features, true)).toBe(features);
  });

  it('el menú oculta F29 y RCV fuera de Chile y los muestra en Chile', () => {
    const ids = (isChile: boolean) => buildAvailableWorkspaceNav({ permissions: ALL_PERMISSIONS, features: ALL_ON, isChile }).flatMap((g) => g.links.map((l) => l.id));
    expect(ids(true)).toEqual(expect.arrayContaining(['reports-f29', 'reports-rcv']));
    expect(ids(false)).not.toContain('reports-f29');
    expect(ids(false)).not.toContain('reports-rcv');
    expect(ids(false)).toContain('reports');
  });
});
