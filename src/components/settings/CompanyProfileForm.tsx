'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Company } from '@prisma/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AddressAutocomplete } from '@/components/ui/AddressAutocomplete';
import { useT } from '@/components/i18n/I18nProvider';
import { useConfirm } from '@/components/ui/confirm-provider';
import { countryName } from '@/lib/country';
import type { PlaceDetails } from '@/lib/places/google-places';
import { IdentityFields, identityFromStored, type IdentityFieldsValue } from '@/components/ui/IdentityFields';
import { updateCompanyProfileAction, updateCompanySettingsAction } from '@/lib/actions/company';
import { extractBrandPalette } from '@/lib/branding/extract-color';
import type { CompanySettingsView } from '@/lib/services/company.service';

interface CompanyProfileFormProps {
  company: Company;
  settings: CompanySettingsView;
  /** Fuera de Chile «Comuna» pasa a ser distrito o municipio (el identificador tributario lo resuelve `IdentityFields` con el país). */
  isChile: boolean;
  countryCode: string;
}

async function uploadLogo(file: File, brandPalette: string[]): Promise<string> {
  const form = new FormData();
  form.append('kind', 'logo');
  form.append('file', file);
  if (brandPalette.length > 0) form.append('brandPalette', JSON.stringify(brandPalette));
  const res = await fetch('/api/branding/upload', { method: 'POST', body: form });
  const json = await res.json();
  if (!json.success) throw new Error(json.error ?? 'No se pudo subir la imagen');
  return json.data.url as string;
}

