import { REQUEST_EXTENSION_DAYS, REQUEST_RESPONSE_DAYS } from './constants';
import { LEGAL_BASIS_LABELS, activitySubprocessors, type ProcessingActivity } from './processing-activities';
import { AGENCY_COMPLAINT_BUSINESS_DAYS } from './response';
import type { Subprocessor } from './subprocessors';

/**
 * Política de privacidad pública de UNA empresa (art. 14 ter, Ley 21.719), armada con lo que el
 * sistema hace de verdad (registro de actividades y subencargados) y con lo que la empresa define
 * en su perfil. Regla: nunca se inventa un dato. Lo que la empresa no definió aparece como
 * «No definido» y se lista en `gaps` para que lo complete. Texto sujeto a validación legal.
 */

export interface CompanyPolicyProfile {
  rightsEmail: string | null;
  rightsAddress: string | null;
  representativeName: string | null;
  dpoName: string | null;
  dpoEmail: string | null;
  usesAi: boolean;
  aiProviders: string | null;
  usesProfiling: boolean;
  profilingLogic: string | null;
  retentionNotes: string | null;
  version: number;
}

export interface CompanyPolicyInput {
  company: { businessName: string; rut: string | null; address: string | null; email: string | null };
  profile: CompanyPolicyProfile | null;
  activities: readonly ProcessingActivity[];
  subprocessors: readonly Subprocessor[];
  /** Enlace del formulario de derechos de la empresa. */
  rightsUrl: string;
}

export interface PolicySection {
  id: string;
  title: string;
  paragraphs: string[];
  /** Lista (viñetas) opcional. */
  items?: string[];
}

export interface CompanyPolicy {
  sections: PolicySection[];
  /** Datos que la empresa aún debe definir para que la política esté completa. */
  gaps: string[];
}

const UNDEFINED_TEXT = 'No definido por la empresa.';
const text = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

