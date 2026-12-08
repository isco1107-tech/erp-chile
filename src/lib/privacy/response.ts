import type { DataSubjectRequestType } from '@prisma/client';
import { REQUEST_TYPE_LABELS } from './constants';

/**
 * Respuesta de la empresa al titular (art. 11, Ley 21.719): por escrito, con
 * prueba de lo enviado y, si se niega algo, con causal fundada y la advertencia
 * de que puede reclamar ante la Agencia dentro de 30 días hábiles. Textos y
 * causales en un solo lugar para que el abogado de la empresa los revise.
 */

/** Plazo para reclamar ante la Agencia tras una denegación, en días hábiles. */
export const AGENCY_COMPLAINT_BUSINESS_DAYS = 30;

export const DENIAL_CAUSES = {
  LEGAL_RETENTION: 'Conservación exigida por ley o por una obligación contractual vigente',
  THIRD_PARTY_RIGHTS: 'Se afectarían los derechos o la privacidad de otras personas',
  LEGAL_SECRECY: 'Los datos están sujetos a secreto o reserva legal',
  LEGAL_CLAIMS: 'Son necesarios para formular, ejercer o defender reclamaciones o acciones legales',
  JUDICIAL_OR_INVESTIGATION: 'Existe una resolución judicial o administrativa, o una investigación en curso, que lo impide',
  IDENTITY_NOT_VERIFIED: 'No fue posible verificar la identidad de quien pide, o su facultad para representar al titular',
  NO_DATA_HELD: 'No tratamos datos personales de quien consulta',
  MANIFESTLY_UNFOUNDED: 'La solicitud es manifiestamente infundada o repite una ya respondida sin motivo nuevo',
  OTHER_LEGAL: 'Otra causal legal (se explica en el detalle)',
} as const;

export type DenialCause = keyof typeof DENIAL_CAUSES;
export const DENIAL_CAUSE_KEYS = Object.keys(DENIAL_CAUSES) as DenialCause[];

export const REPRESENTATION_BASES = {
  LEGAL_REPRESENTATIVE: 'Representante legal',
  ATTORNEY: 'Mandatario (poder simple o notarial)',
  HEIR: 'Heredero de una persona fallecida',
  PARENT_OR_GUARDIAN: 'Padre, madre o tutor de un menor',
} as const;

export type RepresentationBasis = keyof typeof REPRESENTATION_BASES;
export const REPRESENTATION_BASIS_KEYS = Object.keys(REPRESENTATION_BASES) as RepresentationBasis[];

export type ResponseKind = 'FULFILLED' | 'DENIED';

export interface ResponseDraftInput {
  companyName: string;
  contactEmail?: string | null;
  requestType: DataSubjectRequestType;
  kind: ResponseKind;
  /** Lo que la empresa le dice al titular (qué hizo, o por qué no). Texto libre de una persona del equipo. */
  message: string;
  cause?: DenialCause;
}

export interface ResponseDraft {
  subject: string;
  text: string;
}

/** Mínimo de caracteres de la explicación: una denegación sin fundamento no cumple la ley. */
export const MIN_RESPONSE_MESSAGE = 20;

/** Devuelve el motivo por el que la respuesta no se puede enviar, o `null` si está bien. */
export function responseProblem(input: { kind: ResponseKind; message: string; cause?: DenialCause }): string | null {
  if (input.message.trim().length < MIN_RESPONSE_MESSAGE) return `Escribe la respuesta para el titular (mínimo ${MIN_RESPONSE_MESSAGE} caracteres)`;
  if (input.kind === 'DENIED') {
    if (!input.cause) return 'Elige la causal de la denegación: la ley exige fundarla';
    if (!(input.cause in DENIAL_CAUSES)) return 'La causal elegida no es válida';
  }
  return null;
}

/**
 * Arma el correo. La denegación SIEMPRE lleva la causal y el aviso del reclamo
 * ante la Agencia: no depende de que quien responde se acuerde de escribirlos.
 */
export function buildResponseDraft(input: ResponseDraftInput): ResponseDraft {
  const typeLabel = REQUEST_TYPE_LABELS[input.requestType].toLowerCase();
  const lines = ['Hola,', ''];

  if (input.kind === 'FULFILLED') {
    lines.push(`${input.companyName} responde a tu solicitud de ${typeLabel} sobre tus datos personales:`, '', input.message.trim());
  } else {
    lines.push(
      `${input.companyName} revisó tu solicitud de ${typeLabel} sobre tus datos personales y no puede acogerla, total o parcialmente, por el siguiente motivo:`,
      '',
      `Causal: ${input.cause ? DENIAL_CAUSES[input.cause] : ''}.`,
      '',
      input.message.trim(),
      '',
      `Si no estás de acuerdo, puedes presentar un reclamo ante la Agencia de Protección de Datos Personales dentro de ${AGENCY_COMPLAINT_BUSINESS_DAYS} días hábiles contados desde que recibas este mensaje.`
    );
  }

  if (input.contactEmail) lines.push('', `Si tienes dudas, escríbenos a ${input.contactEmail}.`);
  return {
    subject: input.kind === 'FULFILLED' ? `Respuesta a tu solicitud de ${typeLabel} de datos personales` : `Respuesta a tu solicitud de ${typeLabel}: no pudimos acogerla`,
    text: lines.join('\n'),
  };
}
