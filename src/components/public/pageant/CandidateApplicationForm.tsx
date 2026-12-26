'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatRut } from '@/lib/chile/rut';
import { ageInSantiago } from '@/lib/chile/timezone';
import { CANDIDATE_HONEYPOT_FIELD, MINOR_AGE, candidateFullProfileRegistrationSchema, candidateSelfRegistrationSchema } from '@/modules/candidates/schema';
import { checkRegistrationRequirements, describeRequirements, type RegistrationRequirements } from '@/lib/events/registration-requirements';
import TurnstileWidget, { isTurnstileConfigured } from '@/components/security/TurnstileWidget';
import { Arrow, Check } from './icons';

/**
 * Formulario de inscripción de candidatas: solo los 8 datos de la
 * convocatoria (nombre, RUT, edad, comuna, teléfono, correo, Instagram y por
 * qué quiere participar) más lo que el certamen exija (declarar de dónde es
 * oriunda o residente y ser chilena, Instagram, foto). Con la «ficha ampliada» del certamen (`requirements.fullProfile`)
 * pide en cambio dirección, fecha de nacimiento, medidas, calzado, hobbies y
 * actividad (sin edad, comuna ni motivación). Si el certamen tiene comunas de
 * participación (`requirements.participationComunas`), en ambos casos pide elegir
 * una. Lo usan el micrositio del certamen y la página de
 * inscripción (`/register/candidate/[token]`). Valida con el mismo esquema
 * que el servidor (`candidateSelfRegistrationSchema`) y envía a
 * `/api/public/candidates/{token}/apply`.
 */

const EMPTY = {
  fullName: '',
  rut: '',
  age: '',
  comuna: '',
  participationComuna: '',
  phone: '',
  email: '',
  instagram: '',
  motivacion: '',
  guardianName: '',
  guardianRut: '',
  // Solo en la ficha ampliada.
  direccion: '',
  birthDate: '',
  heightCm: '',
  waistCm: '',
  hipsCm: '',
  shoeSize: '',
  hobbies: '',
  ocupacion: '',
};
type Values = typeof EMPTY;

/** Número de un campo de texto; vacío = `undefined` (así el esquema pide el dato en vez de leer un 0). */
function numberOrUndefined(value: string): number | undefined {
  return value.trim() === '' ? undefined : Number(value);
}

