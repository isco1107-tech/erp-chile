'use client';

import Link from 'next/link';
import {
  sellerDeliveryMessage,
  type SellerInvitationDelivery,
} from '@/lib/supplier-portal/identity';
import { useEffect, useState, type FormEvent } from 'react';
import type { Contact } from '@prisma/client';
import { toast } from 'sonner';
import type { ContactListItem } from '@/modules/contacts/services/contacts.service';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { nativeSelectClass } from '@/components/ui/field-classes';
import {
  BANK_ACCOUNT_TYPES,
  BANK_ACCOUNT_TYPE_LABELS,
  CHILEAN_BANKS,
} from '@/lib/treasury/banks';
import { RutInput } from '@/components/ui/RutInput';
import { allCountryCodes, countryName } from '@/lib/country';
import { defaultDocumentKind, documentKindsFor } from '@/lib/identity/documents';
import { regions } from '@/lib/chile/locations';
import {
  bpsToInput,
  parseCommissionPercent,
} from '@/lib/consignment/commission';
import {
  contactCreateWithAccessSchema,
  contactUpdateSchema,
} from '@/modules/contacts/schema';
import {
  createContactAction,
  lookupCompanyInfoAction,
  updateContactAction,
} from '@/modules/contacts/actions/contacts.actions';
import type { CompanyLookupCandidate } from '@/modules/contacts/services/company-lookup.service';
import { listPriceListsAction } from '@/modules/sales/actions/price-lists.actions';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { AddressAutocomplete } from '@/components/ui/AddressAutocomplete';
import { matchChileRegionComuna } from '@/lib/places/chile-match';
import type { PlaceDetails } from '@/lib/places/google-places';

const EMPTY_FORM = {
  /** País del contacto (ISO alfa-2). Chile pide RUT; los demás, su identificador (opcional). */
  countryCode: 'CL',
  /** Tipo de identificador fuera de Chile. Vacío = el principal del país. */
  taxIdType: '',
  rut: '',
  razonSocial: '',
  nombreFantasia: '',
  giro: '',
  email: '',
  phone: '',
  address: '',
  region: '',
  comuna: '',
  isCustomer: true,
  isSupplier: false,
  isConsignor: false,
  /** Comisión del seller en porcentaje, como la escribe la persona ("15", "15,5"). */
  consignmentCommission: '',
  creditLimit: 0,
  creditDays: 0,
  /** 'none' = precio del catálogo (sin lista). */
  priceListId: 'none',
  /** 'none' = sin banco registrado. */
  bankCode: 'none',
  bankAccountType: 'none',
  bankAccountNumber: '',
  paymentNoticeEmail: '',
};

type FormState = typeof EMPTY_FORM;

interface ContactFormProps {
  canInviteSellers?: boolean;
  editingContact: ContactListItem | null;
  onSaved: (contact: Contact) => void;
  onCancelEdit: () => void;
}

