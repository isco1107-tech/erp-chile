import 'server-only';

import { sendEmail } from '@/lib/email/mailer';
import { REQUEST_TYPE_LABELS } from '@/lib/privacy/constants';
import { buildResponseDraft, responseProblem, type DenialCause, type ResponseKind } from '@/lib/privacy/response';
import { prisma } from '@/lib/prisma';
import { DataProtectionError } from './errors';
import { getDataSubjectRequest, type RequestView } from './requests.service';

/**
 * Responder al titular (art. 11, Ley 21.719): sale por escrito desde el sistema y
 * queda la prueba (fecha, destino, texto íntegro). El destino es SIEMPRE el correo
 * con que se hizo la solicitud —nunca uno que escriba quien responde—, para no
 * entregar datos a un tercero. Si el correo no sale, la solicitud no se cierra.
 */

export interface RespondInput {
  kind: ResponseKind;
  message: string;
  cause?: DenialCause;
}

export async function respondToDataSubjectRequest(companyId: string, id: string, userId: string, input: RespondInput): Promise<RequestView> {
  const current = await prisma.dataSubjectRequest.findFirst({ where: { id, companyId } });
  if (!current) throw new DataProtectionError('Solicitud no encontrada');
  if (current.responseSentAt) throw new DataProtectionError('Esta solicitud ya tiene una respuesta enviada');
  if (current.status === 'RESOLVED' || current.status === 'REJECTED') throw new DataProtectionError('La solicitud ya está cerrada');

  const problem = responseProblem(input);
  if (problem) throw new DataProtectionError(problem);
  // Entregar o corregir datos sin saber a quién se los das; negar por «no se pudo verificar» sí corresponde sin verificar.
  if (input.kind === 'FULFILLED' && !current.identityVerifiedAt) {
    throw new DataProtectionError('Antes de responder, verifica la identidad de quien pidió la solicitud');
  }

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { businessName: true, email: true } });
  if (!company) throw new DataProtectionError('Empresa no encontrada');

  const draft = buildResponseDraft({
    companyName: company.businessName,
    contactEmail: company.email,
    requestType: current.type,
    kind: input.kind,
    message: input.message,
    cause: input.cause,
  });
  const escaped = draft.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
  const delivery = await sendEmail({ to: current.requesterEmail, subject: draft.subject, text: draft.text, html: `<p>${escaped}</p>`, companyId });
  if (delivery.status === 'failed') {
    throw new DataProtectionError('El correo no pudo enviarse. Revisa la cuenta de correo de la empresa (Configuración → Integraciones) e inténtalo de nuevo.');
  }
  if (delivery.status === 'logged') {
    throw new DataProtectionError('No hay un proveedor de correo configurado, así que la respuesta no salió. Configúralo e inténtalo de nuevo.');
  }

  const now = new Date();
  const closedStatus = input.kind === 'FULFILLED' ? 'RESOLVED' : 'REJECTED';
  const result = await prisma.dataSubjectRequest.updateMany({
    where: { id, companyId, responseSentAt: null },
    data: {
      status: closedStatus,
      handledById: userId,
      resolvedAt: current.resolvedAt ?? now,
      resolutionNote: current.resolutionNote?.trim() ? current.resolutionNote : `Respondida por escrito el ${now.toISOString().slice(0, 10)} (${REQUEST_TYPE_LABELS[current.type]}).`,
      denialCause: input.kind === 'DENIED' ? (input.cause ?? null) : null,
      responseSentAt: now,
      responseTo: current.requesterEmail,
      responseSubject: draft.subject,
      responseBody: draft.text,
      responseDelivery: delivery.status,
    },
  });
  if (result.count === 0) throw new DataProtectionError('Esta solicitud ya tiene una respuesta enviada');
  const updated = await getDataSubjectRequest(companyId, id);
  if (!updated) throw new DataProtectionError('Solicitud no encontrada');
  return updated;
}
