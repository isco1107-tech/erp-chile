/**
 * Página de convocatoria del micrositio (`options.focus = 'convocatoria'`): se
 * arma para que quien llega desde Instagram o WhatsApp vea los requisitos y
 * postule en un toque. Pura y sin datos de ningún certamen: cada texto sale de
 * lo configurado (nombre, comuna, requisitos, contacto, plazo); lo que no
 * existe se omite, nunca se inventa.
 */

import { z } from 'zod';
import { formatHeightMeters, type RegistrationRequirements } from './registration-requirements';

export const PAGEANT_FOCUSES = ['certamen', 'convocatoria'] as const;
export type PageantFocus = (typeof PAGEANT_FOCUSES)[number];
export const pageantFocusSchema = z.enum(PAGEANT_FOCUSES).catch('certamen').default('certamen');

export const PAGEANT_FOCUS_INFO: Record<PageantFocus, { label: string; description: string }> = {
  certamen: { label: 'El certamen', description: 'Portada del evento y sus secciones, como siempre.' },
  convocatoria: { label: 'Convocatoria', description: 'Primero los requisitos y el formulario: para la etapa de postulaciones.' },
};

/** Qué parte de la foto de portada no se debe recortar en la página de convocatoria. */
export const PAGEANT_COVER_FOCUSES = ['top', 'center', 'left', 'right'] as const;
export type PageantCoverFocus = (typeof PAGEANT_COVER_FOCUSES)[number];
export const pageantCoverFocusSchema = z.enum(PAGEANT_COVER_FOCUSES).catch('top').default('top');

export const PAGEANT_COVER_FOCUS_INFO: Record<PageantCoverFocus, { label: string; position: string }> = {
  top: { label: 'Arriba', position: '50% 20%' },
  center: { label: 'Centro', position: '50% 50%' },
  left: { label: 'Izquierda', position: '25% 30%' },
  right: { label: 'Derecha', position: '75% 30%' },
};

/** Los cuatro estados de la convocatoria. Quien decide si se reciben envíos es el servidor. */
export type ConvocatoriaState = 'open' | 'soon' | 'closed' | 'finished';

export const CONVOCATORIA_STATE_LABELS: Record<ConvocatoriaState, string> = {
  open: 'Postulaciones abiertas',
  soon: 'Próximamente',
  closed: 'Postulaciones cerradas',
  finished: 'Certamen finalizado',
};

export function convocatoriaState(
  input: { registrationOpen: boolean; notice: 'soon' | 'closed' | null; hasResults: boolean; galaDate: string | null },
  now: Date
): ConvocatoriaState {
  if (input.registrationOpen) return 'open';
  if (input.hasResults || (input.galaDate && new Date(input.galaDate).getTime() <= now.getTime())) return 'finished';
  return input.notice === 'soon' ? 'soon' : 'closed';
}

