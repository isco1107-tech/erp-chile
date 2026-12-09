'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Eye, Send, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm-provider';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { MAX_CAMPAIGN_PRODUCTS, type CampaignSegment } from '@/lib/loyalty/club';
import {
  deleteCampaignAction,
  estimateAudienceAction,
  getCampaignAction,
  previewCampaignAction,
  saveCampaignAction,
  searchCampaignProductsAction,
  sendCampaignBatchAction,
  sendCampaignTestAction,
  startCampaignAction,
  type ClubOverview,
} from '@/modules/loyalty/actions/club.actions';
import type { CampaignDetail, CampaignResults } from '@/modules/loyalty/services/campaign.service';
import type { Tone } from '@/components/ui/tone';
import { formatDate } from './format';

const STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Borrador', tone: 'neutral' },
  SENDING: { label: 'Enviando', tone: 'warning' },
  SENT: { label: 'Enviada', tone: 'success' },
};

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none';
const textareaClass =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none';

interface ProductOption {
  id: string;
  name: string;
  sku: string;
  grossPrice: number;
}

interface Draft {
  name: string;
  subject: string;
  intro: string;
  validUntil: string;
  products: ProductOption[];
  inactiveDays: string;
  categoryId: string;
  categoryWithinDays: string;
  minPoints: string;
}

const EMPTY_DRAFT: Draft = { name: '', subject: '', intro: '', validUntil: '', products: [], inactiveDays: '', categoryId: '', categoryWithinDays: '90', minPoints: '' };

function santiagoDateText(value: Date | string | null): string {
  return value ? new Date(value).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }) : '';
}

