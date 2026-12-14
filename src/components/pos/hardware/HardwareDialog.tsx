'use client';

import { useId, useState, type ReactNode } from 'react';
import { Bluetooth, Cable, CircleCheck, CircleOff, Coins, Printer, ReceiptText, RotateCcw, Usb, Volume2, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { nativeSelectClass, textareaClass } from '@/components/ui/field-classes';
import {
  BLUETOOTH_CHUNK_SIZES,
  DEFAULT_TICKET_FOOTER,
  HARDWARE_MODES,
  TICKET_MESSAGE_MAX,
  effectiveColumns,
  type HardwareConfig,
  type HardwareMode,
} from '@/lib/pos/hardware/config';
import { wrapText } from '@/lib/pos/hardware/escpos';
import type { LinkSupport } from '@/lib/pos/hardware/transports';
import { cn } from '@/lib/utils';
import { usePosHardware } from './PosHardwareProvider';

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];
const PULSE_OPTIONS = [50, 100, 150, 200, 250];

const selectClass = `${nativeSelectClass} h-10 rounded-xl`;

/** Tarjetas de conexión: mismo texto que el manual («Impresora del sistema», «Directo por USB»…). */
const MODE_CARDS: Record<HardwareMode, { title: string; detail: string; icon: LucideIcon }> = {
  none: { title: 'Sin cajón ni impresora', detail: 'Vendes igual: la boleta se imprime desde el navegador y el cajón se abre a mano.', icon: CircleOff },
  system: { title: 'Impresora del sistema', detail: 'Cualquier impresora instalada en Windows o Mac. El cajón se abre al imprimir.', icon: Printer },
  usb: { title: 'Directo por USB', detail: 'Boleta y cajón sin ventana de impresión. Ideal para térmicas de 80 mm.', icon: Usb },
  serial: { title: 'Directo por puerto serie / USB-COM', detail: 'Impresoras con puerto COM o adaptador USB-serie.', icon: Cable },
  bluetooth: { title: 'Directo por Bluetooth', detail: 'Impresoras portátiles Bluetooth (BLE), comunes en 58 mm.', icon: Bluetooth },
};

const SUPPORT_NOTE: Record<Exclude<LinkSupport, 'ok'>, string> = {
  browser: 'No disponible en este navegador',
  page: 'Solo en la app del punto de venta',
};

function linkOf(mode: HardwareMode): 'serial' | 'usb' | 'bluetooth' | null {
  return mode === 'serial' || mode === 'usb' || mode === 'bluetooth' ? mode : null;
}

