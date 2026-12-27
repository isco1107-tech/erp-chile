'use client';

import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { formatRut } from '@/lib/chile/rut';
import { ageInSantiago } from '@/lib/chile/timezone';
import { CANDIDATE_HONEYPOT_FIELD, MINOR_AGE, MOTIVATION_MAX_LENGTH, candidateFullProfileRegistrationSchema, candidateSelfRegistrationSchema } from '@/modules/candidates/schema';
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
 *
 * `variant="convocatoria"` (página de convocatoria) pide lo mismo con otra
 * presentación: tres grupos, foto con vista previa propia, resumen de errores
 * y un comprobante con el folio. Nada se guarda en el navegador: los datos
 * viven solo en memoria hasta enviarlos.
 */

export type ApplicationFormVariant = 'classic' | 'convocatoria';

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

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** El envío pudo llegar aunque no llegara la respuesta: se dice cómo comprobarlo antes de repetirlo. */
const UNCONFIRMED_MESSAGE =
  'No pudimos confirmar el envío. Revisa tu conexión: tus datos siguen aquí. Si al reintentar aparece que tu RUT ya está inscrito, tu postulación sí llegó; escríbenos para pedir tu folio.';

/** Nombre de cada campo en el resumen de errores, en el orden en que se leen. */
const FIELD_LABELS: Record<string, string> = {
  fullName: 'Nombre completo',
  rut: 'RUT',
  age: 'Edad',
  birthDate: 'Fecha de nacimiento',
  direccion: 'Dirección',
  comuna: 'Comuna donde vives',
  participationComuna: 'Comuna en la que participarás',
  phone: 'Teléfono de contacto',
  email: 'Correo electrónico',
  instagram: 'Instagram',
  guardianName: 'Nombre de tu apoderado/a',
  guardianRut: 'RUT de tu apoderado/a',
  heightCm: 'Estatura',
  shoeSize: 'Número de calzado',
  waistCm: 'Cintura',
  hipsCm: 'Caderas',
  hobbies: 'Hobbies',
  ocupacion: 'Actividad que realizas',
  photoUrl: 'Tu foto',
  motivacion: 'Tu motivación',
  declaraOrigen: 'Declaración de origen',
  declaraNacionalidadChilena: 'Declaración de nacionalidad',
  aceptaTratamientoDatos: 'Consentimiento',
};
const FIELD_ORDER = Object.keys(FIELD_LABELS);
const fieldRank = (key: string) => (FIELD_ORDER.includes(key) ? FIELD_ORDER.indexOf(key) : FIELD_ORDER.length);

/** Por qué ese archivo no sirve como foto; `null` = sirve (el servidor vuelve a revisarlo por su contenido). */
function photoProblem(file: File): string | null {
  if (file.type && !PHOTO_TYPES.includes(file.type)) return 'Ese archivo no es una foto JPG, PNG o WebP. Elige otra.';
  if (file.size > MAX_PHOTO_BYTES) return `Esa foto pesa ${(file.size / (1024 * 1024)).toFixed(1).replace('.', ',')} MB y el máximo es 5 MB. Elige una más liviana.`;
  return null;
}

