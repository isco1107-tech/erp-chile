import { prisma } from '@/lib/prisma';
import type { Company, CompanySettings } from '@prisma/client';
import { defaultDocumentKind, validateIdentity } from '@/lib/identity/documents';
import { CHILE, isCountryCode } from '@/lib/country';
import { isValidIpAllowlistEntry } from '@/lib/auth/ip-allowlist';
import { encryptSiiCredential } from '@/lib/sii/crypto';

export interface CompanyProfileInput {
  /** Identificador tributario de la empresa (RUT en Chile; el de su país en el resto). */
  rut: string;
  /** Tipo del identificador (clave de `identity/documents`); sin valor, el principal del país. */
  taxIdType?: string;
  /**
   * País de la empresa (ISO alfa-2). Sin valor, no cambia. Cambiarlo NO toca la moneda base ni el
   * impuesto (salvo al entrar a Chile, donde el impuesto es el IVA del SII); el identificador se valida con el país nuevo.
   */
  countryCode?: string;
  email?: string;
  businessName: string;
  giro?: string;
  address?: string;
  comuna?: string;
  ciudad?: string;
  region?: string;
  postalCode?: string;
  /** Punto de Google Places; `null` = la dirección se escribió a mano (se borra el anterior). */
  latitude?: number | null;
  longitude?: number | null;
  googlePlaceId?: string | null;
  phone?: string;
  logoUrl?: string;
  backgroundUrl?: string | null;
  actividadEconomicaCodigo?: string;
}

export async function getCompanyProfile(companyId: string): Promise<Company | null> {
  return prisma.company.findUnique({ where: { id: companyId } });
}

export async function updateCompanyProfile(companyId: string, input: CompanyProfileInput): Promise<Company> {
  // El país sale de la configuración de la empresa, nunca del formulario.
  const settings = await prisma.companySettings.findUnique({ where: { companyId }, select: { countryCode: true } });
  const currentCountry = settings?.countryCode ?? CHILE;
  if (input.countryCode !== undefined && !isCountryCode(input.countryCode)) throw new Error('País no reconocido');
  const country = input.countryCode ?? currentCountry;
  const countryChanged = country !== currentCountry;
  // Una empresa creada sin identificador tributario puede seguir sin él; si lo escribe, se valida.
  const current = await prisma.company.findUnique({ where: { id: companyId }, select: { rut: true } });
  const blank = !input.rut.trim();
  if (blank && country === CHILE && current?.rut) throw new Error('El RUT de la empresa es obligatorio');
  const taxIdType = input.taxIdType ?? defaultDocumentKind(country, 'COMPANY').type;
  const taxId = blank ? null : validateIdentity(country, 'COMPANY', taxIdType, input.rut);
  if (taxId && !taxId.ok) throw new Error(taxId.error);
  const hasPoint = input.latitude != null && input.longitude != null;

  const updateCompany = prisma.company.update({
    where: { id: companyId },
    data: {
      rut: taxId?.ok ? taxId.formatted : null,
      taxIdType: taxId?.ok ? taxId.type : null,
      email: input.email || null,
      region: input.region,
      postalCode: input.postalCode,
      ...(input.latitude !== undefined || input.longitude !== undefined
        ? { latitude: hasPoint ? input.latitude : null, longitude: hasPoint ? input.longitude : null, googlePlaceId: hasPoint ? (input.googlePlaceId ?? null) : null }
        : {}),
      businessName: input.businessName,
      giro: input.giro,
      address: input.address,
      comuna: input.comuna,
      ciudad: input.ciudad,
      phone: input.phone,
      logoUrl: input.logoUrl,
      backgroundUrl: input.backgroundUrl,
      actividadEconomicaCodigo: input.actividadEconomicaCodigo,
    },
  });
  if (!countryChanged) return updateCompany;

  // País y perfil en un solo paso: si el identificador no valida, el país tampoco cambia.
  // Solo el país: la moneda base y la tasa de la empresa no se tocan (en Chile el impuesto es el IVA del 19%).
  const countryData = country === CHILE ? { countryCode: country, taxName: 'IVA', taxRateBps: 1900 } : { countryCode: country };
  const [company] = await prisma.$transaction([
    updateCompany,
    prisma.companySettings.upsert({ where: { companyId }, create: { companyId, ...countryData }, update: countryData }),
  ]);
  return company;
}