export function buildCompanyPolicy(input: CompanyPolicyInput): CompanyPolicy {
  const { company, profile, activities, rightsUrl } = input;
  const gaps: string[] = [];
  const rightsEmail = text(profile?.rightsEmail) ?? text(company.email);
  if (!rightsEmail) gaps.push('correo para ejercer derechos');
  if (!text(company.rut)) gaps.push('RUT de la empresa (Perfil de Empresa)');
  if (!text(company.address) && !text(profile?.rightsAddress)) gaps.push('domicilio de la empresa');
  if (!text(profile?.dpoName) && !text(profile?.dpoEmail)) gaps.push('encargado de prevención o delegado de protección de datos (si lo tiene)');
  if (profile?.usesProfiling && !text(profile.profilingLogic)) gaps.push('lógica y consecuencias del perfilamiento');
  if (profile?.usesAi && !text(profile.aiProviders)) gaps.push('proveedores de IA que usa');
  if (!text(profile?.retentionNotes)) gaps.push('observaciones sobre plazos de conservación');

  const identity = [`Responsable: ${company.businessName}${company.rut ? ` (${company.rut})` : ''}.`];
  identity.push(`Domicilio: ${text(profile?.rightsAddress) ?? text(company.address) ?? UNDEFINED_TEXT}`);
  identity.push(`Correo para consultas y derechos: ${rightsEmail ?? UNDEFINED_TEXT}`);
  if (text(profile?.representativeName)) identity.push(`Representante: ${profile!.representativeName}.`);

  const dpo = text(profile?.dpoName) || text(profile?.dpoEmail)
    ? [`Encargado de prevención / delegado de protección de datos: ${[text(profile?.dpoName), text(profile?.dpoEmail)].filter(Boolean).join(' — ')}.`]
    : ['La empresa no ha designado un delegado de protección de datos.'];

  const subs = new Map<string, Subprocessor>();
  for (const activity of activities) for (const sub of activitySubprocessors(activity, input.subprocessors)) subs.set(sub.id, sub);
  const international = [...subs.values()].filter((s) => s.international);

  const sections: PolicySection[] = [
    { id: 'responsable', title: '1. Quién es el responsable de tus datos', paragraphs: identity },
    { id: 'delegado', title: '2. Delegado de protección de datos', paragraphs: dpo },
    {
      id: 'datos',
      title: '3. Qué datos tratamos y para qué',
      paragraphs: ['Estas son las actividades de tratamiento que realizamos, con su finalidad y el fundamento que las autoriza.'],
      items: activities.map(
        (a) => `${a.name} — Titulares: ${a.dataSubjects}. Datos: ${a.dataCategories.join(', ')}. Finalidad: ${a.purpose} Fundamento: ${a.legalBasis.map((b) => LEGAL_BASIS_LABELS[b]).join('; ')}.${a.sensitive ? ' Incluye datos sensibles o de menores, con protección reforzada.' : ''}`
      ),
    },
    {
      id: 'origen',
      title: '4. De dónde obtenemos los datos',
      paragraphs: ['Los datos los entregas tú (o tu madre, padre o apoderado, si eres menor de edad) en nuestros formularios, o se generan al usar nuestros servicios (por ejemplo, tus compras o tu asistencia). No compramos bases de datos de terceros.'],
    },
    {
      id: 'destinatarios',
      title: '5. A quién comunicamos tus datos',
      paragraphs: ['No vendemos tus datos. Los comunicamos a los proveedores que nos permiten prestar el servicio y, cuando la ley lo exige, a las autoridades.'],
      items: [...subs.values()].map((s) => `${s.name}: ${s.service}.`),
    },
    {
      id: 'transferencias',
      title: '6. Transferencias internacionales',
      paragraphs: international.length
        ? ['Algunos de estos proveedores tratan datos fuera de Chile:']
        : ['No transferimos tus datos fuera de Chile.'],
      items: international.map((s) => `${s.name} (${s.location}).`),
    },
    {
      id: 'conservacion',
      title: '7. Cuánto tiempo conservamos tus datos',
      paragraphs: [text(profile?.retentionNotes) ?? UNDEFINED_TEXT],
      items: activities.map((a) => `${a.name}: ${a.retention}`),
    },
    {
      id: 'derechos',
      title: '8. Tus derechos y cómo ejercerlos',
      paragraphs: [
        `Puedes pedir acceso, rectificación, supresión, oposición, portabilidad y bloqueo temporal de tus datos, y retirar tu consentimiento cuando quieras, sin efecto retroactivo. Hazlo en ${rightsUrl}${rightsEmail ? ` o escribiendo a ${rightsEmail}` : ''}.`,
        `Respondemos dentro de ${REQUEST_RESPONSE_DAYS} días corridos, prorrogables una vez por hasta ${REQUEST_EXTENSION_DAYS} días más con aviso y motivo. Una solicitud de bloqueo temporal se responde en 2 días hábiles. El primer acceso de cada trimestre es gratuito.`,
        `Si no estás conforme con la respuesta, puedes reclamar ante la Agencia de Protección de Datos Personales dentro de ${AGENCY_COMPLAINT_BUSINESS_DAYS} días hábiles desde que la recibas.`,
      ],
    },
    {
      id: 'automatizacion',
      title: '9. Decisiones automatizadas y perfilamiento',
      paragraphs: profile?.usesProfiling
        ? [`Usamos perfilamiento. ${text(profile.profilingLogic) ?? UNDEFINED_TEXT}`, 'Tienes derecho a pedir que no se tomen decisiones sobre ti basadas solo en tratamiento automatizado y a que una persona las revise.']
        : ['No tomamos decisiones sobre ti basadas únicamente en tratamiento automatizado ni elaboramos perfiles.'],
    },
    {
      id: 'ia',
      title: '10. Inteligencia artificial',
      paragraphs: profile?.usesAi
        ? [`Usamos herramientas de inteligencia artificial${text(profile.aiProviders) ? ` de: ${profile.aiProviders}` : ''}. Un asistente propone, y una persona decide.`]
        : ['No usamos inteligencia artificial con tus datos personales.'],
    },
  ];
  return { sections, gaps };
}