export default function ContactForm({
  editingContact,
  onSaved,
  onCancelEdit,
  canInviteSellers = false,
}: ContactFormProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [countryOptions] = useState(() => allCountryCodes());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [inviteSeller, setInviteSeller] = useState(true);
  const [personName, setPersonName] = useState('');
  const [channel, setChannel] = useState<'email' | 'whatsapp' | null>(null);
  const [createdPhone, setCreatedPhone] = useState<{
    contact: Contact;
    url: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  // $0 de límite es un valor de negocio real ("este cliente no tiene crédito
  // autorizado, todo al contado"), así que "sin límite" necesita su propio
  // interruptor en vez de superponerse a 0.
  const [noCreditLimit, setNoCreditLimit] = useState(true);
  // Listas de precios activas; si el usuario no puede verlas (sin permiso de
  // ventas), el campo simplemente no aparece.
  const [priceLists, setPriceLists] = useState<{ id: string; name: string }[]>(
    [],
  );
  useEffect(() => {
    listPriceListsAction().then(
      (r) =>
        r.success &&
        setPriceLists(
          r.data
            .filter((list) => list.isActive)
            .map(({ id, name }) => ({ id, name })),
        ),
    );
  }, []);

  const [companyQuery, setCompanyQuery] = useState('');
  const [searchingCompany, setSearchingCompany] = useState(false);
  const [companyCandidates, setCompanyCandidates] = useState<
    CompanyLookupCandidate[] | null
  >(null);

  async function handleCompanySearch() {
    if (!companyQuery.trim()) return;
    setSearchingCompany(true);
    setCompanyCandidates(null);
    try {
      const result = await lookupCompanyInfoAction(companyQuery);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (result.data.length === 0)
        toast.info(
          'No se encontraron resultados — completa los datos manualmente',
        );
      setCompanyCandidates(result.data);
    } finally {
      setSearchingCompany(false);
    }
  }

  function applyCompanyCandidate(candidate: CompanyLookupCandidate) {
    setForm((prev) => ({
      ...prev,
      razonSocial: candidate.razonSocial || prev.razonSocial,
      nombreFantasia: candidate.nombreFantasia || prev.nombreFantasia,
      giro: candidate.giro || prev.giro,
      rut: candidate.rut || prev.rut,
      address: candidate.address || prev.address,
      region: candidate.region || prev.region,
      comuna: candidate.comuna || prev.comuna,
    }));
    setCompanyCandidates(null);
    setCompanyQuery('');
    toast.success(
      candidate.rutVerified
        ? 'Datos precargados — revisa antes de guardar'
        : 'Datos precargados, pero no se confirmó el RUT — complétalo o verifícalo manualmente',
    );
  }

  useEffect(() => {
    if (editingContact) {
      setForm({
        countryCode: editingContact.countryCode ?? 'CL',
        taxIdType: editingContact.taxIdType ?? '',
        rut: editingContact.rut,
        razonSocial: editingContact.razonSocial,
        nombreFantasia: editingContact.nombreFantasia ?? '',
        giro: editingContact.giro ?? '',
        email: editingContact.email ?? '',
        phone: editingContact.phone ?? '',
        address: editingContact.address ?? '',
        region: editingContact.region ?? '',
        comuna: editingContact.comuna ?? '',
        isCustomer: editingContact.isCustomer,
        isSupplier: editingContact.isSupplier,
        isConsignor: editingContact.isConsignor,
        consignmentCommission:
          editingContact.consignmentCommissionBps == null
            ? ''
            : bpsToInput(editingContact.consignmentCommissionBps),
        creditLimit: editingContact.creditLimit ?? 0,
        creditDays: editingContact.creditDays,
        priceListId: editingContact.priceListId ?? 'none',
        bankCode: editingContact.bankCode ?? 'none',
        bankAccountType: editingContact.bankAccountType ?? 'none',
        bankAccountNumber: editingContact.bankAccountNumber ?? '',
        paymentNoticeEmail: editingContact.paymentNoticeEmail ?? '',
      });
      setNoCreditLimit(editingContact.creditLimit == null);
      setErrors({});
    } else {
      setForm(EMPTY_FORM);
      setNoCreditLimit(true);
    }
  }, [editingContact]);

  const comunaOptions =
    regions.find((r) => r.name === form.region)?.comunas ?? [];

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleRegionChange(value: string) {
    setForm((prev) => ({ ...prev, region: value, comuna: '' }));
  }

  const effectiveChannel =
    channel ?? (form.email.trim() ? 'email' : 'whatsapp');
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors({});

    const consignmentCommissionBps = form.isConsignor
      ? parseCommissionPercent(form.consignmentCommission)
      : null;
    if (form.isConsignor && consignmentCommissionBps === null) {
      setErrors({
        consignmentCommission:
          'Indica la comisión del seller (un porcentaje entre 0 y 100)',
      });
      return;
    }

    const payload = {
      ...form,
      sellerCenterAccess:
        !editingContact && form.isConsignor && canInviteSellers && inviteSeller
          ? {
              name:
                personName.trim() ||
                (form.nombreFantasia || form.razonSocial).trim().slice(0, 120),
              ...(effectiveChannel === 'email'
                ? { email: form.email }
                : { phone: form.phone }),
            }
          : undefined,
      consignmentCommissionBps,
      countryCode: form.countryCode === 'CL' ? null : form.countryCode,
      taxIdType: form.countryCode === 'CL' ? null : form.taxIdType || null,
      email: form.email || undefined,
      creditLimit: noCreditLimit ? null : form.creditLimit,
      // Sin listas disponibles no se toca lo que el cliente ya tenga asignado.
      priceListId:
        priceLists.length === 0
          ? undefined
          : form.priceListId === 'none'
            ? null
            : form.priceListId,
      bankCode: form.bankCode === 'none' ? null : form.bankCode,
      bankAccountType:
        form.bankAccountType === 'none' ? null : form.bankAccountType,
      bankAccountNumber: form.bankAccountNumber.trim() || null,
      paymentNoticeEmail: form.paymentNoticeEmail.trim() || null,
    };
    const schema = editingContact
      ? contactUpdateSchema
      : contactCreateWithAccessSchema;
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setSaving(true);
    try {
      const result: Awaited<ReturnType<typeof createContactAction>> =
        editingContact
          ? await updateContactAction(editingContact.id, parsed.data)
          : await createContactAction(parsed.data);

      if (!result.success) {
        toast.error(result.error);
        setErrors({ form: result.error });
        return;
      }

      const onboarding: SellerInvitationDelivery | undefined =
        result.onboarding;
      if (
        onboarding?.delivery === 'failed' ||
        onboarding?.delivery === 'logged'
      )
        toast.warning(result.message);
      else toast.success(result.message ?? 'Contacto guardado');
      if (onboarding?.whatsappUrl) {
        setCreatedPhone({ contact: result.data, url: onboarding.whatsappUrl });
        return;
      }
      setForm(EMPTY_FORM);
      onSaved(result.data);
    } finally {
      setSaving(false);
    }
  }

  if (createdPhone)
    return (
      <section
        className="space-y-4 rounded-2xl border bg-card p-5"
        aria-label="Activación del seller"
      >
        <h2 className="text-lg font-semibold">
          Seller creado · comparte su acceso
        </h2>
        <p className="text-sm text-muted-foreground">
          {sellerDeliveryMessage('whatsapp')} El mensaje incluye su usuario, un
          enlace provisional y los pasos para elegir contraseña e instalar
          Seller Center.
        </p>
        <a
          href={createdPhone.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground"
        >
          Compartir invitación por WhatsApp
        </a>
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/dashboard/contacts/${createdPhone.contact.id}`}
            className="inline-flex min-h-11 items-center underline"
          >
            Ver ficha del seller
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onSaved(createdPhone.contact);
              setCreatedPhone(null);
              setForm(EMPTY_FORM);
            }}
          >
            Volver a contactos
          </Button>
        </div>
      </section>
    );

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-border p-4"
    >
      {!editingContact && (
        <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
          <Label htmlFor="companyQuery">Buscar empresa con IA</Label>
          <div className="flex gap-2">
            <Input
              id="companyQuery"
              value={companyQuery}
              onChange={(e) => setCompanyQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCompanySearch();
                }
              }}
              placeholder="Ej: Coca-Cola, Arauco, Falabella..."
            />
            <Button
              type="button"
              variant="outline"
              disabled={searchingCompany}
              onClick={handleCompanySearch}
            >
              {searchingCompany ? 'Buscando...' : 'Buscar'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Busca en internet razón social, RUT, giro y dirección para precargar
            el formulario. Siempre revisa los datos antes de guardar.
          </p>
          {companyCandidates && companyCandidates.length > 0 && (
            <ul className="space-y-1.5">
              {companyCandidates.map((c, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-border p-2.5 text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{c.razonSocial}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.rut ? c.rut : 'RUT no confirmado'}
                        {c.giro && ` — ${c.giro}`}
                      </p>
                      {c.address && (
                        <p className="text-xs text-muted-foreground">
                          {c.address}
                        </p>
                      )}
                      {!c.rutVerified && (
                        <p className="text-xs text-amber-600 dark:text-amber-500">
                          RUT sin confirmar — verifícalo antes de guardar
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      onClick={() => applyCompanyCandidate(c)}
                    >
                      Usar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="contact-country">País del contacto</Label>
          <select
            id="contact-country"
            className={nativeSelectClass}
            value={form.countryCode}
            onChange={(e) => {
              update('countryCode', e.target.value);
              // Los tipos de identificador no se comparten entre países.
              update('taxIdType', '');
            }}
          >
            {countryOptions.map((code) => (
              <option key={code} value={code}>
                {countryName(code)}
              </option>
            ))}
          </select>
          {errors.countryCode && (
            <p className="mt-1 text-sm text-destructive">{errors.countryCode}</p>
          )}
        </div>

        {form.countryCode === 'CL' ? (
          <div>
            <Label htmlFor="rut">RUT</Label>
            <RutInput
              id="rut"
              value={form.rut}
              onChange={(value) => update('rut', value)}
              invalid={!!errors.rut}
            />
            {errors.rut && (
              <p className="mt-1 text-sm text-destructive">{errors.rut}</p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="contact-tax-id-type">Identificador</Label>
              <select
                id="contact-tax-id-type"
                className={nativeSelectClass}
                value={form.taxIdType || defaultDocumentKind(form.countryCode, 'COMPANY').type}
                onChange={(e) => update('taxIdType', e.target.value)}
              >
                {documentKindsFor(form.countryCode, 'COMPANY').map((kind) => (
                  <option key={kind.type} value={kind.type}>
                    {kind.label}
                  </option>
                ))}
              </select>
              {errors.taxIdType && (
                <p className="mt-1 text-sm text-destructive">{errors.taxIdType}</p>
              )}
            </div>
            <div>
              <Label htmlFor="rut">Número (opcional)</Label>
              <Input
                id="rut"
                value={form.rut}
                placeholder={defaultDocumentKind(form.countryCode, 'COMPANY').placeholder}
                onChange={(e) => update('rut', e.target.value)}
                aria-invalid={!!errors.rut}
              />
              {errors.rut && (
                <p className="mt-1 text-sm text-destructive">{errors.rut}</p>
              )}
            </div>
          </div>
        )}

        <div>
          <Label htmlFor="razonSocial">Razón Social</Label>
          <Input
            id="razonSocial"
            value={form.razonSocial}
            onChange={(e) => update('razonSocial', e.target.value)}
            aria-invalid={!!errors.razonSocial}
          />
          {errors.razonSocial && (
            <p className="mt-1 text-sm text-destructive">
              {errors.razonSocial}
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="nombreFantasia">Nombre de Fantasía</Label>
          <Input
            id="nombreFantasia"
            value={form.nombreFantasia}
            onChange={(e) => update('nombreFantasia', e.target.value)}
          />
        </div>

        <div>
          <Label htmlFor="giro">Giro</Label>
          <Input
            id="giro"
            value={form.giro}
            onChange={(e) => update('giro', e.target.value)}
          />
        </div>

        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            aria-invalid={!!errors.email}
          />
          {errors.email && (
            <p className="mt-1 text-sm text-destructive">{errors.email}</p>
          )}
        </div>

        <div>
          <Label htmlFor="phone">Teléfono</Label>
          <Input
            id="phone"
            value={form.phone}
            onChange={(e) => update('phone', e.target.value)}
          />
        </div>

        <div>
          <Label htmlFor="region">Región</Label>
          <select
            id="region"
            value={form.region}
            onChange={(e) => handleRegionChange(e.target.value)}
            className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          >
            <option value="">Seleccione región</option>
            {regions.map((r) => (
              <option key={r.code} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <Label htmlFor="comuna">Comuna</Label>
          <select
            id="comuna"
            value={form.comuna}
            onChange={(e) => update('comuna', e.target.value)}
            disabled={!form.region}
            className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"
          >
            <option value="">
              {form.region
                ? 'Seleccione comuna'
                : 'Seleccione una región primero'}
            </option>
            {comunaOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="address">Dirección</Label>
          <AddressAutocomplete
            id="address"
            value={form.address}
            country="CL"
            onChange={(value) => update('address', value)}
            onSelect={(place: PlaceDetails) => {
              // La región y comuna del formulario son la lista oficial de Chile:
              // solo se completan si Google calza con ella, si no quedan para elegir a mano.
              const match = place.countryCode === 'CL' ? matchChileRegionComuna(place.region, place.comuna) : null;
              setForm((prev) => ({
                ...prev,
                address: place.address || prev.address,
                ...(match ? { region: match.region, comuna: match.comuna ?? '' } : {}),
              }));
            }}
          />
        </div>
      </div>

      <div className="flex items-center gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isCustomer}
            onChange={(e) => update('isCustomer', e.target.checked)}
          />
          Cliente
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isSupplier}
            onChange={(e) => update('isSupplier', e.target.checked)}
          />
          Proveedor
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isConsignor}
            onChange={(e) => update('isConsignor', e.target.checked)}
          />
          Seller (consignación)
        </label>
      </div>

      {form.isConsignor && (
        <fieldset className="grid grid-cols-1 gap-4 rounded-lg border border-dashed border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-medium text-muted-foreground">
            Consignación
          </legend>
          <div>
            <Label htmlFor="consignmentCommission">
              Comisión para tu empresa (%)
            </Label>
            <Input
              id="consignmentCommission"
              inputMode="decimal"
              placeholder="Ej: 20"
              value={form.consignmentCommission}
              onChange={(e) => update('consignmentCommission', e.target.value)}
              aria-invalid={!!errors.consignmentCommission}
              className="mt-1.5"
            />
            {errors.consignmentCommission && (
              <p className="mt-1 text-sm text-destructive">
                {errors.consignmentCommission}
              </p>
            )}
          </div>
          <p className="self-end text-xs text-muted-foreground">
            Sus productos siguen siendo suyos hasta que se venden: no entran a
            tu inventario valorizado ni a tus compras. Al vender, le liquidas el
            neto menos esta comisión. Cada producto puede tener la suya.
          </p>
        </fieldset>
      )}

      {!editingContact && form.isConsignor && canInviteSellers && (
        <fieldset className="space-y-3 rounded-xl border bg-muted/40 p-4">
          <legend className="px-1 text-sm font-semibold">
            Acceso a Seller Center
          </legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={inviteSeller}
              onChange={(event) => setInviteSeller(event.target.checked)}
            />
            Crear su invitación al guardar el seller
          </label>
          {inviteSeller && (
            <>
              <div>
                <Label htmlFor="seller-person-name">
                  Nombre de la persona (opcional)
                </Label>
                <Input
                  id="seller-person-name"
                  value={personName}
                  onChange={(event) => setPersonName(event.target.value)}
                  maxLength={120}
                  placeholder={
                    form.nombreFantasia ||
                    form.razonSocial ||
                    'Persona responsable del seller'
                  }
                />
              </div>
              <div>
                <Label htmlFor="seller-invite-channel">
                  Enviar invitación por
                </Label>
                <select
                  id="seller-invite-channel"
                  className={nativeSelectClass}
                  value={effectiveChannel}
                  onChange={(event) =>
                    setChannel(event.target.value as 'email' | 'whatsapp')
                  }
                >
                  <option value="email">Correo del seller</option>
                  <option value="whatsapp">
                    WhatsApp al teléfono del seller
                  </option>
                </select>
              </div>
              <p className="text-xs text-muted-foreground">
                {effectiveChannel === 'email'
                  ? 'Al guardar enviaremos un correo al email de arriba con su usuario y un enlace provisional para crear su contraseña.'
                  : 'Completa el teléfono de arriba. Al guardar verás el botón para compartir por WhatsApp un enlace de activación de un solo uso.'}{' '}
                La persona entra a Seller Center e instala su app desde el
                teléfono.
              </p>
              {errors.sellerCenterAccess && (
                <p role="alert" className="text-sm text-destructive">
                  Revisa el nombre y{' '}
                  {effectiveChannel === 'email' ? 'el correo' : 'el celular'}{' '}
                  del acceso a Seller Center.
                </p>
              )}
            </>
          )}
        </fieldset>
      )}

      {form.isCustomer && (
        <div className="grid grid-cols-1 gap-4 rounded-lg border border-dashed border-border p-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="creditLimit">Límite de crédito</Label>
            <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={noCreditLimit}
                onChange={(e) => setNoCreditLimit(e.target.checked)}
              />
              Sin límite (no se bloquean ventas a crédito)
            </label>
            {!noCreditLimit && (
              <CurrencyInput
                id="creditLimit"
                className="mt-1.5"
                value={form.creditLimit}
                onChange={(v) => update('creditLimit', v)}
              />
            )}
          </div>
          <div>
            <Label htmlFor="creditDays">Días de crédito</Label>
            <Input
              id="creditDays"
              type="number"
              min={0}
              value={form.creditDays}
              onChange={(e) =>
                update('creditDays', Number(e.target.value) || 0)
              }
            />
            <p className="mt-1 text-xs text-muted-foreground">0 = contado</p>
          </div>
          {priceLists.length > 0 && (
            <div className="sm:col-span-2">
              <Label htmlFor="priceListId">Lista de precios</Label>
              <Select
                items={{
                  none: 'Precio del catálogo',
                  ...Object.fromEntries(
                    priceLists.map((list) => [list.id, list.name]),
                  ),
                }}
                value={form.priceListId}
                onValueChange={(value) =>
                  update('priceListId', value as string)
                }
              >
                <SelectTrigger id="priceListId" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Precio del catálogo</SelectItem>
                  {priceLists.map((list) => (
                    <SelectItem key={list.id} value={list.id}>
                      {list.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                Al venderle, los precios se proponen desde esta lista.
              </p>
            </div>
          )}
        </div>
      )}

      {form.isSupplier && (
        <fieldset className="grid grid-cols-1 gap-4 rounded-lg border border-dashed border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-xs font-medium text-muted-foreground">
            Datos para pagarle (nómina de pagos)
          </legend>
          <div>
            <Label htmlFor="bankCode">Banco</Label>
            <select
              id="bankCode"
              className={cn(nativeSelectClass, 'mt-1.5')}
              value={form.bankCode}
              onChange={(e) => update('bankCode', e.target.value)}
            >
              <option value="none">Sin registrar</option>
              {CHILEAN_BANKS.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="bankAccountType">Tipo de cuenta</Label>
            <select
              id="bankAccountType"
              className={cn(nativeSelectClass, 'mt-1.5')}
              value={form.bankAccountType}
              onChange={(e) => update('bankAccountType', e.target.value)}
            >
              <option value="none">Sin registrar</option>
              {BANK_ACCOUNT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {BANK_ACCOUNT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="bankAccountNumber">N° de cuenta</Label>
            <Input
              id="bankAccountNumber"
              inputMode="numeric"
              value={form.bankAccountNumber}
              onChange={(e) => update('bankAccountNumber', e.target.value)}
              aria-invalid={!!errors.bankAccountNumber}
            />
            {errors.bankAccountNumber && (
              <p className="mt-1 text-sm text-destructive">
                {errors.bankAccountNumber}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="paymentNoticeEmail">Correo de aviso de pago</Label>
            <Input
              id="paymentNoticeEmail"
              type="email"
              placeholder={form.email || 'pagos@proveedor.cl'}
              value={form.paymentNoticeEmail}
              onChange={(e) => update('paymentNoticeEmail', e.target.value)}
              aria-invalid={!!errors.paymentNoticeEmail}
            />
            {errors.paymentNoticeEmail && (
              <p className="mt-1 text-sm text-destructive">
                {errors.paymentNoticeEmail}
              </p>
            )}
          </div>
        </fieldset>
      )}

      {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}

      <div className="flex items-center gap-2">
        <Button type="submit" disabled={saving}>
          {saving
            ? 'Guardando...'
            : editingContact
              ? 'Guardar cambios'
              : 'Crear contacto'}
        </Button>
        {editingContact && (
          <Button type="button" variant="outline" onClick={onCancelEdit}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
