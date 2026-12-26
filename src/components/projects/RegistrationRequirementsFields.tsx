'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface RequirementsValue {
  minCandidateAge: number;
  requireChileanNationality: boolean;
  /** Comuna de la que debe ser oriunda o residente; `null` = no se exige. */
  requiredOriginComuna: string | null;
  requireCandidateInstagram: boolean;
  requireCandidatePhoto: boolean;
  candidateFullProfile: boolean;
  /** Estatura mínima en cm; `null` = sin mínimo. */
  minCandidateHeightCm: number | null;
}

/**
 * "Qué se le pide a la postulante" (edad mínima, de dónde es oriunda o residente, ser
 * chilena, Instagram, foto). Las usan el formulario de creación/edición del certamen y
 * la configuración de la convocatoria: lo marcado acá es lo que exige el
 * formulario público de inscripción y lo que se publica como requisitos.
 */
export default function RegistrationRequirementsFields({
  value,
  onChange,
  error,
  heightError,
  idPrefix = 'req',
}: {
  value: RequirementsValue;
  onChange: (next: RequirementsValue) => void;
  error?: string;
  heightError?: string;
  idPrefix?: string;
}) {
  const checkbox = (key: 'requireChileanNationality' | 'requireCandidateInstagram' | 'requireCandidatePhoto' | 'candidateFullProfile', label: string, hint: string) => (
    <label htmlFor={`${idPrefix}-${key}`} className="flex cursor-pointer items-start gap-2.5 text-sm">
      <input
        id={`${idPrefix}-${key}`}
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-primary"
        checked={value[key]}
        onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
      />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Requisitos de inscripción</legend>
      <p className="text-xs text-muted-foreground">Lo que marques se exige en el formulario público y se muestra a las postulantes como requisito.</p>
      <div className="max-w-40">
        <Label htmlFor={`${idPrefix}-minAge`}>Edad mínima (años)</Label>
        <Input
          id={`${idPrefix}-minAge`}
          type="number"
          min={1}
          max={99}
          value={value.minCandidateAge}
          onChange={(e) => onChange({ ...value, minCandidateAge: Number(e.target.value) })}
          aria-invalid={!!error}
        />
        {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
      </div>
      <div className="max-w-72">
        <Label htmlFor={`${idPrefix}-origin`}>Oriunda o residente de</Label>
        <Input
          id={`${idPrefix}-origin`}
          maxLength={80}
          placeholder="Sin exigir"
          value={value.requiredOriginComuna ?? ''}
          onChange={(e) => onChange({ ...value, requiredOriginComuna: e.target.value || null })}
          aria-describedby={`${idPrefix}-origin-hint`}
        />
        <p id={`${idPrefix}-origin-hint`} className="mt-1 text-xs text-muted-foreground">
          Comuna o ciudad, por ejemplo Temuco. La postulante lo declara con una casilla y el formulario ya no le pregunta su comuna: queda esta en su ficha. Vacío = no se exige.
        </p>
      </div>
      {checkbox('requireChileanNationality', 'Ser chilena', 'La postulante debe declararlo con una casilla al inscribirse.')}
      {checkbox('requireCandidateInstagram', 'Instagram de la candidata', 'Debe escribir su usuario de Instagram.')}
      {checkbox('requireCandidatePhoto', 'Foto de la candidata', 'Debe subir una foto suya en el formulario (JPG, PNG o WEBP, hasta 5 MB).')}
      {checkbox(
        'candidateFullProfile',
        'Ficha ampliada',
        'En vez de edad, comuna y motivación, el formulario pide dirección, fecha de nacimiento, medidas (estatura, cintura y caderas), calzado, hobbies y actividad, además de correo, teléfono e Instagram.'
      )}
      {value.candidateFullProfile ? (
        <div className="max-w-56 pl-6">
          <Label htmlFor={`${idPrefix}-minHeight`}>Estatura mínima (cm)</Label>
          <Input
            id={`${idPrefix}-minHeight`}
            type="number"
            inputMode="numeric"
            min={100}
            max={230}
            placeholder="Sin mínimo"
            value={value.minCandidateHeightCm ?? ''}
            onChange={(e) => onChange({ ...value, minCandidateHeightCm: e.target.value === '' ? null : Number(e.target.value) })}
            aria-invalid={!!heightError}
            aria-describedby={`${idPrefix}-minHeight-hint`}
          />
          {heightError ? (
            <p className="mt-1 text-sm text-destructive">{heightError}</p>
          ) : (
            <p id={`${idPrefix}-minHeight-hint`} className="mt-1 text-xs text-muted-foreground">
              Por ejemplo 165 para 1,65 m. Vacío = sin mínimo. Se exige al enviar y se muestra como requisito.
            </p>
          )}
        </div>
      ) : (
        value.minCandidateHeightCm !== null && (
          <p className="pl-6 text-xs text-muted-foreground">
            La estatura mínima ({value.minCandidateHeightCm} cm) no se exige sin la ficha ampliada, porque solo ella pide la estatura.
          </p>
        )
      )}
    </fieldset>
  );
}
