'use client';

import { useMemo } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { allCountryCodes, countryName } from '@/lib/country';
import { cn } from '@/lib/utils';
import { formatRut } from '@/lib/chile/rut';
import {
  defaultDocumentKind,
  documentKindsFor,
  findDocumentKind,
  type DocumentSubject,
} from '@/lib/identity/documents';

export interface IdentityFieldsValue {
  /** País de residencia (ISO alfa-2). Vacío = Chile. */
  country: string;
  /** Clave del tipo de documento. Vacío = el primero del país. */
  type: string;
  /** Lo que escribe la persona (con o sin formato). */
  number: string;
}

interface IdentityFieldsProps {
  subject: DocumentSubject;
  value: IdentityFieldsValue;
  onChange: (value: IdentityFieldsValue) => void;
  idPrefix: string;
  /** Rótulo del país: «País de residencia» (persona) o «País de la empresa». */
  countryLabel?: string;
  disabled?: boolean;
  /** El país se ve pero no se cambia aquí (p. ej. el de la empresa, que vive en su propia tarjeta). */
  lockCountry?: boolean;
  className?: string;
}

const selectClass =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm dark:bg-input/30';

/**
 * País + tipo de documento + número, con la misma validación del servidor
 * (`validateIdentity`). Al cambiar de país, el tipo vuelve al principal de ese
 * país (RUT en Chile, DNI en Argentina…) porque los tipos no se comparten.
 */
export function IdentityFields({ subject, value, onChange, idPrefix, countryLabel, disabled, lockCountry, className }: IdentityFieldsProps) {
  const countries = useMemo(() => allCountryCodes(), []);
  const country = value.country || 'CL';
  const kinds = documentKindsFor(country, subject);
  const kind = findDocumentKind(country, subject, value.type) ?? defaultDocumentKind(country, subject);

  const clean = kind.normalize(value.number);
  const status = clean.length < 2 ? null : kind.isValid(clean);

  function changeNumber(raw: string) {
    onChange({ country, type: kind.type, number: kind.type === 'RUT' ? formatRut(raw) : raw });
  }

  return (
    <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-3', className)}>
      <div>
        <Label htmlFor={`${idPrefix}-country`}>{countryLabel ?? 'País de residencia'}</Label>
        <select
          id={`${idPrefix}-country`}
          className={selectClass}
          value={country}
          disabled={disabled || lockCountry}
          onChange={(e) => {
            const next = e.target.value;
            onChange({ country: next, type: defaultDocumentKind(next, subject).type, number: '' });
          }}
        >
          {countries.map((code) => (
            <option key={code} value={code}>
              {countryName(code)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-type`}>Tipo de documento</Label>
        <select
          id={`${idPrefix}-type`}
          className={selectClass}
          value={kind.type}
          disabled={disabled}
          onChange={(e) => onChange({ country, type: e.target.value, number: '' })}
        >
          {kinds.map((k) => (
            <option key={k.type} value={k.type}>
              {k.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-number`}>Número de {kind.label}</Label>
        <div className="relative">
          <Input
            id={`${idPrefix}-number`}
            value={value.number}
            disabled={disabled}
            placeholder={kind.placeholder}
            autoComplete="off"
            aria-invalid={status === false}
            className={status === null ? '' : 'pr-8'}
            onChange={(e) => changeNumber(e.target.value)}
          />
          {status !== null && (
            <span
              className={cn('pointer-events-none absolute top-1/2 right-2 -translate-y-1/2', status ? 'text-success' : 'text-destructive')}
              title={status ? `${kind.label} válido` : kind.hint}
            >
              {status ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
            </span>
          )}
        </div>
        {status === false && <p className="mt-1 text-xs text-destructive">{kind.hint}</p>}
      </div>
    </div>
  );
}

/** Valor inicial del formulario a partir de lo guardado (número ya con su formato). */
export function identityFromStored(
  subject: DocumentSubject,
  stored: { country?: string | null; type?: string | null; number?: string | null }
): IdentityFieldsValue {
  const country = stored.country || 'CL';
  const kind = findDocumentKind(country, subject, stored.type) ?? defaultDocumentKind(country, subject);
  const number = stored.number ? kind.format(kind.normalize(stored.number)) : '';
  return { country, type: kind.type, number };
}
