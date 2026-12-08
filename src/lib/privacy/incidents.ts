/**
 * Vulneraciones de seguridad (art. 14 sexies, Ley 21.719): a quién hay que avisar y qué
 * debe contener el aviso. El plazo exacto lo fijará la Agencia: aquí solo se exige dejar
 * constancia de la decisión, nunca se «cierra en silencio» un incidente.
 */

export interface IncidentFacts {
  affectsSensitiveData: boolean;
  affectsMinors: boolean;
  affectsEconomicData: boolean;
  agencyNotifiedAt: Date | null;
  subjectsNotifiedAt: Date | null;
  noNotificationReason: string | null;
  dataCategoriesAffected: string | null;
  effectsDescription: string | null;
  preventiveMeasures: string | null;
}

/** Los afectados deben ser informados cuando hay datos sensibles, de menores o económicos. */
export function subjectsMustBeNotified(incident: Pick<IncidentFacts, 'affectsSensitiveData' | 'affectsMinors' | 'affectsEconomicData'>): boolean {
  return incident.affectsSensitiveData || incident.affectsMinors || incident.affectsEconomicData;
}

/** Datos que faltan para que el aviso a la Agencia sea completo. */
export function noticeGaps(incident: Pick<IncidentFacts, 'dataCategoriesAffected' | 'effectsDescription' | 'preventiveMeasures'>): string[] {
  const gaps: string[] = [];
  if (!incident.dataCategoriesAffected?.trim()) gaps.push('categorías de datos afectados');
  if (!incident.effectsDescription?.trim()) gaps.push('posibles consecuencias');
  if (!incident.preventiveMeasures?.trim()) gaps.push('medidas para que no se repita');
  return gaps;
}

/** Motivo por el que no se puede cerrar el incidente, o `null`. Cerrar exige avisar o explicar por qué no. */
export function closingProblem(incident: IncidentFacts): string | null {
  const reason = incident.noNotificationReason?.trim();
  if (!incident.agencyNotifiedAt && !reason) return 'Antes de cerrarlo, registra el aviso a la Agencia o explica por qué no correspondía avisar';
  if (subjectsMustBeNotified(incident) && !incident.subjectsNotifiedAt && !reason) {
    return 'El incidente afecta datos sensibles, de menores o económicos: registra el aviso a los afectados o explica por qué no correspondía';
  }
  return null;
}

export interface BreachNoticeInput {
  companyName: string;
  contactEmail?: string | null;
  /** Qué pasó, en lenguaje claro. */
  description: string;
  dataCategoriesAffected: string;
  effectsDescription: string;
  preventiveMeasures: string;
  containmentActions?: string | null;
}

/**
 * Aviso a las personas afectadas (art. 14 sexies inc. 3): naturaleza de lo ocurrido, qué datos,
 * posibles consecuencias y qué se hizo. Lenguaje claro y sin tecnicismos. Es un borrador: la
 * empresa lo revisa antes de enviarlo.
 */
export function buildBreachNotice(input: BreachNoticeInput): { subject: string; text: string } {
  const lines = [
    'Hola,',
    '',
    `Te escribimos de ${input.companyName} para informarte de un incidente de seguridad que pudo afectar tus datos personales.`,
    '',
    `Qué pasó: ${input.description.trim()}`,
    `Qué datos pudieron verse afectados: ${input.dataCategoriesAffected.trim()}`,
    `Qué consecuencias podría tener para ti: ${input.effectsDescription.trim()}`,
  ];
  if (input.containmentActions?.trim()) lines.push(`Qué hicimos para contenerlo: ${input.containmentActions.trim()}`);
  lines.push(`Qué haremos para que no se repita: ${input.preventiveMeasures.trim()}`);
  lines.push('', 'Te recomendamos estar atento a mensajes o llamadas sospechosas que mencionen estos datos y no compartir claves ni códigos con nadie.');
  if (input.contactEmail) lines.push('', `Si tienes dudas o quieres ejercer tus derechos, escríbenos a ${input.contactEmail}.`);
  return { subject: `Aviso de seguridad de ${input.companyName} sobre tus datos personales`, text: lines.join('\n') };
}
