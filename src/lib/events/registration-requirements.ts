/**
 * Requisitos de inscripción de un certamen (los que la organización marca al
 * crearlo). Módulo puro, sin `'use client'`: lo comparten el formulario
 * público, el servidor y las pantallas que listan los requisitos, para que lo
 * que se le pide a la postulante y lo que se valida sea siempre lo mismo.
 */
export interface RegistrationRequirements {
  /** Edad mínima al momento de postular. */
  minAge: number;
  /** Debe declarar ser chilena (casilla; no se contrasta con ningún registro). */
  chileanNationality: boolean;
  /** Comuna de la que debe declarar ser oriunda o residente (casilla); `null` = no se exige. */
  originComuna: string | null;
  /** Debe escribir su usuario de Instagram. */
  instagram: boolean;
  /** Debe subir una foto suya. */
  photo: boolean;
  /**
   * «Ficha ampliada»: el formulario pide dirección, fecha de nacimiento, medidas,
   * calzado, hobbies y actividad en vez de edad, comuna, correo y motivación.
   */
  fullProfile: boolean;
  /**
   * Estatura mínima en centímetros (`null` = sin mínimo). Solo rige con la
   * ficha ampliada, que es el único formulario que pide la estatura.
   */
  minHeightCm: number | null;
  /**
   * Comunas por las que se puede participar, en el orden en que se ofrecen.
   * Con al menos una, la postulante debe elegir una de ellas; vacío = no se pregunta.
   */
  participationComunas: string[];
}

export const DEFAULT_REGISTRATION_REQUIREMENTS: RegistrationRequirements = {
  minAge: 18,
  chileanNationality: false,
  originComuna: null,
  instagram: true,
  photo: false,
  fullProfile: false,
  minHeightCm: null,
  participationComunas: [],
};

/** Arma los requisitos desde las columnas de `Project`. */
export function requirementsFromProject(project: {
  minCandidateAge: number;
  requireChileanNationality: boolean;
  requiredOriginComuna: string | null;
  requireCandidateInstagram: boolean;
  requireCandidatePhoto: boolean;
  candidateFullProfile: boolean;
  minCandidateHeightCm: number | null;
  participationComunas: string[];
}): RegistrationRequirements {
  return {
    minAge: project.minCandidateAge,
    chileanNationality: project.requireChileanNationality,
    originComuna: project.requiredOriginComuna?.trim() || null,
    instagram: project.requireCandidateInstagram,
    photo: project.requireCandidatePhoto,
    fullProfile: project.candidateFullProfile,
    // Sin ficha ampliada no se pide la estatura: el mínimo guardado queda en pausa (vuelve al reactivarla).
    minHeightCm: project.candidateFullProfile ? project.minCandidateHeightCm : null,
    participationComunas: project.participationComunas,
  };
}

/** 165 → «1,65 m» (como se dice la estatura en Chile). */
export function formatHeightMeters(cm: number): string {
  return `${(cm / 100).toFixed(2).replace('.', ',')} m`;
}

/** Lista legible ("Tener al menos 18 años", "Ser chilena"…) para mostrar en el sitio y en la inscripción. */
export function describeRequirements(requirements: RegistrationRequirements): string[] {
  const items = [`Tener al menos ${requirements.minAge} años`];
  if (requirements.minHeightCm) items.push(`Medir al menos ${formatHeightMeters(requirements.minHeightCm)}`);
  if (requirements.originComuna) items.push(`Ser oriunda o residente de ${requirements.originComuna}`);
  if (requirements.chileanNationality) items.push('Ser chilena');
  if (requirements.instagram) items.push('Tener una cuenta de Instagram');
  if (requirements.photo) items.push('Subir una foto tuya al inscribirte');
  return items;
}

export interface RegistrationAnswers {
  age?: number | null;
  heightCm?: number | null;
  instagram?: string | null;
  photoUrl?: string | null;
  declaraNacionalidadChilena?: boolean | null;
  declaraOrigen?: boolean | null;
  participationComuna?: string | null;
}

/**
 * Qué requisito no se cumple, por campo del formulario. Vacío = cumple todo.
 * Se usa igual en el navegador (para avisar antes de enviar) y en el servidor
 * (la barrera real).
 */
export function checkRegistrationRequirements(requirements: RegistrationRequirements, answers: RegistrationAnswers): Record<string, string> {
  const problems: Record<string, string> = {};
  if (typeof answers.age === 'number' && answers.age < requirements.minAge) {
    problems.age = `Debes tener al menos ${requirements.minAge} años para postular.`;
  }
  if (requirements.minHeightCm && typeof answers.heightCm === 'number' && answers.heightCm < requirements.minHeightCm) {
    problems.heightCm = `Este certamen pide medir al menos ${formatHeightMeters(requirements.minHeightCm)} (${requirements.minHeightCm} cm).`;
  }
  if (requirements.originComuna && answers.declaraOrigen !== true) {
    problems.declaraOrigen = `Este certamen es solo para candidatas oriundas o residentes de ${requirements.originComuna}: marca la casilla para confirmarlo.`;
  }
  if (requirements.chileanNationality && answers.declaraNacionalidadChilena !== true) {
    problems.declaraNacionalidadChilena = 'Este certamen es solo para candidatas chilenas: marca la casilla para confirmarlo.';
  }
  if (requirements.instagram && !answers.instagram?.trim()) {
    problems.instagram = 'Escribe tu usuario de Instagram';
  }
  if (requirements.photo && !answers.photoUrl) {
    problems.photoUrl = 'Sube una foto tuya para inscribirte';
  }
  if (requirements.participationComunas.length > 0) {
    const chosen = answers.participationComuna?.trim();
    // Una comuna que no está en la lista (formulario viejo o envío armado a mano) no se guarda.
    if (!chosen) problems.participationComuna = 'Elige en qué comuna participarás';
    else if (!requirements.participationComunas.includes(chosen)) problems.participationComuna = 'Elige una de las comunas de la lista. Si no aparece, recarga la página.';
  }
  return problems;
}

/** Carpeta del almacenamiento donde caen las fotos subidas desde el formulario público (la ruta de subida y la de envío deben coincidir). */
export function applicationPhotoPrefix(companyId: string): string {
  return `candidates/${companyId}/applications/`;
}