export interface CompanySettingsInput {
  industryType: 'SERVICES' | 'COMMERCE' | 'DISTRIBUTION' | 'RETAIL' | 'LIGHT_MANUFACTURING';
  allowNegativeStock: boolean;
  ppmRateBasisPoints: number;
  honorariumRetentionBps: number;
  fiscalYear: number;
  /** CLP entero. `null` = sin umbral (ninguna compra requiere aprobación). */
  purchaseApprovalThreshold: number | null;
  siiApiEnabled?: boolean;
  siiApiBaseUrl?: string | null;
  siiApiKey?: string | null;
  siiApiSecret?: string | null;
}

/**
 * Vista de `CompanySettings` segura para el cliente: `siiApiKey`/`siiApiSecret`
 * y las credenciales de Khipu, Brevo y ZapSign nunca viajan al navegador (ni
 * cifradas): su estado se consulta aparte (`getIntegrationsStatus`).
 * El valor real solo se descifra en el servidor, en el punto de uso
 * (`getCompanySiiApiConfig`), nunca para mostrarlo de vuelta en un formulario.
 */
export type CompanySettingsView = Omit<
  CompanySettings,
  'siiApiKey' | 'siiApiSecret' | 'khipuApiCredential' | 'brevoApiCredential' | 'zapsignApiCredential' | 'companySenderChallengeCredential'
> & {
  siiApiKeySet: boolean;
  siiApiSecretSet: boolean;
};

function toCompanySettingsView(settings: CompanySettings): CompanySettingsView {
  const { siiApiKey, siiApiSecret, khipuApiCredential, brevoApiCredential, zapsignApiCredential, companySenderChallengeCredential, ...rest } = settings;
  return { ...rest, siiApiKeySet: Boolean(siiApiKey), siiApiSecretSet: Boolean(siiApiSecret) };
}

export async function getCompanySettings(companyId: string): Promise<CompanySettingsView> {
  const settings = await prisma.companySettings.upsert({
    where: { companyId },
    update: {},
    create: { companyId },
  });
  return toCompanySettingsView(settings);
}

export async function updateCompanySettings(companyId: string, input: CompanySettingsInput): Promise<CompanySettingsView> {
  const data: CompanySettingsInput = { ...input };
  // Cadena vacía / no enviado ya se resolvió en la Server Action (trim -> null
  // = "borrar", undefined = "no tocar"): acá solo cifra lo que sí es un valor.
  if (data.siiApiKey) data.siiApiKey = encryptSiiCredential(data.siiApiKey);
  if (data.siiApiSecret) data.siiApiSecret = encryptSiiCredential(data.siiApiSecret);

  const settings = await prisma.companySettings.upsert({
    where: { companyId },
    update: data,
    create: { companyId, ...data },
  });
  return toCompanySettingsView(settings);
}

export interface IpAllowlistInput {
  enabled: boolean;
  entries: string[];
}

export async function updateIpAllowlist(companyId: string, input: IpAllowlistInput): Promise<CompanySettingsView> {
  const entries = [...new Set(input.entries.map((e) => e.trim()).filter(Boolean))];
  for (const entry of entries) {
    if (!isValidIpAllowlistEntry(entry)) throw new Error(`"${entry}" no es una IP ni un rango CIDR válido`);
  }
  // Activar sin ninguna entrada dejaría a toda la empresa —incluido el
  // Dueño— sin poder entrar en el siguiente login.
  if (input.enabled && entries.length === 0) {
    throw new Error('Agrega al menos una IP o rango antes de activar la restricción');
  }

  const settings = await prisma.companySettings.upsert({
    where: { companyId },
    update: { ipAllowlistEnabled: input.enabled, ipAllowlist: entries },
    create: { companyId, ipAllowlistEnabled: input.enabled, ipAllowlist: entries },
  });
  return toCompanySettingsView(settings);
}