/** Nombre de archivo que cabe en un teléfono: conserva el comienzo, el final y la extensión. */
export function shortFileName(name: string, max = 28): string {
  return name.length <= max ? name : `${name.slice(0, max - 11)}…${name.slice(-10)}`;
}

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

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className={`pgs-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && (
        <p className="pgs-conv-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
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
  variant = 'classic',
}: {
  token: string;
  requirements: RegistrationRequirements;
  privacyHref: string;
  /** Aviso al contenedor (p.ej. para mover el foco o cambiar la cabecera). */
  onSubmitted?: (folio: string) => void;
  variant?: ApplicationFormVariant;
}) {
  const convocatoria = variant === 'convocatoria';
  const [values, setValues] = useState<Values>(EMPTY);
  const [consent, setConsent] = useState(false);
  const [chilean, setChilean] = useState(false);
  const [fromOrigin, setFromOrigin] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  /** Vista previa local de la foto elegida (variante de convocatoria). */
  const [picked, setPicked] = useState<{ url: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSummary, setShowSummary] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending'>('idle');
  const [folio, setFolio] = useState<string | null>(null);
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const [serverError, setServerError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const honeypot = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const receipt = useRef<HTMLDivElement>(null);
  const previews = useRef(new Set<string>());
  /** Hay un envío en curso: un doble toque no manda dos postulaciones. */
  const inFlight = useRef(false);
  const focusSummary = useRef(false);

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  useEffect(() => {
    if (!focusSummary.current) return;
    focusSummary.current = false;
    // Con solo enfocarlo, en un teléfono chico su título quedaba fuera de la pantalla o bajo la barra fija.
    summary.current?.scrollIntoView({ block: 'start' });
    summary.current?.focus({ preventScroll: true });
  }, [errors]);
  useEffect(() => {
    if (!folio || !convocatoria) return;
    receipt.current?.scrollIntoView({ block: 'start' });
    receipt.current?.focus({ preventScroll: true });
  }, [folio, convocatoria]);

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  const setFieldError = (key: string, message: string) => setErrors((prev) => ({ ...prev, [key]: message }));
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
  // En la convocatoria para mayores de edad no se piden datos de apoderado: se dice que no cumple el requisito.
  const showGuardian = isMinor && !(convocatoria && requirements.minAge >= MINOR_AGE);
  const described = (key: keyof Values | 'photoUrl', hint = false) => {
    const ids = [hint ? `insc-${key}-hint` : '', errors[key] ? `insc-${key}-error` : ''].filter(Boolean).join(' ');
    return { ...(errors[key] ? { 'aria-invalid': true } : {}), ...(ids ? { 'aria-describedby': ids } : {}) };
  };
  /** Bajo la edad mínima se avisa apenas se sale del campo, antes de llenar el resto. */
  const checkAge = () => {
    if (!convocatoria || ageNumber === null || !Number.isFinite(ageNumber)) return;
    const problem = checkRegistrationRequirements(requirements, { age: ageNumber }).age;
    if (problem) setFieldError(fullProfile ? 'birthDate' : 'age', problem);
  };

  async function sendPhoto(file: File): Promise<{ url: string } | { error: string }> {
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch(`/api/public/candidates/${encodeURIComponent(token)}/photo`, { method: 'POST', body });
      const json = (await response.json().catch(() => null)) as { success: boolean; data?: { url: string }; error?: string } | null;
      if (!json?.success || !json.data) return { error: json?.error ?? 'No pudimos subir la foto. Intenta de nuevo.' };
      return { url: json.data.url };
    } catch {
      return { error: 'No pudimos subir la foto. Revisa tu conexión e intenta de nuevo.' };
    }
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    setServerError('');
    clearError('photoUrl');
    if (file.size > MAX_PHOTO_BYTES) {
      setFieldError('photoUrl', 'La foto supera los 5 MB. Elige una más liviana.');
      return;
    }
    setUploading(true);
    const result = await sendPhoto(file);
    if ('url' in result) setPhotoUrl(result.url);
    else setFieldError('photoUrl', result.error);
    setUploading(false);
  }

  function dropPreview(url: string) {
    URL.revokeObjectURL(url);
    previews.current.delete(url);
  }

  /** Convocatoria: la foto se ve al tiro y, si la nueva no sirve, se conserva la anterior. */
  async function choosePhoto(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // Volver a elegir el mismo archivo avisa de nuevo.
    if (!file) return;
    setServerError('');
    clearError('photoUrl');
    const problem = photoProblem(file);
    if (problem) {
      setFieldError('photoUrl', problem);
      return;
    }
    const previous = picked;
    const url = URL.createObjectURL(file);
    previews.current.add(url);
    setPicked({ url, name: file.name });
    setUploading(true);
    const result = await sendPhoto(file);
    setUploading(false);
    if ('error' in result) {
      dropPreview(url);
      setPicked(previous);
      setFieldError('photoUrl', result.error);
      return;
    }
    if (previous) dropPreview(previous.url);
    setPhotoUrl(result.url);
  }

  function removePhoto() {
    if (picked) dropPreview(picked.url);
    setPicked(null);
    setPhotoUrl(null);
    clearError('photoUrl');
    photoInput.current?.focus();
  }

  function focusField(event: MouseEvent, key: string) {
    event.preventDefault();
    document.getElementById(key === 'photoUrl' && picked ? 'insc-photoUrl-cambiar' : `insc-${key}`)?.focus();
  }

  async function copyFolio() {
    if (!folio) return;
    try {
      await navigator.clipboard.writeText(folio);
      setCopy('done');
    } catch {
      setCopy('failed');
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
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
    if (showGuardian && !parsed.success) {
      if (values.guardianName.trim().length < 3) next.guardianName ??= 'Como eres menor de edad, indica el nombre de tu madre, padre o apoderado';
      if (!values.guardianRut.trim()) next.guardianRut ??= 'Ingresa el RUT de tu apoderado';
    }
    // Sin campos de apoderado a la vista no se piden: el motivo es la edad y ya aparece en ella.
    if (!showGuardian) {
      delete next.guardianName;
      delete next.guardianRut;
    }
    if (Object.keys(next).length > 0) {
      setErrors(next);
      if (convocatoria) {
        setShowSummary(true);
        focusSummary.current = true;
        return;
      }
      document.getElementById(`insc-${Object.keys(next)[0]}`)?.focus();
      return;
    }

    setErrors({});
    setShowSummary(false);
    inFlight.current = true;
    setStatus('sending');
    const failed = convocatoria ? UNCONFIRMED_MESSAGE : 'No pudimos enviar tu inscripción. Intenta de nuevo.';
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
        setServerError(json?.error ?? failed);
        return;
      }
      setFolio(json.data.folio);
      onSubmitted?.(json.data.folio);
    } catch {
      setServerError(convocatoria ? UNCONFIRMED_MESSAGE : 'No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo: tus datos siguen aquí.');
    } finally {
      inFlight.current = false;
      setStatus('idle');
      if (isTurnstileConfigured) {
        setTurnstileToken(null);
        setTurnstileKey((key) => key + 1);
      }
    }
  }

  if (folio) {
    if (convocatoria) {
      return (
        <div id="insc-recibido" ref={receipt} className="pgs-conv-sent" role="region" aria-labelledby="insc-recibido-titulo" tabIndex={-1}>
          <span className="pgs-sent-mark">
            <Check />
          </span>
          <h3 id="insc-recibido-titulo">Recibimos tu postulación</h3>
          <div className="pgs-conv-folio">
            <p>
              Tu folio <strong>{folio}</strong>
            </p>
            <button type="button" className="pgs-conv-textbutton" onClick={() => void copyFolio()}>
              {copy === 'done' ? 'Folio copiado' : 'Copiar folio'}
            </button>
          </div>
          {copy === 'failed' && (
            <p className="pgs-conv-hint" role="status">
              No pudimos copiarlo: mantén presionado el número para copiarlo.
            </p>
          )}
          <p>Guarda tu folio: puedes copiarlo o sacar una captura de esta pantalla.</p>
          <p>Este comprobante confirma la recepción. La organización te informará el resultado de la preselección por llamada, correo o WhatsApp.</p>
        </div>
      );
    }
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

  const row = convocatoria ? 'pgs-conv-row' : 'pgs-form-grid';

  const fullNameField = (
    <Field id="insc-fullName" label="Nombre completo" error={errors.fullName}>
      <input id="insc-fullName" value={values.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" required {...described('fullName')} />
    </Field>
  );

  const rutField = (
    <Field id="insc-rut" label="RUT" error={errors.rut} hint={convocatoria ? 'Lo usamos para identificar tu postulación y no registrarla dos veces.' : undefined}>
      <input
        id="insc-rut"
        value={values.rut}
        onChange={(e) => set('rut', e.target.value)}
        onBlur={(e) => e.target.value && set('rut', formatRut(e.target.value))}
        placeholder="12.345.678-9"
        required
        {...described('rut', convocatoria)}
      />
    </Field>
  );

  const minAgeHint = convocatoria && requirements.minAge > 0 ? `Desde los ${requirements.minAge} años.` : undefined;
  const ageField = fullProfile ? (
    <Field id="insc-birthDate" label="Fecha de nacimiento" error={errors.birthDate} hint={minAgeHint}>
      <input id="insc-birthDate" type="date" value={values.birthDate} onChange={(e) => set('birthDate', e.target.value)} onBlur={checkAge} autoComplete="bday" required {...described('birthDate', Boolean(minAgeHint))} />
    </Field>
  ) : (
    <Field id="insc-age" label="Edad" error={errors.age} hint={minAgeHint}>
      <input
        id="insc-age"
        type="number"
        inputMode="numeric"
        min={convocatoria ? Math.max(requirements.minAge, 1) : 1}
        max={99}
        value={values.age}
        onChange={(e) => set('age', e.target.value)}
        onBlur={checkAge}
        required
        {...described('age', Boolean(minAgeHint))}
      />
    </Field>
  );

  const addressField = fullProfile ? (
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
  );

  const participationField = askParticipation && (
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
  );

  const contactRow = (
    <div className={row}>
      <Field id="insc-phone" label="Teléfono de contacto" error={errors.phone}>
        <input id="insc-phone" type="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="+56 9 1234 5678" required {...described('phone')} />
      </Field>
      <Field id="insc-email" label="Correo electrónico" error={errors.email}>
        <input id="insc-email" type="email" value={values.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" required {...described('email')} />
      </Field>
    </div>
  );

  const instagramField = (
    <Field id="insc-instagram" label={requirements.instagram ? 'Instagram' : 'Instagram (opcional)'} error={errors.instagram}>
      <input id="insc-instagram" value={values.instagram} onChange={(e) => set('instagram', e.target.value)} placeholder="@usuario" autoCapitalize="none" required={requirements.instagram} {...described('instagram')} />
    </Field>
  );

  const profileFields = fullProfile && (
    <>
      <div className={row}>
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
  );

  const photoField =
    requirements.photo &&
    (convocatoria ? (
      <div className={`pgs-field${errors.photoUrl ? ' has-error' : ''}`}>
        <p className="pgs-conv-label">Tu foto</p>
        <div className="pgs-conv-file">
          <input
            ref={photoInput}
            id="insc-photoUrl"
            type="file"
            accept={PHOTO_TYPES.join(',')}
            className="pgs-conv-file-input"
            onChange={(e) => void choosePhoto(e.target)}
            disabled={uploading}
            tabIndex={picked ? -1 : undefined}
            aria-hidden={picked ? true : undefined}
            {...described('photoUrl', true)}
          />
          {picked ? (
            <div className="pgs-conv-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={picked.url} alt="Vista previa de tu foto" />
              <div>
                <span className="pgs-conv-filename" title={picked.name}>
                  {shortFileName(picked.name)}
                </span>
                <p className="pgs-conv-hint" role="status">
                  {uploading ? 'Subiendo foto…' : 'Foto lista.'}
                </p>
                <button type="button" id="insc-photoUrl-cambiar" className="pgs-conv-textbutton" onClick={() => photoInput.current?.click()} disabled={uploading}>
                  Cambiar
                </button>
                <button type="button" className="pgs-conv-textbutton" onClick={removePhoto} disabled={uploading}>
                  Quitar
                </button>
              </div>
            </div>
          ) : (
            <label htmlFor="insc-photoUrl" className="pgs-conv-file-button">
              Elegir foto
            </label>
          )}
        </div>
        <p className="pgs-conv-hint" id="insc-photoUrl-hint">
          De frente y con buena luz. JPG, PNG o WebP, hasta 5 MB.
        </p>
        {errors.photoUrl && (
          <p className="pgs-field-error" id="insc-photoUrl-error">
            {errors.photoUrl}
          </p>
        )}
      </div>
    ) : (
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
    ));

  const motivationHint = convocatoria ? (
    <>
      {requirements.originComuna ? `Cuéntanos qué te une a ${requirements.originComuna} y por qué te gustaría representarla.` : 'Cuéntanos por qué te gustaría participar.'}{' '}
      <span className="pgs-conv-count">
        {values.motivacion.length}/{MOTIVATION_MAX_LENGTH}
      </span>
    </>
  ) : undefined;
  const motivationField = !fullProfile && (
    <Field id="insc-motivacion" label={convocatoria ? 'Tu motivación' : '¿Por qué quieres participar?'} error={errors.motivacion} hint={motivationHint}>
      <textarea id="insc-motivacion" rows={4} value={values.motivacion} onChange={(e) => set('motivacion', e.target.value)} required {...described('motivacion', convocatoria)} />
    </Field>
  );

  const guardianFields = showGuardian && (
    <div className={row}>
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
  );

  const declarations = (
    <>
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
      {convocatoria && <p className="pgs-conv-hint">La política se abre en otra pestaña: no pierdes lo que escribiste.</p>}
    </>
  );

  const sendBlock = (
    <>
      <input ref={honeypot} type="text" name={CANDIDATE_HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" aria-hidden="true" className="pgs-hp" />
      <TurnstileWidget key={turnstileKey} action="candidate-application" onToken={setTurnstileToken} />
      {serverError && (
        <p className="pgs-form-error" role="alert">
          {serverError}
        </p>
      )}
      <button type="submit" className={`pgs-btn ${convocatoria ? 'is-gold' : 'is-ink pgs-btn-block'}`} disabled={status === 'sending' || uploading || (isTurnstileConfigured && !turnstileToken)}>
        <span>{status === 'sending' ? 'Enviando…' : convocatoria ? 'Enviar mi postulación' : 'Enviar inscripción'}</span>
        <Arrow className="pgs-btn-icon" />
      </button>
    </>
  );

  if (convocatoria) {
    const errorKeys = Object.keys(errors).sort((a, b) => fieldRank(a) - fieldRank(b));
    return (
      <form className="pgs-form pgs-conv-form" onSubmit={submit} noValidate aria-label="Formulario de postulación">
        {showSummary && errorKeys.length > 0 && (
          // El id le da el margen de salto de la página (`[id]`), que lo deja bajo la barra fija.
          <div ref={summary} id="insc-resumen" className="pgs-conv-errors" role="group" aria-labelledby="insc-errores" tabIndex={-1}>
            <p id="insc-errores">{errorKeys.length === 1 ? 'Revisa este dato:' : 'Revisa estos datos:'}</p>
            <ul>
              {errorKeys.map((key) => (
                <li key={key}>
                  {FIELD_LABELS[key] ? (
                    <a href={`#insc-${key}`} onClick={(event) => focusField(event, key)}>
                      {FIELD_LABELS[key]}: {errors[key]}
                    </a>
                  ) : (
                    errors[key]
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <fieldset>
          <legend>Tus datos</legend>
          {fullNameField}
          <div className={row}>
            {rutField}
            {ageField}
          </div>
          {addressField}
          {participationField}
          {contactRow}
          {instagramField}
          {guardianFields}
        </fieldset>
        <fieldset>
          <legend>Tu presentación</legend>
          {profileFields}
          {photoField}
          {motivationField}
        </fieldset>
        <fieldset>
          <legend>Revisa y envía</legend>
          {declarations}
          {sendBlock}
        </fieldset>
      </form>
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
      {fullNameField}
      <div className={row}>
        {rutField}
        {ageField}
      </div>
      {addressField}
      {participationField}
      {contactRow}
      {instagramField}
      {profileFields}
      {photoField}
      {motivationField}
      {guardianFields}
      {declarations}
      {sendBlock}
    </form>
  );
}