/** Edad a partir de `AAAA-MM-DD`, con el «hoy» de Santiago; `null` si la fecha no está completa o no existe. */
function ageFromDateInput(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return ageInSantiago(date);
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className={`pgs-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <p className="pgs-field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Casilla que la postulante marca para declarar o aceptar algo, con su error debajo. */
function Declaration({ id, checked, onChange, error, children }: { id: string; checked: boolean; onChange: (checked: boolean) => void; error?: string; children: ReactNode }) {
  return (
    <div className={`pgs-consent${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} {...(error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {})} />
        <span>{children}</span>
      </label>
      {error && (
        <p className="pgs-field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function CandidateApplicationForm({
  token,
  requirements,
  privacyHref,
  onSubmitted,
}: {
  token: string;
  requirements: RegistrationRequirements;
  privacyHref: string;
  /** Aviso al contenedor (p.ej. para mover el foco o cambiar la cabecera). */
  onSubmitted?: (folio: string) => void;
}) {
  const [values, setValues] = useState<Values>(EMPTY);
  const [consent, setConsent] = useState(false);
  const [chilean, setChilean] = useState(false);
  const [fromOrigin, setFromOrigin] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<'idle' | 'sending'>('idle');
  const [folio, setFolio] = useState<string | null>(null);
  const [serverError, setServerError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const honeypot = useRef<HTMLInputElement>(null);

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  const set = (key: keyof Values, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    clearError(key);
  };
  const declare = (key: string, setChecked: (checked: boolean) => void) => (checked: boolean) => {
    setChecked(checked);
    clearError(key);
  };
  const fullProfile = requirements.fullProfile;
  const askParticipation = requirements.participationComunas.length > 0;
  const ageNumber = fullProfile ? ageFromDateInput(values.birthDate) : values.age.trim() === '' ? null : Number(values.age);
  const isMinor = ageNumber !== null && Number.isFinite(ageNumber) && ageNumber > 0 && ageNumber < MINOR_AGE;
  const described = (key: keyof Values | 'photoUrl') => (errors[key] ? { 'aria-invalid': true, 'aria-describedby': `insc-${key}-error` } : {});

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    setServerError('');
    clearError('photoUrl');
    if (file.size > 5 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, photoUrl: 'La foto supera los 5 MB. Elige una más liviana.' }));
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch(`/api/public/candidates/${encodeURIComponent(token)}/photo`, { method: 'POST', body });
      const json = (await response.json().catch(() => null)) as { success: boolean; data?: { url: string }; error?: string } | null;
      if (!json?.success || !json.data) {
        setErrors((prev) => ({ ...prev, photoUrl: json?.error ?? 'No pudimos subir la foto. Intenta de nuevo.' }));
        return;
      }
      setPhotoUrl(json.data.url);
    } catch {
      setErrors((prev) => ({ ...prev, photoUrl: 'No pudimos subir la foto. Revisa tu conexión e intenta de nuevo.' }));
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setServerError('');
    if (honeypot.current?.value) return;

    const shared = {
      fullName: values.fullName,
      rut: values.rut,
      phone: values.phone,
      instagram: values.instagram,
      // Los datos del apoderado solo viajan si declara ser menor de edad.
      guardianName: isMinor ? values.guardianName : undefined,
      guardianRut: isMinor ? values.guardianRut : undefined,
      photoUrl: photoUrl ?? undefined,
      declaraNacionalidadChilena: requirements.chileanNationality ? chilean : undefined,
      declaraOrigen: requirements.originComuna ? fromOrigin : undefined,
      participationComuna: askParticipation ? values.participationComuna : undefined,
      aceptaTratamientoDatos: consent,
    };
    // El payload viaja tal cual al servidor: la edad de la ficha ampliada NO se manda (sale de la fecha de nacimiento).
    const payload = fullProfile
      ? {
          ...shared,
          email: values.email,
          direccion: values.direccion,
          birthDate: values.birthDate,
          heightCm: numberOrUndefined(values.heightCm),
          waistCm: numberOrUndefined(values.waistCm),
          hipsCm: numberOrUndefined(values.hipsCm),
          shoeSize: values.shoeSize,
          hobbies: values.hobbies,
          ocupacion: values.ocupacion,
        }
      : { ...shared, age: ageNumber ?? undefined, comuna: requirements.originComuna ?? values.comuna, email: values.email, motivacion: values.motivacion };
    const parsed = fullProfile ? candidateFullProfileRegistrationSchema.safeParse(payload) : candidateSelfRegistrationSchema.safeParse(payload);
    const next: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = issue.message;
      }
    } else {
      for (const [key, message] of Object.entries(checkRegistrationRequirements(requirements, parsed.data))) next[key === 'age' && fullProfile ? 'birthDate' : key] = message;
    }
    // Los requisitos del certamen se avisan junto a los demás errores, aunque otro campo falle.
    if (!parsed.success) {
      const unmet = checkRegistrationRequirements(requirements, {
        age: ageNumber,
        heightCm: fullProfile ? numberOrUndefined(values.heightCm) : undefined,
        instagram: values.instagram,
        photoUrl,
        declaraNacionalidadChilena: chilean,
        declaraOrigen: fromOrigin,
        participationComuna: values.participationComuna,
      });
      for (const [key, message] of Object.entries(unmet)) next[key === 'age' && fullProfile ? 'birthDate' : key] ??= message;
    }
    // La regla del apoderado vive en un `superRefine`, que Zod no corre mientras falten otros datos:
    // se adelanta acá para mostrar todos los errores de una vez.
    if (isMinor && !parsed.success) {
      if (values.guardianName.trim().length < 3) next.guardianName ??= 'Como eres menor de edad, indica el nombre de tu madre, padre o apoderado';
      if (!values.guardianRut.trim()) next.guardianRut ??= 'Ingresa el RUT de tu apoderado';
    }
    if (Object.keys(next).length > 0) {
      setErrors(next);
      document.getElementById(`insc-${Object.keys(next)[0]}`)?.focus();
      return;
    }

    setErrors({});
    setStatus('sending');
    try {
      const response = await fetch(`/api/public/candidates/${encodeURIComponent(token)}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          [CANDIDATE_HONEYPOT_FIELD]: honeypot.current?.value ?? '',
          ...(turnstileToken ? { 'cf-turnstile-response': turnstileToken } : {}),
        }),
      });
      const json = (await response.json().catch(() => null)) as { success: boolean; data?: { folio: string }; error?: string } | null;
      if (!json?.success || !json.data) {
        setServerError(json?.error ?? 'No pudimos enviar tu inscripción. Intenta de nuevo.');
        return;
      }
      setFolio(json.data.folio);
      onSubmitted?.(json.data.folio);
    } catch {
      setServerError('No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo: tus datos siguen aquí.');
    } finally {
      setStatus('idle');
      if (isTurnstileConfigured) {
        setTurnstileToken(null);
        setTurnstileKey((key) => key + 1);
      }
    }
  }

  const instagramField = (
    <Field id="insc-instagram" label={requirements.instagram ? 'Instagram' : 'Instagram (opcional)'} error={errors.instagram}>
      <input id="insc-instagram" value={values.instagram} onChange={(e) => set('instagram', e.target.value)} placeholder="@usuario" autoCapitalize="none" required={requirements.instagram} {...described('instagram')} />
    </Field>
  );

  if (folio) {
    const firstName = values.fullName.trim().split(/\s+/)[0] ?? '';
    return (
      <div className="pgs-sent" role="status">
        <span className="pgs-sent-mark">
          <Check />
        </span>
        <h3>{firstName ? `¡Gracias, ${firstName}!` : '¡Gracias por inscribirte!'}</h3>
        <p>
          Tu folio es <strong>{folio}</strong>. Te enviamos una copia a tu correo. Espera el llamado, correo o WhatsApp de la organización con el resultado de tu
          preselección.
        </p>
      </div>
    );
  }

  return (
    <form className="pgs-form" onSubmit={submit} noValidate>
      <div className="pgs-reqs">
        <strong>Requisitos para postular</strong>
        <ul>
          {describeRequirements(requirements).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <Field id="insc-fullName" label="Nombre completo" error={errors.fullName}>
        <input id="insc-fullName" value={values.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" required {...described('fullName')} />
      </Field>
      <div className="pgs-form-grid">
        <Field id="insc-rut" label="RUT" error={errors.rut}>
          <input
            id="insc-rut"
            value={values.rut}
            onChange={(e) => set('rut', e.target.value)}
            onBlur={(e) => e.target.value && set('rut', formatRut(e.target.value))}
            placeholder="12.345.678-9"
            required
            {...described('rut')}
          />
        </Field>
        {fullProfile ? (
          <Field id="insc-birthDate" label="Fecha de nacimiento" error={errors.birthDate}>
            <input id="insc-birthDate" type="date" value={values.birthDate} onChange={(e) => set('birthDate', e.target.value)} autoComplete="bday" required {...described('birthDate')} />
          </Field>
        ) : (
          <Field id="insc-age" label="Edad" error={errors.age}>
            <input id="insc-age" type="number" inputMode="numeric" min={1} max={99} value={values.age} onChange={(e) => set('age', e.target.value)} required {...described('age')} />
          </Field>
        )}
      </div>
      {fullProfile ? (
        <Field id="insc-direccion" label="Dirección" error={errors.direccion}>
          <input id="insc-direccion" value={values.direccion} onChange={(e) => set('direccion', e.target.value)} autoComplete="street-address" placeholder="Calle, número y comuna" required {...described('direccion')} />
        </Field>
      ) : (
        // Si el certamen es solo de una comuna, la casilla de más abajo ya lo declara: no se pregunta dos veces.
        !requirements.originComuna && (
          <Field id="insc-comuna" label="Comuna donde vives" error={errors.comuna}>
            <input id="insc-comuna" value={values.comuna} onChange={(e) => set('comuna', e.target.value)} autoComplete="address-level2" required {...described('comuna')} />
          </Field>
        )
      )}
      {askParticipation && (
        <Field id="insc-participationComuna" label="¿En qué comuna participarás?" error={errors.participationComuna}>
          <select id="insc-participationComuna" value={values.participationComuna} onChange={(e) => set('participationComuna', e.target.value)} required {...described('participationComuna')}>
            <option value="" disabled>
              Elige una comuna
            </option>
            {requirements.participationComunas.map((comuna) => (
              <option key={comuna} value={comuna}>
                {comuna}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="pgs-form-grid">
        <Field id="insc-phone" label="Teléfono de contacto" error={errors.phone}>
          <input id="insc-phone" type="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="+56 9 1234 5678" required {...described('phone')} />
        </Field>
        <Field id="insc-email" label="Correo electrónico" error={errors.email}>
          <input id="insc-email" type="email" value={values.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" required {...described('email')} />
        </Field>
      </div>
      {instagramField}
      {fullProfile ? (
        <>
          <div className="pgs-form-grid">
            <Field id="insc-heightCm" label="Estatura (cm)" error={errors.heightCm}>
              <input id="insc-heightCm" type="number" inputMode="numeric" min={100} max={230} value={values.heightCm} onChange={(e) => set('heightCm', e.target.value)} placeholder="168" required {...described('heightCm')} />
            </Field>
            <Field id="insc-shoeSize" label="Número de calzado" error={errors.shoeSize}>
              <input id="insc-shoeSize" inputMode="decimal" value={values.shoeSize} onChange={(e) => set('shoeSize', e.target.value)} placeholder="38 o 37,5" required {...described('shoeSize')} />
            </Field>
            <Field id="insc-waistCm" label="Cintura (cm)" error={errors.waistCm}>
              <input id="insc-waistCm" type="number" inputMode="numeric" min={40} max={200} value={values.waistCm} onChange={(e) => set('waistCm', e.target.value)} placeholder="64" required {...described('waistCm')} />
            </Field>
            <Field id="insc-hipsCm" label="Caderas (cm)" error={errors.hipsCm}>
              <input id="insc-hipsCm" type="number" inputMode="numeric" min={50} max={250} value={values.hipsCm} onChange={(e) => set('hipsCm', e.target.value)} placeholder="92" required {...described('hipsCm')} />
            </Field>
          </div>
          <Field id="insc-hobbies" label="Hobbies" error={errors.hobbies}>
            <input id="insc-hobbies" value={values.hobbies} onChange={(e) => set('hobbies', e.target.value)} placeholder="Ej. bailar, leer, pintar" required {...described('hobbies')} />
          </Field>
          <Field id="insc-ocupacion" label="Actividad que realizas" error={errors.ocupacion}>
            <input id="insc-ocupacion" value={values.ocupacion} onChange={(e) => set('ocupacion', e.target.value)} placeholder="Trabajo o estudios" required {...described('ocupacion')} />
          </Field>
        </>
      ) : null}
      {requirements.photo && (
        <Field id="insc-photoUrl" label="Tu foto" error={errors.photoUrl}>
          <div className="pgs-photo">
            {photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt="Vista previa de tu foto" />
            )}
            <input id="insc-photoUrl" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void uploadPhoto(e.target.files?.[0])} disabled={uploading} {...described('photoUrl')} />
          </div>
          <p className="pgs-photo-hint">{uploading ? 'Subiendo foto…' : photoUrl ? 'Foto lista. Puedes elegir otra para cambiarla.' : 'Una foto tuya clara, de frente. JPG, PNG o WEBP, hasta 5 MB.'}</p>
        </Field>
      )}
      {!fullProfile && (
        <Field id="insc-motivacion" label="¿Por qué quieres participar?" error={errors.motivacion}>
          <textarea id="insc-motivacion" rows={4} value={values.motivacion} onChange={(e) => set('motivacion', e.target.value)} required {...described('motivacion')} />
        </Field>
      )}
      {isMinor && (
        <div className="pgs-form-grid">
          <Field id="insc-guardianName" label="Nombre de tu apoderado/a" error={errors.guardianName}>
            <input id="insc-guardianName" value={values.guardianName} onChange={(e) => set('guardianName', e.target.value)} required {...described('guardianName')} />
          </Field>
          <Field id="insc-guardianRut" label="RUT de tu apoderado/a" error={errors.guardianRut}>
            <input
              id="insc-guardianRut"
              value={values.guardianRut}
              onChange={(e) => set('guardianRut', e.target.value)}
              onBlur={(e) => e.target.value && set('guardianRut', formatRut(e.target.value))}
              required
              {...described('guardianRut')}
            />
          </Field>
        </div>
      )}
      {requirements.originComuna && (
        <Declaration id="insc-declaraOrigen" checked={fromOrigin} onChange={declare('declaraOrigen', setFromOrigin)} error={errors.declaraOrigen}>
          Declaro ser oriunda o residente de {requirements.originComuna}.
        </Declaration>
      )}
      {requirements.chileanNationality && (
        <Declaration id="insc-declaraNacionalidadChilena" checked={chilean} onChange={declare('declaraNacionalidadChilena', setChilean)} error={errors.declaraNacionalidadChilena}>
          Declaro ser chilena.
        </Declaration>
      )}
      <Declaration id="insc-aceptaTratamientoDatos" checked={consent} onChange={declare('aceptaTratamientoDatos', setConsent)} error={errors.aceptaTratamientoDatos}>
        Acepto el tratamiento de mis datos según la{' '}
        <a href={privacyHref} target="_blank" rel="noopener noreferrer">
          política de privacidad
        </a>{' '}
        del certamen.
      </Declaration>
      <input ref={honeypot} type="text" name={CANDIDATE_HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" aria-hidden="true" className="pgs-hp" />
      <TurnstileWidget key={turnstileKey} action="candidate-application" onToken={setTurnstileToken} />
      {serverError && (
        <p className="pgs-form-error" role="alert">
          {serverError}
        </p>
      )}
      <button type="submit" className="pgs-btn is-ink pgs-btn-block" disabled={status === 'sending' || uploading || (isTurnstileConfigured && !turnstileToken)}>
        <span>{status === 'sending' ? 'Enviando…' : 'Enviar inscripción'}</span>
        <Arrow className="pgs-btn-icon" />
      </button>
    </form>
  );
}
