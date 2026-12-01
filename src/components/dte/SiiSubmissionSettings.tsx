'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, BadgeCheck, FileKey2, FileUp, Loader2, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { RutInput } from '@/components/ui/RutInput';
import { Switch } from '@/components/ui/switch';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { nativeSelectClass } from '@/components/ui/field-classes';
import { useConfirm } from '@/components/ui/confirm-provider';
import { revokeCertificateAction, updateSiiConfigAction, uploadCertificateAction, getSiiSetupAction } from '@/modules/dte/actions/sii.actions';
import { SII_ENVIRONMENT_LABELS, MAX_CERTIFICATE_BYTES } from '@/modules/dte/schema';
import type { SiiSetup } from '@/modules/dte/services/certificate.service';

/**
 * Certificado digital y configuración del envío al SII.
 *
 * El .pfx y su contraseña viajan una sola vez a la Server Action; el servidor
 * extrae la llave, la guarda cifrada y descarta el resto. Esta pantalla nunca
 * recibe la llave ni el archivo de vuelta: solo titular, emisor y vigencia.
 */

const DATE_FORMAT = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Santiago' });

interface Props {
  initialSetup: SiiSetup;
}

export default function SiiSubmissionSettings({ initialSetup }: Props) {
  const confirm = useConfirm();
  const [setup, setSetup] = useState(initialSetup);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [holderRut, setHolderRut] = useState('');
  const [environment, setEnvironment] = useState<'' | 'CERTIFICACION' | 'PRODUCCION'>(initialSetup.environment ?? '');
  const [resolutionDate, setResolutionDate] = useState(initialSetup.resolutionDate ?? '');
  const [resolutionNumber, setResolutionNumber] = useState(initialSetup.resolutionNumber?.toString() ?? '');
  const [autoSend, setAutoSend] = useState(initialSetup.autoSend);

  async function reload() {
    const refreshed = await getSiiSetupAction();
    if (refreshed.success) setSetup(refreshed.data);
  }

  function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file) {
      toast.error('Selecciona el archivo .pfx o .p12 del certificado');
      return;
    }
    if (file.size > MAX_CERTIFICATE_BYTES) {
      toast.error('El archivo es demasiado grande para ser un certificado digital');
      return;
    }
    const formData = new FormData();
    formData.set('file', file);
    formData.set('password', password);
    if (holderRut) formData.set('holderRut', holderRut);
    startTransition(async () => {
      const result = await uploadCertificateAction(formData);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Certificado cargado');
      setPassword('');
      setHolderRut('');
      setFileName(null);
      if (fileInput.current) fileInput.current.value = '';
      await reload();
    });
  }

  async function handleRevoke() {
    if (!(await confirm('Sin certificado no se podrá enviar ningún documento al SII hasta que cargues otro. ¿Quitarlo?'))) return;
    startTransition(async () => {
      const result = await revokeCertificateAction();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Certificado quitado');
      await reload();
    });
  }

  async function handleSaveConfig(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!environment) {
      toast.error('Elige el ambiente del SII');
      return;
    }
    if (
      environment === 'PRODUCCION' &&
      setup.environment !== 'PRODUCCION' &&
      !(await confirm('En producción cada documento enviado tiene validez tributaria y no se puede anular, solo corregir con una nota de crédito. ¿Tu empresa ya terminó la certificación con el SII?'))
    ) {
      return;
    }
    startTransition(async () => {
      const result = await updateSiiConfigAction({
        environment,
        resolutionDate,
        resolutionNumber: resolutionNumber === '' ? Number.NaN : Number(resolutionNumber),
        autoSend,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Configuración guardada');
      await reload();
    });
  }

  const certificate = setup.certificate;
  const ready = setup.missing.length === 0;

  return (
    <section className="max-w-3xl space-y-4 rounded-xl border border-border p-4" aria-labelledby="sii-envio-titulo">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="sii-envio-titulo" className="font-semibold">Envío al SII</h2>
          <p className="text-sm text-muted-foreground">
            Para que el SII reciba tus facturas, notas y guías, cada documento se firma con el certificado digital de una persona
            autorizada por la empresa y se sube al SII. Las boletas todavía no se envían desde Aether.
          </p>
        </div>
        <StatusBadge tone={ready ? 'success' : 'warning'}>{ready ? 'Listo para enviar' : 'Falta configurar'}</StatusBadge>
      </div>

      {!ready && (
        <ul className="space-y-1 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
          {setup.missing.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 rounded-lg border border-border p-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <FileKey2 className="size-4" aria-hidden="true" /> Certificado digital
        </h3>
        {certificate ? (
          <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Titular</dt>
              <dd className="font-medium">{certificate.holderName}</dd>
              <dt className="text-muted-foreground">RUT que envía</dt>
              <dd className="tabular-nums">{certificate.holderRut}</dd>
              <dt className="text-muted-foreground">Emitido por</dt>
              <dd>{certificate.issuerName}</dd>
              <dt className="text-muted-foreground">Vigencia</dt>
              <dd className={certificate.isCurrent ? '' : 'font-medium text-danger'}>
                {DATE_FORMAT.format(new Date(certificate.notBefore))} al {DATE_FORMAT.format(new Date(certificate.notAfter))}
                {!certificate.isCurrent && ' (no vigente)'}
              </dd>
            </dl>
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={handleRevoke}>
              <Trash2 className="mr-1 size-3.5" aria-hidden="true" /> Quitar
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Todavía no hay un certificado cargado.</p>
        )}

        <form onSubmit={handleUpload} className="space-y-3 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">
            {certificate ? 'Para reemplazarlo, carga el nuevo: el anterior deja de usarse.' : 'Lo entrega tu entidad certificadora (E-Sign, Acepta u otra) como archivo .pfx o .p12.'}{' '}
            La contraseña solo se usa para abrir el archivo y no se guarda; la llave privada queda cifrada.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium">Archivo del certificado</span>
              <input
                ref={fileInput}
                id="sii-cert-file"
                type="file"
                accept=".pfx,.p12,application/x-pkcs12"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" onClick={() => fileInput.current?.click()} disabled={pending}>
                  <FileUp className="mr-2 size-4" aria-hidden="true" /> Seleccionar archivo (.pfx o .p12)
                </Button>
                <span className="min-w-0 truncate text-sm text-muted-foreground" aria-live="polite">
                  {fileName ?? 'Ningún archivo seleccionado'}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sii-cert-password">Contraseña del archivo</Label>
              <PasswordInput id="sii-cert-password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sii-cert-rut">RUT del titular (opcional)</Label>
              <RutInput id="sii-cert-rut" value={holderRut} onChange={setHolderRut} placeholder="Solo si el certificado no lo trae" />
            </div>
          </div>
          <Button type="submit" disabled={pending || !fileName || password.length === 0}>
            {pending ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="mr-2 size-4" aria-hidden="true" />}
            Cargar certificado
          </Button>
        </form>
      </div>

      <form onSubmit={handleSaveConfig} className="space-y-3 rounded-lg border border-border p-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Send className="size-4" aria-hidden="true" /> Ambiente y resolución
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="sii-environment">Ambiente del SII</Label>
            <select
              id="sii-environment"
              className={nativeSelectClass}
              value={environment}
              onChange={(event) => setEnvironment(event.target.value as typeof environment)}
            >
              <option value="">Elige…</option>
              <option value="CERTIFICACION">{SII_ENVIRONMENT_LABELS.CERTIFICACION}</option>
              <option value="PRODUCCION">{SII_ENVIRONMENT_LABELS.PRODUCCION}</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sii-resolution-date">Fecha de resolución</Label>
            <Input id="sii-resolution-date" type="date" value={resolutionDate} onChange={(event) => setResolutionDate(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sii-resolution-number">N° de resolución</Label>
            <Input
              id="sii-resolution-number"
              type="number"
              inputMode="numeric"
              min={0}
              value={resolutionNumber}
              onChange={(event) => setResolutionNumber(event.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Están en sii.cl → Factura electrónica → datos de la empresa autorizada. En certificación el número es 0.
        </p>
        <label className="flex items-start gap-3 text-sm">
          <Switch checked={autoSend} onCheckedChange={setAutoSend} label="Enviar al SII al emitir" className="mt-0.5" />
          <span>
            <span className="font-medium">Enviar al SII al emitir</span>
            <span className="block text-xs text-muted-foreground">
              Cada factura, nota o guía se envía apenas se emite. Si el SII no responde, se reintenta una vez al día. Apagado, se
              envía desde el botón «Enviar al SII» de cada documento.
            </span>
          </span>
        </label>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
          Guardar configuración
        </Button>
      </form>
    </section>
  );
}