function segmentOf(draft: Draft): CampaignSegment {
  const segment: CampaignSegment = {};
  if (draft.inactiveDays) segment.inactiveDays = Number(draft.inactiveDays);
  if (draft.categoryId) {
    segment.categoryId = draft.categoryId;
    segment.categoryWithinDays = Number(draft.categoryWithinDays || '90');
  }
  if (draft.minPoints) segment.minPoints = Number(draft.minPoints);
  return segment;
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

export default function CampaignsPanel({ overview, onChanged }: { overview: ClubOverview; onChanged: () => Promise<void> }) {
  const { formatBase: formatCurrency } = useMoney();
  const confirm = useConfirm();
  const { canWrite, ownBrevo } = overview;
  const [open, setOpen] = useState<{ campaign: CampaignDetail | null; results: CampaignResults | null } | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [audience, setAudience] = useState<number | null>(null);
  const [productQuery, setProductQuery] = useState('');
  const [productResults, setProductResults] = useState<ProductOption[]>([]);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [progress, setProgress] = useState<{ sent: number; failed: number; skipped: number; remaining: number } | null>(null);
  const sending = useRef(false);
  /** Campaña a la vista: al terminar un envío solo se recarga si sigue abierta. */
  const shownId = useRef<string | null>(null);

  // Si la pantalla se cierra a mitad del envío, el bucle se detiene: lo que
  // quede pendiente sigue con «Continuar envío».
  useEffect(() => () => { sending.current = false; }, []);

  function change(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setDirty(true);
    setAudience(null);
  }

  async function openCampaign(id: string) {
    setBusy(`open-${id}`);
    try {
      const result = await getCampaignAction(id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const { campaign } = result.data;
      let products: ProductOption[] = [];
      if (campaign.productIds.length > 0) {
        const found = await searchCampaignProductsAction('', campaign.productIds);
        if (found.success) products = campaign.productIds.map((pid) => found.data.find((p) => p.id === pid)).filter((p): p is ProductOption => Boolean(p));
      }
      shownId.current = campaign.id;
      setOpen(result.data);
      setDraft({
        name: campaign.name,
        subject: campaign.subject,
        intro: campaign.intro,
        validUntil: santiagoDateText(campaign.validUntil),
        products,
        inactiveDays: campaign.segment.inactiveDays ? String(campaign.segment.inactiveDays) : '',
        categoryId: campaign.segment.categoryId ?? '',
        categoryWithinDays: String(campaign.segment.categoryWithinDays ?? 90),
        minPoints: campaign.segment.minPoints ? String(campaign.segment.minPoints) : '',
      });
      setDirty(false);
      setAudience(null);
      setProgress(null);
    } finally {
      setBusy(null);
    }
  }

  function newCampaign() {
    shownId.current = null;
    setOpen({ campaign: null, results: null });
    setDraft(EMPTY_DRAFT);
    setDirty(true);
    setAudience(null);
    setProgress(null);
  }

  async function close() {
    sending.current = false;
    shownId.current = null;
    setOpen(null);
    await onChanged();
  }

  async function save(): Promise<string | null> {
    setBusy('save');
    try {
      const result = await saveCampaignAction(open?.campaign?.id ?? null, {
        name: draft.name,
        subject: draft.subject,
        intro: draft.intro,
        productIds: draft.products.map((p) => p.id),
        validUntil: draft.validUntil,
        segment: segmentOf(draft),
      });
      if (!result.success) {
        toast.error(result.error);
        return null;
      }
      toast.success(result.message ?? 'Campaña guardada');
      await openCampaign(result.data.id);
      return result.data.id;
    } finally {
      setBusy(null);
    }
  }

  async function estimate() {
    setBusy('estimate');
    try {
      const result = await estimateAudienceAction(segmentOf(draft));
      if (result.success) setAudience(result.data);
      else toast.error(result.error);
    } finally {
      setBusy(null);
    }
  }

  async function searchProducts() {
    if (!productQuery.trim()) return;
    setBusy('products');
    try {
      const result = await searchCampaignProductsAction(productQuery);
      if (result.success) setProductResults(result.data);
      else toast.error(result.error);
    } finally {
      setBusy(null);
    }
  }

  function addProduct(product: ProductOption) {
    if (draft.products.some((p) => p.id === product.id)) return;
    if (draft.products.length >= MAX_CAMPAIGN_PRODUCTS) {
      toast.error(`Máximo ${MAX_CAMPAIGN_PRODUCTS} productos destacados`);
      return;
    }
    change({ products: [...draft.products, product] });
  }

  async function showPreview() {
    const id = open?.campaign?.id;
    if (!id) return;
    setBusy('preview');
    try {
      const result = await previewCampaignAction(id);
      if (result.success) setPreview(result.data);
      else toast.error(result.error);
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    const id = open?.campaign?.id;
    if (!id) return;
    setBusy('test');
    try {
      const result = await sendCampaignTestAction(id);
      if (result.success) toast.success(result.message ?? 'Prueba enviada');
      else toast.error(result.error);
    } finally {
      setBusy(null);
    }
  }

  /** Pide lotes hasta que no quede nadie pendiente. Cada lote es idempotente en el servidor. */
  async function sendLoop(id: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy('sending');
    try {
      while (sending.current) {
        const result = await sendCampaignBatchAction(id);
        if (!result.success) {
          toast.error(result.error);
          break;
        }
        const batch = result.data;
        setProgress((current) => ({
          sent: (current?.sent ?? 0) + batch.sent,
          failed: (current?.failed ?? 0) + batch.failed,
          skipped: (current?.skipped ?? 0) + batch.skipped,
          remaining: batch.remaining,
        }));
        if (batch.status === 'SENT' || batch.remaining === 0) {
          toast.success('Campaña enviada');
          break;
        }
        // Lote sin avance: otro equipo lo está enviando o quedó reservado; se reintenta luego.
        if (batch.sent + batch.failed + batch.skipped === 0) {
          toast.info('Otro equipo está enviando esta campaña o hay correos reservados. Presiona «Continuar envío» en unos minutos.');
          break;
        }
      }
    } catch {
      toast.error('Se interrumpió el envío. Presiona «Continuar envío» para seguir con los correos pendientes');
    } finally {
      sending.current = false;
      setBusy(null);
      if (shownId.current === id) await openCampaign(id);
    }
  }

  async function start() {
    const id = open?.campaign?.id;
    if (!id) return;
    const count = await estimateAudienceAction(segmentOf(draft));
    const recipients = count.success ? count.data : null;
    const ok = await confirm({
      title: '¿Enviar la campaña ahora?',
      description: `${recipients !== null ? `Se enviará a ${recipients.toLocaleString('es-CL')} socios` : 'Se enviará a los socios del segmento'} desde la cuenta de Brevo de tu empresa. Una vez iniciada no se puede editar ni deshacer.`,
      confirmLabel: 'Enviar campaña',
    });
    if (!ok) return;
    setBusy('start');
    try {
      const result = await startCampaignAction(id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setProgress({ sent: 0, failed: 0, skipped: 0, remaining: result.data.recipients });
    } finally {
      setBusy(null);
    }
    await sendLoop(id);
  }

  async function remove() {
    const id = open?.campaign?.id;
    if (!id) return;
    const ok = await confirm({ title: '¿Borrar este borrador?', confirmLabel: 'Borrar', destructive: true });
    if (!ok) return;
    setBusy('delete');
    try {
      const result = await deleteCampaignAction(id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? 'Borrador eliminado');
      await close();
    } finally {
      setBusy(null);
    }
  }

  if (!open) {
    return (
      <section className="space-y-4 rounded-lg border border-border bg-card p-4" aria-label="Campañas">
        {!ownBrevo && (
          <p className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
            Las campañas salen solo desde la cuenta de Brevo de tu empresa, y todavía no hay una conectada. Puedes armar borradores, pero no enviarlos.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Correos con ofertas a los socios que aceptaron recibirlas. Cada correo trae su enlace para darse de baja.</p>
          {canWrite && <Button type="button" size="sm" onClick={newCampaign}>Nueva campaña</Button>}
        </div>
        {overview.campaigns.length === 0 ? (
          <EmptyState title="Aún no hay campañas" description="Arma una con tus ofertas de la semana y elige a qué socios llega." />
        ) : (
          <ul className="divide-y divide-border">
            {overview.campaigns.map((campaign) => (
              <li key={campaign.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{campaign.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{campaign.subject}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground">
                    {campaign.status === 'DRAFT' ? `Creada ${formatDate(campaign.createdAt)}` : `${campaign.sentCount}/${campaign.recipientCount} enviados · ${formatDate(campaign.startedAt)}`}
                  </span>
                  <StatusBadge tone={STATUS[campaign.status]?.tone ?? 'neutral'}>{STATUS[campaign.status]?.label ?? campaign.status}</StatusBadge>
                  <Button type="button" variant="outline" size="sm" disabled={busy === `open-${campaign.id}`} onClick={() => void openCampaign(campaign.id)}>
                    {campaign.status === 'DRAFT' && canWrite ? 'Editar' : 'Ver'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const campaign = open.campaign;
  const editable = canWrite && (!campaign || campaign.status === 'DRAFT');
  const saved = Boolean(campaign) && !dirty;
  const isSending = busy === 'sending';

  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-4" aria-label="Campaña">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => void close()} disabled={isSending}>
          <ArrowLeft className="mr-1 size-4" aria-hidden="true" /> Campañas
        </Button>
        {campaign && <StatusBadge tone={STATUS[campaign.status]?.tone ?? 'neutral'}>{STATUS[campaign.status]?.label ?? campaign.status}</StatusBadge>}
      </div>

      {editable ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="camp-name">Nombre interno</Label>
              <Input id="camp-name" maxLength={120} value={draft.name} onChange={(event) => change({ name: event.target.value })} placeholder="Ofertas de la semana" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-subject">Asunto del correo</Label>
              <Input id="camp-subject" maxLength={150} value={draft.subject} onChange={(event) => change({ subject: event.target.value })} placeholder="Esta semana: frutas y verduras a precio de feria" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-intro">Mensaje</Label>
              <textarea id="camp-intro" rows={6} maxLength={3000} className={textareaClass} value={draft.intro} onChange={(event) => change({ intro: event.target.value })} />
              <p className="text-xs text-muted-foreground">El correo saluda por el nombre, muestra los productos con su precio de lista y termina con tus datos y el enlace de baja.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="camp-valid">Oferta válida hasta (opcional)</Label>
              <Input id="camp-valid" type="date" className="max-w-xs" value={draft.validUntil} onChange={(event) => change({ validUntil: event.target.value })} />
            </div>
          </div>

          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Productos destacados ({draft.products.length}/{MAX_CAMPAIGN_PRODUCTS})</legend>
              {draft.products.length > 0 && (
                <ul className="space-y-1">
                  {draft.products.map((product) => (
                    <li key={product.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2 py-1 text-sm">
                      <span className="min-w-0 truncate">{product.name} · {formatCurrency(product.grossPrice)}</span>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Quitar ${product.name}`} onClick={() => change({ products: draft.products.filter((p) => p.id !== product.id) })}>
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <Input
                  value={productQuery}
                  onChange={(event) => setProductQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchProducts(); } }}
                  placeholder="Buscar producto por nombre o SKU"
                  aria-label="Buscar producto"
                  maxLength={80}
                />
                <Button type="button" variant="outline" size="sm" className="h-9" disabled={busy === 'products'} onClick={() => void searchProducts()}>Buscar</Button>
              </div>
              {productResults.length > 0 && (
                <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border">
                  {productResults.map((product) => (
                    <li key={product.id}>
                      <button type="button" className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-muted" onClick={() => addProduct(product)}>
                        <span className="min-w-0 truncate">{product.name} <span className="text-xs text-muted-foreground">{product.sku}</span></span>
                        <span className="shrink-0 tabular-nums">{formatCurrency(product.grossPrice)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">¿A quién le llega?</legend>
              <p className="text-xs text-muted-foreground">Siempre solo a socios activos que aceptaron recibir ofertas y tienen correo. Los filtros se suman.</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="seg-inactive" className="text-xs">Sin comprar hace (días)</Label>
                  <Input id="seg-inactive" inputMode="numeric" value={draft.inactiveDays} onChange={(event) => change({ inactiveDays: digits(event.target.value) })} placeholder="Todos" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="seg-points" className="text-xs">Con al menos (puntos)</Label>
                  <Input id="seg-points" inputMode="numeric" value={draft.minPoints} onChange={(event) => change({ minPoints: digits(event.target.value) })} placeholder="Todos" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="seg-category" className="text-xs">Compró de la categoría</Label>
                  <select id="seg-category" className={selectClass} value={draft.categoryId} onChange={(event) => change({ categoryId: event.target.value })}>
                    <option value="">Cualquiera</option>
                    {overview.categories.map((category) => (
                      <option key={category.id} value={category.id}>{category.name}</option>
                    ))}
                  </select>
                </div>
                {draft.categoryId && (
                  <div className="space-y-1">
                    <Label htmlFor="seg-within" className="text-xs">En los últimos (días)</Label>
                    <Input id="seg-within" inputMode="numeric" value={draft.categoryWithinDays} onChange={(event) => change({ categoryWithinDays: digits(event.target.value) })} />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" size="sm" disabled={busy === 'estimate'} onClick={() => void estimate()}>Calcular destinatarios</Button>
                {audience !== null && <span className="text-sm font-medium">{audience.toLocaleString('es-CL')} socios</span>}
              </div>
            </fieldset>
          </div>
        </div>
      ) : campaign ? (
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">{campaign.name}</h3>
          <p className="text-sm">Asunto: {campaign.subject}</p>
          <p className="text-xs text-muted-foreground">{campaign.segmentLabel}</p>
          {campaign.validUntil && <p className="text-xs text-muted-foreground">Oferta válida hasta el {formatDate(campaign.validUntil)}</p>}
        </div>
      ) : null}

      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          {campaign && (
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void remove()}>
              <Trash2 className="mr-1 size-4" aria-hidden="true" /> Borrar
            </Button>
          )}
          <Button type="button" variant="outline" disabled={busy !== null || !saved} onClick={() => void showPreview()} title={saved ? undefined : 'Guarda los cambios primero'}>
            <Eye className="mr-1 size-4" aria-hidden="true" /> Vista previa
          </Button>
          <Button type="button" variant="outline" disabled={busy !== null || !saved || !ownBrevo} onClick={() => void sendTest()} title={!ownBrevo ? 'Conecta Brevo primero' : saved ? undefined : 'Guarda los cambios primero'}>
            Enviarme una prueba
          </Button>
          <Button type="button" variant={dirty ? 'default' : 'outline'} disabled={busy !== null || !dirty} onClick={() => void save()}>
            {busy === 'save' ? 'Guardando…' : 'Guardar'}
          </Button>
          <Button type="button" disabled={busy !== null || !saved || !ownBrevo} onClick={() => void start()}>
            <Send className="mr-1 size-4" aria-hidden="true" /> Enviar campaña
          </Button>
        </div>
      )}

      {campaign && campaign.status !== 'DRAFT' && (
        <div className="space-y-4 border-t border-border pt-3">
          {(campaign.status === 'SENDING' || progress) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
              <p className="text-sm" aria-live="polite">
                {isSending ? 'Enviando… ' : ''}
                {progress
                  ? `${progress.sent} enviados · ${progress.failed} con error · ${progress.skipped} omitidos · ${progress.remaining} pendientes`
                  : `${campaign.sentCount} de ${campaign.recipientCount} enviados`}
              </p>
              {campaign.status === 'SENDING' && canWrite && !isSending && (
                <Button type="button" size="sm" disabled={!ownBrevo} onClick={() => void sendLoop(campaign.id)}>Continuar envío</Button>
              )}
              {isSending && (
                <Button type="button" variant="outline" size="sm" onClick={() => { sending.current = false; }}>Pausar</Button>
              )}
            </div>
          )}
          {open.results && <ResultsView results={open.results} formatCurrency={formatCurrency} />}
          {campaign.status !== 'SENDING' && canWrite && (
            <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void showPreview()}>
              <Eye className="mr-1 size-4" aria-hidden="true" /> Ver el correo
            </Button>
          )}
        </div>
      )}

      <Dialog open={preview !== null} onOpenChange={(next) => { if (!next) setPreview(null); }}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Vista previa</DialogTitle>
            <DialogDescription>Asunto: {preview?.subject}</DialogDescription>
          </DialogHeader>
          {preview && (
            <iframe title="Vista previa del correo" sandbox="" srcDoc={preview.html} className="h-[65vh] w-full rounded-md border border-border bg-white" />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ResultsView({ results, formatCurrency }: { results: CampaignResults; formatCurrency: (value: number) => string }) {
  const stats: Array<{ label: string; value: string }> = [
    { label: 'Destinatarios', value: results.recipients.toLocaleString('es-CL') },
    { label: 'Enviados', value: results.sent.toLocaleString('es-CL') },
    { label: 'Con error', value: results.failed.toLocaleString('es-CL') },
    { label: 'Se dieron de baja', value: results.unsubscribed.toLocaleString('es-CL') },
    { label: 'Compraron', value: results.buyers.toLocaleString('es-CL') },
    { label: 'Compras', value: `${results.purchases.toLocaleString('es-CL')} · ${formatCurrency(results.purchaseAmount)}` },
  ];
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-lg border border-border p-3">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {results.window
          ? `Compras con RUT de quienes recibieron el correo entre el ${formatDate(results.window.from)} y el ${formatDate(results.window.to)}.`
          : 'La medición empieza cuando se envía la campaña.'}{' '}
        No mide aperturas ni clics, y no prueba que compraron por el correo: compáralo con semanas sin campaña.
      </p>
      {results.featured.length > 0 && (
        <div>
          <h4 className="mb-1 text-sm font-semibold">Productos destacados vendidos a destinatarios</h4>
          <ul className="divide-y divide-border text-sm">
            {results.featured.map((item) => (
              <li key={item.productId} className="flex justify-between gap-2 py-1">
                <span className="min-w-0 truncate">{item.name}</span>
                <span className="tabular-nums">{item.quantity.toLocaleString('es-CL')} u. · {formatCurrency(item.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
