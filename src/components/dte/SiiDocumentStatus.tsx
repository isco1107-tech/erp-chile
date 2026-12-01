'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, RefreshCw, Send, XCircle } from 'lucide-react';
import type { SiiSubmissionStatus } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Tone } from '@/components/ui/tone';
import { refreshSalesDocumentSiiStatusAction, resolveUnconfirmedSubmissionAction, submitSalesDocumentToSiiAction } from '@/modules/dte/actions/sii.actions';
import { useConfirm } from '@/components/ui/confirm-provider';
import { SII_STATUS_LABELS } from '@/modules/dte/schema';

/**
 * Estado del documento ante el SII, con la acción que corresponde: enviar si
 * está pendiente, consultar si ya se envió. El servidor vuelve a validar todo
 * (estado, permisos, empresa); los botones solo evitan ofrecer lo imposible.
 */

const TONE: Record<SiiSubmissionStatus, Tone> = {
  PENDING: 'warning',
  SENT: 'info',
  ACCEPTED: 'success',
  ACCEPTED_WITH_OBJECTIONS: 'warning',
  REJECTED: 'danger',
  UNCONFIRMED: 'warning',
};

const DATE_TIME = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago' });

const EXPLANATION: Record<SiiSubmissionStatus, string> = {
  PENDING: 'Timbrado, pero el SII todavía no lo tiene: hasta enviarlo, tu cliente no podrá verificarlo en sii.cl.',
  SENT: 'El SII lo recibió y lo está revisando. El resultado suele estar en unos minutos.',
  ACCEPTED: 'El SII lo aceptó. Ya no se puede anular: para corregirlo, emite una nota de crédito.',
  ACCEPTED_WITH_OBJECTIONS: 'El SII lo aceptó, pero dejó observaciones. Revísalas con tu contador.',
  REJECTED:
    'El SII lo rechazó, así que no tiene validez. El motivo detallado llega al correo de intercambio de la empresa y está en sii.cl; anúlalo en Aether y emítelo de nuevo corregido.',
  UNCONFIRMED:
    'La conexión se cortó mientras se subía y no sabemos si el SII lo recibió. Búscalo en sii.cl (consulta de estado de DTE) y marca aquí lo que veas: así no se envía dos veces ni se anula uno vigente.',
};

interface Props {
  documentId: string;
  status: SiiSubmissionStatus;
  trackId: string | null;
  statusAt: string | null;
  detail: string | null;
  isBoleta: boolean;
  canSend: boolean;
  canConfigure: boolean;
}

export default function SiiDocumentStatus({ documentId, status, trackId, statusAt, detail, isBoleta, canSend, canConfigure }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();

  async function resolve(resolution: 'IN_SII' | 'NOT_IN_SII') {
    const question =
      resolution === 'IN_SII'
        ? '¿Confirmas que este documento aparece en sii.cl? Quedará como recibido por el SII y ya no se podrá anular.'
        : '¿Confirmas que este documento NO aparece en sii.cl? Volverá a pendiente para enviarlo de nuevo.';
    if (!(await confirm(question))) return;
    startTransition(async () => {
      const result = await resolveUnconfirmedSubmissionAction({ documentId, resolution });
      if (result.success) toast.success(result.message ?? 'Listo');
      else toast.error(result.error);
      router.refresh();
    });
  }

  function run(action: typeof submitSalesDocumentToSiiAction) {
    startTransition(async () => {
      const result = await action(documentId);
      if (result.success) toast.success(result.message ?? 'Listo');
      else toast.error(result.error);
      router.refresh();
    });
  }

  const tone = TONE[status];
  return (
    <section
      aria-label="Estado ante el SII"
      className="mx-auto flex max-w-[210mm] flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm print:hidden"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">SII</span>
          <StatusBadge tone={tone}>{SII_STATUS_LABELS[status]}</StatusBadge>
          {trackId && <span className="text-xs tabular-nums text-muted-foreground">Track ID {trackId}</span>}
          {statusAt && <span className="text-xs text-muted-foreground">· {DATE_TIME.format(new Date(statusAt))}</span>}
        </div>
        <p className="text-muted-foreground">
          {isBoleta && status === 'PENDING'
            ? 'Timbrada. Las boletas todavía no se envían al SII desde Aether: informa sus ventas con tu contador.'
            : EXPLANATION[status]}
        </p>
        {detail && <p className="break-words text-xs text-muted-foreground">Detalle: {detail}</p>}
        {status === 'PENDING' && !isBoleta && canConfigure && (
          <p className="text-xs text-muted-foreground">
            El certificado y el ambiente se configuran en{' '}
            <Link href="/dashboard/settings/folios" className="underline underline-offset-2">
              Configuración → Folios del SII
            </Link>
            .
          </p>
        )}
      </div>
      {status === 'PENDING' && !isBoleta && canSend && (
        <Button type="button" onClick={() => run(submitSalesDocumentToSiiAction)} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />} Enviar al SII
        </Button>
      )}
      {status === 'UNCONFIRMED' && canConfigure && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => resolve('IN_SII')} disabled={pending}>
            <CheckCircle2 aria-hidden="true" /> Sí está en sii.cl
          </Button>
          <Button type="button" variant="outline" onClick={() => resolve('NOT_IN_SII')} disabled={pending}>
            <XCircle aria-hidden="true" /> No está en sii.cl
          </Button>
        </div>
      )}
      {status === 'SENT' && trackId && (
        <Button type="button" variant="outline" onClick={() => run(refreshSalesDocumentSiiStatusAction)} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />} Consultar estado
        </Button>
      )}
    </section>
  );
}