export default function CompanyProfileForm({ company, settings, isChile, countryCode }: CompanyProfileFormProps) {
  const t = useT();
  const router = useRouter();
  const confirm = useConfirm();
  // El país de la empresa se cambia aquí mismo (solo el país: moneda base e impuesto se ajustan en «País y moneda base»).
  const [taxId, setTaxId] = useState<IdentityFieldsValue>(() =>
    identityFromStored('COMPANY', { country: settings.countryCode, type: company.taxIdType, number: company.rut })
  );
  const [email, setEmail] = useState(company.email ?? '');
  const [businessName, setBusinessName] = useState(company.businessName);
  const [giro, setGiro] = useState(company.giro ?? '');
  const [address, setAddress] = useState(company.address ?? '');
  const [comuna, setComuna] = useState(company.comuna ?? '');
  const [ciudad, setCiudad] = useState(company.ciudad ?? '');
  const [region, setRegion] = useState(company.region ?? '');
  const [postalCode, setPostalCode] = useState(company.postalCode ?? '');
  // Ubicación de Google: se guarda solo si la dirección salió de una sugerencia
  // y se descarta si después se reescribe a mano (ya no corresponde al punto).
  const [location, setLocation] = useState<{ latitude: number; longitude: number; placeId: string | null } | null>(
    company.latitude != null && company.longitude != null ? { latitude: company.latitude, longitude: company.longitude, placeId: company.googlePlaceId } : null
  );

  function applyPlace(place: PlaceDetails) {
    if (place.address) setAddress(place.address);
    setComuna(place.comuna);
    setCiudad(place.ciudad);
    setRegion(place.region);
    setPostalCode(place.postalCode);
    setLocation(place.latitude != null && place.longitude != null ? { latitude: place.latitude, longitude: place.longitude, placeId: place.placeId } : null);
    toast.success(t('address.filled'));
  }
  const [phone, setPhone] = useState(company.phone ?? '');
  const [logoUrl, setLogoUrl] = useState(company.logoUrl ?? '');
  const [brandPalette, setBrandPalette] = useState<string[]>(company.brandPalette ?? []);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [actividadEconomicaCodigo, setActividadEconomicaCodigo] = useState(company.actividadEconomicaCodigo ?? '');
  const [saving, setSaving] = useState(false);

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const detectedPalette = await extractBrandPalette(file);
      const url = await uploadLogo(file, detectedPalette);
      setLogoUrl(url);
      setBrandPalette(detectedPalette);
      toast.success(detectedPalette.length > 0 ? 'Logo actualizado — panel personalizado con su paleta' : 'Logo actualizado');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo subir el logo');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }
  const [industryType, setIndustryType] = useState(settings.industryType);
  const [allowNegativeStock, setAllowNegativeStock] = useState(settings.allowNegativeStock);
  const [ppmRate, setPpmRate] = useState(String(settings.ppmRateBasisPoints / 100));
  const [retentionRate, setRetentionRate] = useState(String(settings.honorariumRetentionBps / 100));
  const [fiscalYear, setFiscalYear] = useState(String(settings.fiscalYear));
  const [noApprovalThreshold, setNoApprovalThreshold] = useState(settings.purchaseApprovalThreshold == null);
  const [approvalThreshold, setApprovalThreshold] = useState(settings.purchaseApprovalThreshold ?? 0);
  const [siiApiEnabled, setSiiApiEnabled] = useState(Boolean(settings.siiApiEnabled));
  const [siiApiBaseUrl, setSiiApiBaseUrl] = useState(settings.siiApiBaseUrl ?? '');
  // La credencial real nunca vuelve del servidor (ver CompanySettingsView):
  // el campo arranca vacío y solo se envía si el usuario escribe un valor
  // nuevo o pide quitar el guardado explícitamente.
  const [siiApiKey, setSiiApiKey] = useState('');
  const [siiApiKeySet, setSiiApiKeySet] = useState(settings.siiApiKeySet);
  const [siiApiKeyCleared, setSiiApiKeyCleared] = useState(false);
  const [siiApiSecret, setSiiApiSecret] = useState('');
  const [siiApiSecretSet, setSiiApiSecretSet] = useState(settings.siiApiSecretSet);
  const [siiApiSecretCleared, setSiiApiSecretCleared] = useState(false);
  const [showSiiSecret, setShowSiiSecret] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const toChile = taxId.country === 'CL';
    if (taxId.country !== countryCode && (countryCode === 'CL') !== toChile) {
      const ok = await confirm({
        title: toChile ? t('country.enterChileTitle') : t('country.leaveChileTitle', { country: countryName(taxId.country) }),
        description: toChile ? t('country.enterChileDescription') : t('country.leaveChileDescription'),
        confirmLabel: t('country.confirm'),
        destructive: false,
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const result = await updateCompanyProfileAction({
        rut: taxId.number,
        taxIdType: taxId.type,
        countryCode: taxId.country,
        email: email.trim() || undefined,
        businessName,
        giro: giro || undefined,
        address: address || undefined,
        comuna: comuna || undefined,
        ciudad: ciudad || undefined,
        region: region || undefined,
        postalCode: postalCode || undefined,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        googlePlaceId: location?.placeId ?? null,
        phone: phone || undefined,
        logoUrl: logoUrl || undefined,
        actividadEconomicaCodigo: actividadEconomicaCodigo || undefined,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const settingsResult = await updateCompanySettingsAction({
        industryType,
        allowNegativeStock,
        ppmRateBasisPoints: Math.round(Number(ppmRate) * 100),
        honorariumRetentionBps: Math.round(Number(retentionRate) * 100),
        fiscalYear: Number(fiscalYear),
        purchaseApprovalThreshold: noApprovalThreshold ? null : approvalThreshold,
        siiApiEnabled,
        siiApiBaseUrl: siiApiBaseUrl.trim() || null,
        // undefined = no tocar la credencial guardada (nunca viajó al cliente
        // para poder reenviarla tal cual). null = quitarla explícitamente.
        siiApiKey: siiApiKey.trim() ? siiApiKey.trim() : siiApiKeyCleared ? null : undefined,
        siiApiSecret: siiApiSecret.trim() ? siiApiSecret.trim() : siiApiSecretCleared ? null : undefined,
      });
      if (!settingsResult.success) {
        toast.error(settingsResult.error);
        return;
      }
      setSiiApiKeySet(settingsResult.data.siiApiKeySet);
      setSiiApiSecretSet(settingsResult.data.siiApiSecretSet);
      setSiiApiKey('');
      setSiiApiSecret('');
      setSiiApiKeyCleared(false);
      setSiiApiSecretCleared(false);
      toast.success(result.message ?? 'Perfil actualizado');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-4 rounded-xl border border-border p-4">
      <p className="text-sm text-muted-foreground">
        Estos datos se utilizan en el encabezado de las facturas y documentos tributarios electrónicos.
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="businessName">Razón Social</Label>
          <Input id="businessName" value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
        </div>
        <div className="sm:col-span-2">
          <IdentityFields
            subject="COMPANY"
            idPrefix="company-tax"
            countryLabel="País de la empresa"
            value={taxId}
            onChange={setTaxId}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Al cambiar el país, escribe el identificador tributario de ese país. La moneda base y el impuesto se ajustan en «País y moneda base». En Chile el identificador es el RUT del emisor.
          </p>
        </div>
        <div>
          <Label htmlFor="company-email">Correo de la empresa</Label>
          <Input id="company-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="giro">Giro Comercial</Label>
          <Input id="giro" value={giro} onChange={(e) => setGiro(e.target.value)} placeholder="Ej: Venta al por menor de..." />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="address">Dirección</Label>
          <AddressAutocomplete
            id="address"
            value={address}
            country={countryCode}
            onChange={(value) => {
              setAddress(value);
              setLocation(null);
            }}
            onSelect={applyPlace}
          />
          {location && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              {t('address.located')} · {t('address.viewOnMap')}
            </a>
          )}
        </div>
        <div>
          <Label htmlFor="comuna">{isChile ? 'Comuna' : 'Distrito / municipio'}</Label>
          <Input id="comuna" value={comuna} onChange={(e) => setComuna(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ciudad">Ciudad</Label>
          <Input id="ciudad" value={ciudad} onChange={(e) => setCiudad(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="region">{isChile ? 'Región' : 'Región / estado / provincia'}</Label>
          <Input id="region" value={region} onChange={(e) => setRegion(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="postalCode">Código postal</Label>
          <Input id="postalCode" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} maxLength={20} />
        </div>
        <div>
          <Label htmlFor="phone">Teléfono</Label>
          <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="actividadEconomicaCodigo">{isChile ? 'Código Actividad Económica' : 'Código de actividad económica (opcional)'}</Label>
          <Input id="actividadEconomicaCodigo" value={actividadEconomicaCodigo} onChange={(e) => setActividadEconomicaCodigo(e.target.value)} />
        </div>
      </div>

      <div>
        <Label>Logo de la empresa</Label>
        <div className="mt-1 flex items-center gap-3">
          <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/40">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="Logo de la empresa" className="size-full object-contain" />
            ) : (
              <span className="text-xs text-muted-foreground">Sin logo</span>
            )}
          </div>
          <div className="space-y-1">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={handleLogoChange}
            />
            <Button type="button" size="sm" variant="outline" disabled={uploadingLogo} onClick={() => logoInputRef.current?.click()}>
              {uploadingLogo ? 'Subiendo...' : logoUrl ? 'Cambiar logo' : 'Subir logo'}
            </Button>
            <p className="text-xs text-muted-foreground">PNG, JPG, WEBP o GIF, hasta 5 MB. Se usa en el menú, documentos y como marca de agua del panel.</p>
            {brandPalette.length > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  {brandPalette.map((hex) => (
                    <span key={hex} className="inline-block size-3.5 rounded-full border border-border" style={{ backgroundColor: hex }} />
                  ))}
                </span>
                Paleta detectada en tu logo: la usamos para el texto, los acentos y los gráficos del panel.
              </p>
            )}
          </div>
        </div>
      </div>

      <Button type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar Cambios'}</Button>
      <div className="border-t border-border pt-4">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase mb-3">Configuración operativa y tributaria</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div><Label htmlFor="industryType">Industria</Label><select id="industryType" className="h-10 w-full rounded-xl border border-input bg-muted px-3 text-sm text-foreground" value={industryType} onChange={(e) => setIndustryType(e.target.value as typeof industryType)}><option value="SERVICES">Servicios</option><option value="COMMERCE">Comercio</option><option value="DISTRIBUTION">Distribución</option><option value="RETAIL">Retail</option><option value="LIGHT_MANUFACTURING">Manufactura ligera</option></select></div>
          <div><Label htmlFor="ppmRate">Tasa PPM (%)</Label><Input id="ppmRate" type="number" min="0" max="100" step="0.01" value={ppmRate} onChange={(e) => setPpmRate(e.target.value)} /></div>
          <div><Label htmlFor="retentionRate">Retención honorarios (%)</Label><Input id="retentionRate" type="number" min="0" max="100" step="0.01" value={retentionRate} onChange={(e) => setRetentionRate(e.target.value)} /></div>
          <div><Label htmlFor="fiscalYear">Año fiscal</Label><Input id="fiscalYear" type="number" min="2020" max="2100" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} /></div>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={allowNegativeStock} onChange={(e) => setAllowNegativeStock(e.target.checked)} /> Permitir ventas con stock negativo</label>

        <div className="mt-4 border-t border-border pt-4">
          <Label htmlFor="approvalThreshold">Umbral de aprobación de compras</Label>
          <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={noApprovalThreshold} onChange={(e) => setNoApprovalThreshold(e.target.checked)} />
            Sin umbral (ninguna compra requiere aprobación)
          </label>
          {!noApprovalThreshold && (
            <>
              <CurrencyInput id="approvalThreshold" className="mt-1.5 max-w-xs" value={approvalThreshold} onChange={setApprovalThreshold} />
              <p className="mt-1 text-xs text-muted-foreground">
                Compras emitidas por sobre este monto quedan pendientes de aprobación (Dueño/Administrador) antes de afectar inventario.
              </p>
            </>
          )}
        </div>

        <div className="mt-4 border-t border-border pt-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">Integración API del SII</p>
              <p className="text-xs text-muted-foreground">Credenciales propias por empresa para conectar con el servicio SII desde esta plataforma.</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={siiApiEnabled} onChange={(e) => setSiiApiEnabled(e.target.checked)} />
              Activada
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="siiApiBaseUrl">URL base de la API</Label>
              <Input
                id="siiApiBaseUrl"
                type="url"
                value={siiApiBaseUrl}
                onChange={(e) => setSiiApiBaseUrl(e.target.value)}
                placeholder="https://api.sii.cl/...."
              />
            </div>
            <div>
              <Label htmlFor="siiApiKey">API Key</Label>
              <Input
                id="siiApiKey"
                value={siiApiKey}
                onChange={(e) => { setSiiApiKey(e.target.value); setSiiApiKeyCleared(false); }}
                placeholder={siiApiKeySet && !siiApiKeyCleared ? '•••••••• (guardada — escribe para reemplazar)' : 'Clave o token de acceso'}
              />
              {siiApiKeySet && !siiApiKeyCleared && (
                <button type="button" className="mt-1 text-xs text-muted-foreground underline" onClick={() => { setSiiApiKeyCleared(true); setSiiApiKey(''); }}>
                  Quitar credencial guardada
                </button>
              )}
              {siiApiKeyCleared && <p className="mt-1 text-xs text-amber-600">Se quitará al guardar.</p>}
            </div>
            <div>
              <Label htmlFor="siiApiSecret">API Secret</Label>
              <div className="relative">
                <Input
                  id="siiApiSecret"
                  type={showSiiSecret ? 'text' : 'password'}
                  value={siiApiSecret}
                  onChange={(e) => { setSiiApiSecret(e.target.value); setSiiApiSecretCleared(false); }}
                  placeholder={siiApiSecretSet && !siiApiSecretCleared ? '•••••••• (guardada)' : 'Secreto o contraseña'}
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground"
                  onClick={() => setShowSiiSecret((v) => !v)}
                >
                  {showSiiSecret ? 'Ocultar' : 'Ver'}
                </button>
              </div>
              {siiApiSecretSet && !siiApiSecretCleared && (
                <button type="button" className="mt-1 text-xs text-muted-foreground underline" onClick={() => { setSiiApiSecretCleared(true); setSiiApiSecret(''); }}>
                  Quitar credencial guardada
                </button>
              )}
              {siiApiSecretCleared && <p className="mt-1 text-xs text-amber-600">Se quitará al guardar.</p>}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Estas credenciales quedan asociadas a la empresa actual y cifradas en la base de datos. No compartas la API Secret con otros usuarios ni la uses fuera del contexto autorizado.
          </p>
        </div>
      </div>
    </form>
  );
}