function Section({ icon: Icon, title, description, children, action }: { icon: LucideIcon; title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border py-2.5 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Vista previa en ancho fijo: dónde caen el encabezado y el pie propios en el papel. */
function TicketPreview({ config, companyName, companyRut, companyAddress }: { config: HardwareConfig; companyName: string; companyRut: string; companyAddress?: string | null }) {
  const columns = effectiveColumns(config);
  const center = (text: string) => wrapText(text, columns).map((line) => line.trim());
  const header = config.ticketHeader.trim();
  const footer = config.ticketFooter.trim();
  const rule = '-'.repeat(columns);
  return (
    <figure className="flex min-w-0 flex-col items-center gap-2">
      <div className="max-w-full overflow-x-auto pb-1">
      <div
        aria-hidden="true"
        className="overflow-hidden rounded-md bg-white px-3 py-4 font-mono text-[10.5px] leading-snug text-black shadow-[0_8px_24px_-12px_rgb(0_0_0/0.35)] ring-1 ring-black/5"
        style={{ width: `calc(${columns}ch + 1.5rem)` }}
      >
        <div className="text-center">
          {center(companyName || 'Tu empresa').map((line, i) => <p key={`n${i}`} className="font-bold">{line}</p>)}
          {companyRut && <p>RUT {companyRut}</p>}
          {companyAddress && center(companyAddress).map((line, i) => <p key={`a${i}`}>{line}</p>)}
          {header && center(header).map((line, i) => <p key={`h${i}`} className="bg-brand-gold/25">{line}</p>)}
        </div>
        <p>{rule}</p>
        <p className="py-3 text-center text-black/45">— datos de la venta, productos y total —</p>
        <p>{rule}</p>
        <div className="text-center">
          {footer && center(footer).map((line, i) => <p key={`f${i}`} className="bg-brand-gold/25">{line}</p>)}
          {center('Documento emitido por sistema ERP').map((line, i) => <p key={`s${i}`}>{line}</p>)}
        </div>
      </div>
      </div>
      <figcaption className="text-xs text-muted-foreground">Vista previa en {columns} columnas · lo resaltado es tuyo</figcaption>
    </figure>
  );
}

/**
 * Cajón e impresora de ESTE equipo. Se guarda en el navegador: el cajón está
 * enchufado a un computador concreto, así que cada caja tiene la suya.
 */
export default function HardwareDialog({
  open,
  onClose,
  companyName = '',
  companyRut = '',
  companyAddress = null,
}: {
  open: boolean;
  onClose: () => void;
  companyName?: string;
  companyRut?: string;
  companyAddress?: string | null;
}) {
  const hardware = usePosHardware();
  const { config, update, direct } = hardware;
  const [busy, setBusy] = useState<'pair' | 'drawer' | 'print' | null>(null);
  const ids = useId();
  const link = linkOf(config.mode);
  const support: LinkSupport = link ? hardware.supports[link] : 'ok';
  const paired = config.mode === 'bluetooth' ? Boolean(config.device.bluetoothId) : config.device.vendorId !== undefined;
  const deviceName = config.device.label
    ?? (config.device.vendorId !== undefined ? `${config.device.vendorId.toString(16)}:${(config.device.productId ?? 0).toString(16)}` : null);

  async function run(kind: 'pair' | 'drawer' | 'print') {
    setBusy(kind);
    try {
      if (kind === 'pair') {
        const result = await hardware.pair();
        if (result.ok) toast.success('Dispositivo conectado y recordado en este equipo');
        else toast.error(result.error);
        return;
      }
      const result = kind === 'drawer' ? await hardware.openDrawer() : await hardware.printTest({ openDrawer: false });
      if (result.ok) toast.success(kind === 'drawer' ? 'Pulso enviado. ¿Se abrió el cajón?' : 'Hoja de prueba enviada');
      else toast.error(result.error);
    } finally {
      setBusy(null);
    }
  }

  const status = config.mode === 'none'
    ? { tone: 'muted', text: 'Sin cajón ni impresora: el POS vende igual.' }
    : config.mode === 'system'
      ? { tone: 'ok', text: 'La boleta se imprime con la impresora instalada en el equipo.' }
      : support !== 'ok'
        ? { tone: 'warn', text: support === 'page' ? 'Esta conexión se usa desde la app del punto de venta.' : 'Este navegador no ofrece esta conexión.' }
        : paired
          ? { tone: 'ok', text: `Recordado: ${deviceName ?? 'dispositivo elegido'}` }
          : { tone: 'warn', text: 'Falta elegir el dispositivo: pulsa «Conectar».' };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="theme-saas-light max-w-3xl bg-background">
        <DialogHeader>
          <DialogTitle>Cajón e impresora</DialogTitle>
          <DialogDescription>Vale solo para este equipo: cada caja tiene la suya. Si no configuras nada, el POS vende igual.</DialogDescription>
        </DialogHeader>

        <p
          role="status"
          className={cn(
            'mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium',
            status.tone === 'ok' && 'bg-success-soft text-success',
            status.tone === 'warn' && 'bg-warning-soft text-warning',
            status.tone === 'muted' && 'bg-muted text-muted-foreground',
          )}
        >
          <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{status.text}</span>
        </p>

        <div className="mt-4 space-y-4">
          <Section icon={Cable} title="¿Cómo está conectado?" description="Elige cómo llega la boleta a la impresora; el cajón cuelga de ella.">
            <div role="radiogroup" aria-label="¿Cómo está conectado?" className="grid gap-2 sm:grid-cols-2">
              {HARDWARE_MODES.map((mode) => {
                const card = MODE_CARDS[mode];
                const Icon = card.icon;
                const modeLink = linkOf(mode);
                const modeSupport = modeLink ? hardware.supports[modeLink] : 'ok';
                return (
                  <label
                    key={mode}
                    className={cn(
                      'group relative flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-3 transition-colors hover:border-primary/40',
                      'has-checked:border-primary has-checked:bg-primary/5 has-checked:ring-1 has-checked:ring-primary',
                      'has-focus-visible:outline-2 has-focus-visible:outline-ring',
                      mode === 'none' && 'sm:col-span-2',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${ids}-mode`}
                      value={mode}
                      checked={config.mode === mode}
                      onChange={() => update({ mode, device: {} })}
                      className="sr-only"
                    />
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground group-has-checked:bg-primary group-has-checked:text-primary-foreground">
                      <Icon className="size-4.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-foreground">{card.title}</span>
                      <span className="block text-xs text-muted-foreground">{card.detail}</span>
                      {modeSupport !== 'ok' && (
                        <span className="mt-1 inline-flex rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">{SUPPORT_NOTE[modeSupport]}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            {config.mode === 'system' && (
              <p className="mt-3 rounded-xl bg-muted p-3 text-xs text-muted-foreground">
                El cajón se abre cuando la impresora imprime la boleta, si en el controlador activaste «Abrir cajón» (Preferencias de impresión → Opciones del dispositivo). Activa abajo «Imprimir la boleta al cobrar». Para que no aparezca la ventana de impresión, abre el POS con el acceso directo que incluye la opción <code>--kiosk-printing</code> de Chrome o Edge.
              </p>
            )}

            {link && (
              <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted/40 p-3">
                {support !== 'ok' && (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {support === 'page'
                      ? 'Esta pantalla del ERP no permite USB ni Bluetooth. Abre el POS desde Aplicaciones → Aether POS (o la app instalada) y conéctalo allí.'
                      : link === 'bluetooth'
                        ? 'Este navegador no permite Bluetooth. Usa Chrome o Edge en Windows, Mac, Android o Chromebook, o la impresora del sistema.'
                        : `Este navegador no permite ${link === 'usb' ? 'USB directo' : 'puerto serie'}. Usa Chrome o Edge, o la impresora del sistema.`}
                  </p>
                )}
                {link === 'usb' && <p className="text-xs text-muted-foreground">En Windows, el USB directo solo funciona si la impresora tiene el controlador genérico WinUSB; con el controlador del fabricante usa «Impresora del sistema».</p>}
                {link === 'bluetooth' && <p className="text-xs text-muted-foreground">Enciende la impresora y acércala al equipo. Si recargas la página, puede que debas pulsar «Conectar» otra vez para volver a enlazarla.</p>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                    {paired ? <>Dispositivo recordado: <strong>{deviceName ?? 'Impresora'}</strong></> : 'Ningún dispositivo elegido todavía.'}
                  </p>
                  <Button type="button" size="sm" disabled={busy !== null || support !== 'ok'} onClick={() => void run('pair')}>
                    {busy === 'pair' ? 'Conectando…' : paired ? 'Elegir otro' : 'Conectar'}
                  </Button>
                </div>
                {link === 'serial' && (
                  <Row label="Velocidad (baudios)" hint="9600 es lo habitual; mira el manual de la impresora.">
                    <select aria-label="Velocidad en baudios" className={cn(selectClass, 'w-28')} value={config.serialBaud} onChange={(event) => update({ serialBaud: Number(event.target.value) })}>
                      {BAUD_RATES.map((rate) => <option key={rate} value={rate}>{rate}</option>)}
                    </select>
                  </Row>
                )}
                {link === 'bluetooth' && (
                  <Row label="Tamaño de los paquetes" hint="20 sirve con todas. Si tu impresora lo admite, uno mayor imprime más rápido; si el ticket sale cortado, vuelve a 20.">
                    <select
                      aria-label="Tamaño de los paquetes Bluetooth"
                      className={cn(selectClass, 'w-32')}
                      value={config.bluetoothChunk}
                      onChange={(event) => {
                        const size = BLUETOOTH_CHUNK_SIZES.find((option) => option === Number(event.target.value));
                        if (size) update({ bluetoothChunk: size });
                      }}
                    >
                      {BLUETOOTH_CHUNK_SIZES.map((size) => <option key={size} value={size}>{size} bytes</option>)}
                    </select>
                  </Row>
                )}
              </div>
            )}
          </Section>

          {config.mode !== 'none' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Section
                icon={Coins}
                title="Cajón de dinero"
                description={direct ? 'El POS manda el pulso apenas queda emitida la boleta.' : 'Con la impresora del sistema se abre al imprimir.'}
                action={direct ? (
                  <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void run('drawer')}>
                    {busy === 'drawer' ? 'Enviando…' : 'Probar el cajón'}
                  </Button>
                ) : undefined}
              >
                <Row label="Abrir el cajón al cobrar en efectivo">
                  <Switch label="Abrir el cajón al cobrar en efectivo" checked={config.openOnCashSale} onCheckedChange={(openOnCashSale) => update({ openOnCashSale })} />
                </Row>
                <Row label="Abrir el cajón al cobrar con otros medios" hint="Tarjeta, transferencia, cheque u otro: para guardar el voucher o el cheque.">
                  <Switch label="Abrir el cajón al cobrar con otros medios" checked={config.openOnNonCashSale} onCheckedChange={(openOnNonCashSale) => update({ openOnNonCashSale })} disabled={!direct} />
                </Row>
                <Row label="Abrir el cajón en ingresos y retiros" hint="Al registrar un movimiento de efectivo en el arqueo.">
                  <Switch label="Abrir el cajón en ingresos y retiros" checked={config.openOnMovement} onCheckedChange={(openOnMovement) => update({ openOnMovement })} disabled={!direct} />
                </Row>
                {direct && (
                  <>
                    <Row label="Conector del cajón" hint="El 2 es el habitual.">
                      <select aria-label="Conector del cajón" className={cn(selectClass, 'w-36')} value={config.drawerPin} onChange={(event) => update({ drawerPin: event.target.value === '1' ? 1 : 0 })}>
                        <option value="0">Conector 2</option>
                        <option value="1">Conector 5</option>
                      </select>
                    </Row>
                    <Row label="Duración del pulso" hint="Si el cajón no abre o abre a medias, súbela de a poco.">
                      <select aria-label="Duración del pulso" className={cn(selectClass, 'w-36')} value={config.drawerPulseMs} onChange={(event) => update({ drawerPulseMs: Number(event.target.value) })}>
                        {[...new Set([...PULSE_OPTIONS, config.drawerPulseMs])].sort((a, b) => a - b).map((ms) => (
                          <option key={ms} value={ms}>{ms} ms{ms === 50 ? ' (habitual)' : ''}</option>
                        ))}
                      </select>
                    </Row>
                  </>
                )}
                {config.mode === 'system' && config.openOnCashSale && !config.printAfterSale && (
                  <p role="status" className="mt-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs font-medium text-warning">
                    Con la impresora del sistema el cajón solo se abre al imprimir. Activa «Imprimir la boleta al cobrar» para que se abra en cada venta en efectivo.
                  </p>
                )}
              </Section>

              <Section
                icon={Printer}
                title="Impresora y boleta"
                description={direct ? `Líneas de ${effectiveColumns(config)} caracteres.` : 'Se imprime con el diálogo del navegador.'}
                action={direct ? (
                  <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void run('print')}>
                    {busy === 'print' ? 'Enviando…' : 'Imprimir hoja de prueba'}
                  </Button>
                ) : undefined}
              >
                <Row label="Imprimir la boleta al cobrar" hint="Sin esto, la boleta se imprime con el botón «Imprimir boleta».">
                  <Switch label="Imprimir la boleta al cobrar" checked={config.printAfterSale} onCheckedChange={(printAfterSale) => update({ printAfterSale })} />
                </Row>
                <Row label="Copias de cada boleta" hint="La segunda sale marcada «COPIA» y no vuelve a abrir el cajón.">
                  <select aria-label="Copias de cada boleta" className={cn(selectClass, 'w-32')} value={config.copies} onChange={(event) => update({ copies: event.target.value === '2' ? 2 : 1 })}>
                    <option value="1">1 copia</option>
                    <option value="2">2 copias</option>
                  </select>
                </Row>
                {direct && (
                  <>
                    <Row label="Ancho del papel">
                      <select aria-label="Ancho del papel" className={cn(selectClass, 'w-40')} value={config.paperWidth} onChange={(event) => update({ paperWidth: event.target.value === '58' ? '58' : '80', columns: null })}>
                        <option value="80">80 mm (48 columnas)</option>
                        <option value="58">58 mm (32 columnas)</option>
                      </select>
                    </Row>
                    <Row label="Tabla de caracteres" hint="Si las tildes salen mal en la prueba, usa la otra.">
                      <select aria-label="Tabla de caracteres" className={cn(selectClass, 'w-40')} value={config.codePage} onChange={(event) => update({ codePage: event.target.value === 'cp850' ? 'cp850' : 'cp858' })}>
                        <option value="cp858">PC858 (recomendada)</option>
                        <option value="cp850">PC850</option>
                      </select>
                    </Row>
                    <Row label="Cortar el papel al final">
                      <Switch label="Cortar el papel al final" checked={config.cut} onCheckedChange={(cut) => update({ cut })} />
                    </Row>
                  </>
                )}
              </Section>
            </div>
          )}

          {config.mode !== 'none' && (
            <Section icon={ReceiptText} title="Textos del ticket" description="Tus mensajes en la boleta impresa: horario, redes sociales, política de cambios.">
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="space-y-3">
                  <div>
                    <label htmlFor={`${ids}-header`} className="text-sm font-medium">Mensaje bajo los datos del local</label>
                    <textarea
                      id={`${ids}-header`}
                      className={cn(textareaClass, 'mt-1 min-h-16 rounded-xl')}
                      maxLength={TICKET_MESSAGE_MAX}
                      placeholder="Ej.: Lun a sáb 9:00 a 21:00 · @mitienda"
                      value={config.ticketHeader}
                      onChange={(event) => update({ ticketHeader: event.target.value.slice(0, TICKET_MESSAGE_MAX) })}
                    />
                    <p className="mt-0.5 text-right text-[11px] text-muted-foreground tabular-nums">{config.ticketHeader.length}/{TICKET_MESSAGE_MAX}</p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={`${ids}-footer`} className="text-sm font-medium">Mensaje al pie</label>
                      {config.ticketFooter !== DEFAULT_TICKET_FOOTER && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => update({ ticketFooter: DEFAULT_TICKET_FOOTER })}>
                          <RotateCcw className="mr-1 size-3.5" aria-hidden="true" /> Restaurar
                        </Button>
                      )}
                    </div>
                    <textarea
                      id={`${ids}-footer`}
                      className={cn(textareaClass, 'mt-1 min-h-16 rounded-xl')}
                      maxLength={TICKET_MESSAGE_MAX}
                      placeholder="Vacío = sin mensaje"
                      value={config.ticketFooter}
                      onChange={(event) => update({ ticketFooter: event.target.value.slice(0, TICKET_MESSAGE_MAX) })}
                    />
                    <p className="mt-0.5 text-right text-[11px] text-muted-foreground tabular-nums">{config.ticketFooter.length}/{TICKET_MESSAGE_MAX}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">El nombre, RUT y dirección salen siempre del Perfil de Empresa y el aviso «Documento emitido por sistema ERP» no se puede quitar.</p>
                </div>
                <TicketPreview config={config} companyName={companyName} companyRut={companyRut} companyAddress={companyAddress} />
              </div>
            </Section>
          )}

          <Section icon={Volume2} title="Sonidos">
            <Row label="Sonidos" hint="Un pitido al agregar un producto y otro de aviso si el código no existe.">
              <Switch label="Sonidos" checked={config.sounds} onCheckedChange={(sounds) => update({ sounds })} />
            </Row>
          </Section>

          {config.mode !== 'none' && config.mode !== 'system' && (
            <p className="text-xs text-muted-foreground">
              Ningún modelo de cajón o impresora viene probado de fábrica: antes de vender, usa «Probar el cajón» e «Imprimir hoja de prueba» con tu equipo.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