/** «a, b y c». */
export function joinSpanish(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

const present = (value: string | null | false | undefined): value is string => Boolean(value);

/** La línea de la portada: «Desde los 18 años · Chilena · Oriunda o residente de Temuco». */
export function requirementSummary(requirements: RegistrationRequirements): string[] {
  return [
    `Desde los ${requirements.minAge} años`,
    requirements.chileanNationality && 'Chilena',
    requirements.originComuna && `Oriunda o residente de ${requirements.originComuna}`,
    requirements.minHeightCm ? `Desde ${formatHeightMeters(requirements.minHeightCm)}` : null,
    requirements.instagram && 'Con Instagram',
  ].filter(present);
}

/** «Puedes postular si eres chilena, tienes 18 años o más y eres oriunda o residente de Temuco.» */
export function eligibilitySentence(requirements: RegistrationRequirements): string {
  const parts = [
    requirements.chileanNationality && 'eres chilena',
    `tienes ${requirements.minAge} años o más`,
    requirements.originComuna && `eres oriunda o residente de ${requirements.originComuna}`,
    requirements.minHeightCm ? `mides al menos ${formatHeightMeters(requirements.minHeightCm)}` : null,
    requirements.instagram && 'tienes Instagram',
  ].filter(present);
  return `Puedes postular si ${joinSpanish(parts)}.`;
}

export interface ConvocatoriaItem {
  title: string;
  detail?: string;
}

/** Las condiciones, cada una por separado («oriunda o residente» es UNA condición con dos formas de cumplirla). */
export function conditionList(requirements: RegistrationRequirements): ConvocatoriaItem[] {
  const items: Array<ConvocatoriaItem | null> = [
    requirements.chileanNationality ? { title: 'Ser chilena' } : null,
    { title: `Tener ${requirements.minAge} años o más` },
    requirements.originComuna ? { title: `Ser oriunda o residente de ${requirements.originComuna}`, detail: 'Basta con una de las dos.' } : null,
    requirements.minHeightCm ? { title: `Medir al menos ${formatHeightMeters(requirements.minHeightCm)}` } : null,
    requirements.instagram ? { title: 'Tener cuenta de Instagram' } : null,
  ];
  return items.filter((item): item is ConvocatoriaItem => item !== null);
}

/** Lo que conviene tener a mano antes de empezar. */
export function preparationList(requirements: RegistrationRequirements): ConvocatoriaItem[] {
  const comuna = requirements.originComuna;
  const items: Array<ConvocatoriaItem | null> = [
    requirements.photo ? { title: 'Una foto tuya de frente', detail: 'Clara y con buena luz. JPG, PNG o WebP, de hasta 5 MB.' } : null,
    { title: 'Tu RUT', detail: 'Se usa para que no haya inscripciones duplicadas.' },
    { title: 'Tu teléfono y tu correo', detail: 'Para avisarte el resultado.' },
    requirements.fullProfile
      ? { title: 'Tus datos de la ficha', detail: 'Dirección, fecha de nacimiento, estatura, medidas, calzado, hobbies y actividad.' }
      : { title: 'Unas líneas sobre ti', detail: comuna ? `Qué te une a ${comuna} y por qué te gustaría representarla.` : 'Por qué quieres participar.' },
  ];
  return items.filter((item): item is ConvocatoriaItem => item !== null);
}

export function coverHelp(requirements: RegistrationRequirements): string {
  return requirements.photo ? 'Ten a mano una foto de frente y tu RUT.' : 'Ten a mano tu RUT.';
}

export function convocatoriaQuestion(comuna: string | null): string {
  return comuna ? `¿Te imaginas representando a ${comuna}?` : '¿Te imaginas siendo candidata?';
}

/** Título de la sección del certamen («Tu historia representa a Temuco»). */
export function storyHeading(comuna: string | null, name: string): { lead: string; accent: string } {
  return comuna ? { lead: 'Tu historia', accent: `representa a ${comuna}` } : { lead: 'Conoce', accent: name };
}

/** La frase del cierre: solo invita a postular mientras las postulaciones están abiertas. */
export function closingLine(state: ConvocatoriaState, comuna: string | null, name: string): string {
  if (state === 'soon') return `${name} abre pronto sus postulaciones.`;
  if (state !== 'open') return `Gracias por tu interés en ${name}.`;
  return comuna ? `Tu historia representa a ${comuna}.` : `Postula a ${name}.`;
}

/** Tres pasos, sin prometer fechas: recibir una postulación no es quedar preseleccionada. */
export function convocatoriaSteps(requirements: RegistrationRequirements | null): ConvocatoriaItem[] {
  const comuna = requirements?.originComuna;
  const data = [
    'Tus datos',
    requirements?.photo && 'una foto de frente',
    !requirements?.fullProfile && (comuna ? `por qué quieres representar a ${comuna}` : 'por qué quieres participar'),
  ].filter(present);
  return [
    { title: 'Envía tu postulación', detail: `${joinSpanish(data)}.` },
    { title: 'Guarda tu folio', detail: 'Aparece en pantalla cuando el sistema confirma que recibió tu postulación.' },
    { title: 'Espera el resultado', detail: 'La organización te avisa tu preselección por llamado, correo o WhatsApp. Enviar la postulación no significa quedar preseleccionada.' },
  ];
}

export interface ConvocatoriaContact {
  whatsapp: boolean;
  email: string | null;
}

/** «escríbenos por WhatsApp o a correo@…» según los canales que existan. */
export function contactPhrase(contact: ConvocatoriaContact): string {
  if (contact.whatsapp && contact.email) return `escríbenos por WhatsApp o a ${contact.email}`;
  if (contact.whatsapp) return 'escríbenos por WhatsApp';
  if (contact.email) return `escríbenos a ${contact.email}`;
  return 'contacta a la organización';
}

/** Preguntas de la postulación, con lo que la convocatoria realmente pide. */
export function convocatoriaFaq(requirements: RegistrationRequirements, contact: ConvocatoriaContact): Array<{ q: string; a: string }> {
  const comuna = requirements.originComuna;
  const items: Array<{ q: string; a: string } | null> = [
    comuna
      ? { q: `¿Puedo postular si soy oriunda de ${comuna} y vivo fuera?`, a: `Sí. El requisito es ser oriunda o residente de ${comuna}: basta con cumplir una de las dos, no ambas. Lo declaras en el formulario.` }
      : null,
    requirements.photo
      ? { q: '¿Qué foto sirve?', a: 'Una foto tuya de frente, clara y con buena luz, en JPG, PNG o WebP, de hasta 5 MB. La eliges desde tu teléfono o tu computador.' }
      : null,
    {
      q: '¿Puedo postular sin Instagram?',
      a: requirements.instagram ? 'No: esta convocatoria pide tu usuario de Instagram.' : 'Sí. Instagram es opcional: puedes dejar ese campo vacío.',
    },
    {
      q: '¿Qué pasa después de enviar?',
      a: `Verás en pantalla tu folio: guárdalo, es el comprobante de que se recibió tu postulación. Si no aparece, no la envíes de nuevo de inmediato: ${contactPhrase(contact)} para confirmar que llegó, sin mandar tu RUT ni tus fotos por mensaje.`,
    },
    { q: '¿Cómo me avisarán el resultado?', a: 'La organización te contacta por llamado, correo o WhatsApp para contarte el resultado de tu preselección.' },
  ];
  return items.filter((item): item is { q: string; a: string } => item !== null);
}

/** Mensajes de WhatsApp de la convocatoria: nunca llevan datos de la persona. */
export const helpMessage = (name: string) => `Hola, tengo una consulta sobre la postulación a ${name}.`;
export const deadlineMessage = (name: string) => `Hola, ¿hasta cuándo se puede postular a ${name}?`;

const words = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];

/** `true` si `text` no agrega ninguna palabra a `reference` (para no decir lo mismo dos veces). */
export function isAlreadySaid(text: string, reference: string | null): boolean {
  if (!reference) return false;
  const said = new Set(words(reference));
  const own = words(text);
  return own.length > 0 && own.every((word) => said.has(word));
}
