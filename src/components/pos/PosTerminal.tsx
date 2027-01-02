'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Clock3, HandCoins, Keyboard, Layers, Minus, MonitorSmartphone, Plus, Printer, RefreshCw, ScanBarcode, Search, Settings2, ShoppingBasket, Trash2, Unlock, UserRound, type LucideIcon } from 'lucide-react';
import { createIdempotencyTracker } from '@/lib/idempotency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import PosTicket, { type TicketData } from './PosTicket';
import PaymentDialog, { type PaymentPart } from './PaymentDialog';
import RutStep from './RutStep';
import SaleDone, { type CompletedSale } from './SaleDone';
import HeldSalesDialog from './HeldSalesDialog';
import DrawerOpenDialog from './DrawerOpenDialog';
import DebtCollectionDialog from './DebtCollectionDialog';
import ClubEnrollDialog from './ClubEnrollDialog';
import OfflineSalesPanel from './OfflineSalesPanel';
import HardwareDialog from './hardware/HardwareDialog';
import PriceCheckDialog from './PriceCheckDialog';
import ShortcutsDialog from './ShortcutsDialog';
import QuickProducts from './QuickProducts';
import ProductCatalog from './ProductCatalog';
import ProductThumb from './ProductThumb';
import { CUSTOMER_DISPLAY_CHANNEL, CUSTOMER_DISPLAY_PATH, cartMessage, parseDisplayMessage, type CustomerDisplayMessage } from '@/lib/pos/customer-display';
import { pickQuickProducts, toggleQuickProduct } from '@/lib/pos/quick-products';
import { quickProductsStore } from '@/lib/pos/quick-products-store';
import { cartQuantities, stockLevel } from '@/lib/pos/catalog';
import { EMPTY_CHEQUE_DRAFT, chequeFromDraft, tenderDraftProblem, todayKey, type ChequeDraft } from '@/lib/pos/tender-draft';
import { usePosHardware } from './hardware/PosHardwareProvider';
import {
  createPosSaleAction,
  listPosProductsAction,
  lookupPosCustomerAction,
  registerDrawerOpenAction,
  registerOfflineDiscardAction,
} from '@/modules/pos/actions/pos.actions';
import type { PosProduct, PosSaleResult } from '@/modules/pos/services/pos.service';
import type { PosClubInfo } from '@/modules/loyalty/services/club.service';
import { DETAILED_TENDER_METHODS, posPaymentMethodLabel, posTenderLabel, type PosTenderMethod } from '@/modules/pos/schema';
import { computeDocument } from '@/modules/sales/calc';
import { useMoney } from '@/components/currency/DisplayCurrencyProvider';
import { formatRut } from '@/lib/chile/rut';
import {
  addSerial,
  addUnits,
  changeQuantity,
  countUnits,
  formatQuantity,
  linesPendingSerials,
  normalizeQuantity,
  removeLine,
  serialProblem,
  setQuantity,
  setSerials,
  type CartLine,
} from '@/lib/pos/cart';
import PosSerialsDialog from './PosSerialsDialog';
import { parseCashDigits } from '@/lib/pos/cash';
import { holdSale, takeHeldSale, type HeldSale } from '@/lib/pos/held-sales';
import { heldSalesStoreFor, newHeldId } from '@/lib/pos/held-sales-store';
import { parseQuantityPrefix, resolveScan, searchProducts, type ScanResolution } from '@/lib/pos/scan';
import type { ScaleLabelFormat } from '@/lib/pos/scale-label';
import { playPosSound } from '@/lib/pos/sounds';
import { useConfirm } from '@/components/ui/confirm-provider';
import {
  MAX_OFFLINE_SALES,
  markOfflineConflict,
  needsReview,
  offlineTenderProblem,
  offlineTotals,
  pendingForShift,
  queueOfflineSale,
  removeOfflineSale,
  retryOfflineSale,
  type OfflineSale,
  type OfflineSalePayload,
} from '@/lib/pos/offline-sales';
import { offlineSalesStore, offlineStorageWorks } from '@/lib/pos/offline-sales-store';

interface Props {
  shiftId: string;
  shiftClosed?: boolean;
  /** La pestaña «Vender» está a la vista: solo entonces valen los atajos de teclado y el foco del lector. */
  active?: boolean;
  onBusyChange?: (value: boolean) => void;
  onPendingChange?: (value: boolean) => void;
  warehouseId: string;
  warehouseName: string;
  cashRegisterName: string;
  cashierName: string;
  companyName: string;
  companyRut: string;
  companyAddress: string | null;
  /** Formato de las etiquetas de balanza de la empresa; `null` = el lector no las interpreta. */
  scaleLabelFormat?: ScaleLabelFormat | null;
}

interface Customer {
  rut: string | null;
  name: string | null;
  /** El paso del RUT ya se resolvió (con RUT o como consumidor final). */
  resolved: boolean;
  /** Cuánto puede quedar fiado (límite − deuda); `null` = sin fiado. Lo revisa de nuevo el servidor. */
  fiadoAvailable: number | null;
  /** Club de clientes: puntos del socio o si se le puede inscribir; `null` = sin club. */
  club: PosClubInfo | null;
}

const NO_CUSTOMER: Customer = { rut: null, name: null, resolved: false, fiadoAvailable: null, club: null };
const GENERIC_RUT = '66.666.666-6';

type Resolved = Extract<ScanResolution<PosProduct>, { kind: 'product' }>;

/** Un cobro armado desde la pantalla: lo que viaja al servidor (o a la cola sin conexión) y su clave. */
interface Charge {
  payload: OfflineSalePayload;
  key: string;
  total: number;
  /** Efectivo entregado en total (`undefined` = no hubo efectivo). */
  cashGiven: number | undefined;
  /** Parte del total que se paga en efectivo. */
  cashPortion: number;
  tenders: PaymentPart[];
}

/** Cada cuánto se prueba si el servidor volvió a responder, en modo sin conexión. */
const PROBE_INTERVAL_MS = 20_000;
/** Alto mínimo de la venta en curso aunque la ventana sea muy baja. */
const MIN_TICKET_PANEL_PX = 360;

/** Manda el ticket a la impresora del navegador aislándolo del resto de la interfaz. */
function printBrowserTicket() {
  document.documentElement.classList.add('pos-printing');
  window.print();
  document.documentElement.classList.remove('pos-printing');
}

/**
 * La venta en curso queda pegada a la pantalla (columna derecha): su alto se
 * ajusta a lo que se ve desde donde empieza, para que «Cobrar» nunca quede
 * bajo el borde de la ventana aunque la venta tenga muchas líneas.
 */
function fitTicketPanel(panel: HTMLElement | null) {
  if (!panel) return;
  // Pegado queda a 16 px del borde; si se ve más arriba es porque el final
  // de su columna lo empuja (página al fondo): se calcula como si estuviera
  // pegado y se deja abajo el margen que queda bajo la columna, para que el
  // encabezado de la venta no se corte arriba.
  const top = Math.max(panel.getBoundingClientRect().top, 16);
  const column = panel.parentElement?.getBoundingClientRect();
  const below = column ? document.documentElement.scrollHeight - (window.scrollY + column.bottom) : 0;
  const gap = Math.min(Math.max(16, below), 64);
  panel.style.setProperty('--pos-ticket-max', `${Math.max(MIN_TICKET_PANEL_PX, Math.floor(window.innerHeight - top - gap))}px`);
}

function Kbd({ children, className }: { children: string; className?: string }) {
  return <kbd className={cn('rounded border border-border bg-muted px-1 text-[10px] font-semibold text-muted-foreground pointer-coarse:hidden', className)}>{children}</kbd>;
}

const TOOL_LINK = 'h-9 rounded-lg px-2.5 text-[13px] text-foreground/80 pointer-coarse:h-11';

/**
 * Tecla de función del mostrador: grande para el dedo, con su atajo en la
 * esquina. El atajo va después del texto para que el nombre accesible sea
 * «Abrir cajón F8».
 */
function CounterKey({ icon: Icon, label, kbd, onClick, disabled, highlight }: { icon: LucideIcon; label: string; kbd?: string; onClick: () => void; disabled?: boolean; highlight?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'relative flex min-h-17 flex-col items-start justify-between gap-2 rounded-xl border bg-card px-3 py-2.5 text-left shadow-xs transition-[border-color,background-color,transform] duration-150 hover:border-primary/40 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:pointer-events-none disabled:opacity-45',
        highlight ? 'border-brand-gold bg-brand-gold/10 hover:bg-brand-gold/20' : 'border-border',
      )}
    >
      <Icon className={cn('size-4.5', highlight ? 'text-foreground' : 'text-muted-foreground')} aria-hidden="true" />
      <span className="text-[13px] leading-tight font-medium text-foreground">{label}</span>
      {kbd && <Kbd className="absolute top-2 right-2">{kbd}</Kbd>}
    </button>
  );
}

/**
 * Terminal del cajero. El orden de una venta es el de un supermercado:
 * escanear → (al primer producto) RUT del cliente → seguir escaneando →
 * Enter/F9 → cobrar con el teclado → vuelto a la vista y cajón abierto.
 *
 * Pantalla: arriba a la izquierda el lector y las acciones; a la derecha la
 * venta en curso, siempre a la vista con su total y «Cobrar»; abajo los
 * productos rápidos y el catálogo con foto, stock y cuántas unidades lleva ya
 * la venta de cada producto.
 */
export default function PosTerminal(props: Props) {
  const { formatBase: formatCurrency, taxRateBps, taxName } = useMoney();
  const confirm = useConfirm();
  const router = useRouter();
  const hardware = usePosHardware();
  const sounds = hardware.config.sounds;
  const terminalActive = props.active !== false;

  const [products, setProducts] = useState<PosProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer>(NO_CUSTOMER);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  /** Diálogo de series: `true` = abierto; `focus` = línea con la que abre. */
  const [serialsOpen, setSerialsOpen] = useState<{ focus?: string } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PosTenderMethod>('EFECTIVO');
  const [cashReceived, setCashReceived] = useState('');
  /** Pago dividido: partes ya cobradas con otros medios; `paymentMethod` paga lo que falta. */
  const [paymentParts, setPaymentParts] = useState<PaymentPart[]>([]);
  const [authCode, setAuthCode] = useState('');
  /** «Otro medio»: cuál usó el cliente (Mercado Pago, gift card…). */
  const [tenderDetail, setTenderDetail] = useState('');
  /** «Cheque»: sus datos, para dejarlo en la cartera de Tesorería. */
  const [chequeDraft, setChequeDraft] = useState<ChequeDraft>(EMPTY_CHEQUE_DRAFT);
  const [saving, setSaving] = useState(false);
  const [ticket, setTicket] = useState<TicketData | null>(null);
  const [completed, setCompleted] = useState<CompletedSale | null>(null);
  const [hardwareProblem, setHardwareProblem] = useState<string | null>(null);
  const [uncertainCharge, setUncertainCharge] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const [hardwareOpen, setHardwareOpen] = useState(false);
  const [debtOpen, setDebtOpen] = useState(false);
  const [clubOpen, setClubOpen] = useState(false);
  const [priceCheckOpen, setPriceCheckOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [slip, setSlip] = useState<{ reason: string; at: Date } | null>(null);
  const [printTick, setPrintTick] = useState(0);
  const [online, setOnline] = useState(true);
  /** El navegador dice que hay red, pero el servidor no respondió (caída de internet del local, del ERP o de la ruta). */
  const [unreachable, setUnreachable] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [catalogError, setCatalogError] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const uncertain = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const ticketPanelRef = useRef<HTMLDivElement>(null);
  const linesRef = useRef<HTMLDivElement>(null);
  const charging = useRef(false);
  const syncingRef = useRef(false);
  /** El último cobro enviado: si su respuesta se pierde, se reintenta o se guarda sin conexión TAL CUAL, con su clave. */
  const lastCharge = useRef<Charge | null>(null);
  /** La última versión de `syncOffline` (los escuchas no se vuelven a montar en cada render). */
  const latestSync = useRef<() => void>(() => undefined);
  // Una clave por venta: un reintento de la MISMA venta (respuesta perdida,
  // doble clic) no emite una segunda boleta. Ver `src/lib/idempotency.ts`.
  const idempotency = useRef(createIdempotencyTracker());

  const heldStore = useMemo(() => heldSalesStoreFor(props.shiftId), [props.shiftId]);
  const held = useSyncExternalStore(heldStore.subscribe, heldStore.getSnapshot, heldStore.getServerSnapshot);
  // Ventas cobradas sin conexión de ESTE equipo (ADR 0022): se registran solas al volver la conexión.
  const offlineStore = offlineSalesStore();
  const offlineList = useSyncExternalStore(offlineStore.subscribe, offlineStore.getSnapshot, offlineStore.getServerSnapshot);
  const offlineMode = !online || unreachable;
  // Productos rápidos de ESTE equipo (solo ids del catálogo; ver `src/lib/pos/quick-products.ts`).
  const quickStore = quickProductsStore();
  const quickIds = useSyncExternalStore(quickStore.subscribe, quickStore.getSnapshot, quickStore.getServerSnapshot);
  const offlinePending = useMemo(() => offlineTotals(offlineList.filter((sale) => sale.status === 'PENDING'), props.shiftId), [offlineList, props.shiftId]);
  const offlineReview = useMemo(() => needsReview(offlineList, props.shiftId), [offlineList, props.shiftId]);

  const { onBusyChange, onPendingChange } = props;
  useEffect(() => { onPendingChange?.(saving || uncertainCharge); }, [saving, uncertainCharge, onPendingChange]);
  useEffect(() => { onBusyChange?.(saving); }, [saving, onBusyChange]);

  /**
   * El lector de código de barras se comporta como un teclado que teclea muy
   * rápido y termina con Enter. Si el foco no está en el buscador, el código se
   * pierde en cualquier otro control, así que se devuelve el foco tras cada
   * acción.
   */
  const focusSearch = useCallback(() => {
    // En el siguiente frame: si se llama en medio del render, React todavía no
    // montó el input tras cerrar un diálogo o cambiar de vista.
    if (window.matchMedia('(pointer: fine)').matches) {
      requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
    }
  }, []);

  /** Recarga el catálogo; `true` si el servidor respondió (aunque sea con un error). */
  const refreshProducts = useCallback(async (showError = true): Promise<boolean> => {
    if (uncertain.current) return false;
    setLoadingProducts(true);
    try {
      const result = await listPosProductsAction(props.warehouseId);
      setUnreachable(false);
      if (!result.success) {
        setCatalogError(true);
        if (showError) toast.error(result.error);
        return true;
      }
      setProducts(result.data);
      // Otra caja puede haber vendido desde que agregamos una línea. Conserva
      // el carrito, pero actualiza su referencia de stock y precio del catálogo.
      setCart((previous) => previous.map((line) => {
        const product = result.data.find((item) => item.id === line.productId);
        return product ? { ...line, stock: product.stock, netPrice: product.netPrice, grossPrice: product.grossPrice, isExempt: product.isExempt, tracksSerials: product.tracksSerials } : line;
      }));
      setCatalogError(false);
      setLastRefresh(new Date());
      return true;
    } catch {
      // Sin respuesta: la caja pasa a vender sin conexión con el catálogo que ya tiene.
      setCatalogError(true);
      setUnreachable(true);
      if (showError) toast.error('No se pudo actualizar el catálogo. Revisa la conexión e intenta nuevamente.');
      return false;
    } finally { setLoadingProducts(false); }
  }, [props.warehouseId]);

  useEffect(() => {
    void refreshProducts();
    const onOnline = () => { setOnline(true); if (!charging.current) void refreshProducts(false); };
    const onOffline = () => setOnline(false);
    const onVisible = () => { if (document.visibilityState === 'visible' && !charging.current && navigator.onLine) void refreshProducts(false).then((reached) => { if (reached) latestSync.current(); }); };
    setOnline(navigator.onLine);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(onVisible, 60_000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [refreshProducts]);

  useEffect(() => {
    if (terminalActive) focusSearch();
  }, [terminalActive, focusSearch]);

  // Sin respuesta del servidor con la red del navegador arriba: se prueba cada tanto si volvió.
  useEffect(() => {
    if (!unreachable || !online) return;
    const timer = window.setInterval(() => { if (!charging.current) void refreshProducts(false); }, PROBE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [unreachable, online, refreshProducts]);

  // Volvió la conexión (o se reintentó una): se registran las ventas guardadas de este turno.
  const pendingCount = offlinePending.count;
  useEffect(() => {
    latestSync.current = () => { void syncOffline(); };
  });
  useEffect(() => {
    if (!offlineMode && pendingCount > 0 && !uncertainCharge && !props.shiftClosed) latestSync.current();
  }, [offlineMode, pendingCount, uncertainCharge, props.shiftClosed]);

  // Solo la venta en curso se perdería al salir: las ventas en espera se guardan solas en este equipo.
  // Sin conexión, además, recargar deja la caja sin pantalla para seguir vendiendo.
  useEffect(() => {
    if (cart.length === 0 && !offlineMode) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [cart.length, offlineMode]);

  // Imprime la boleta del navegador DESPUÉS de que React la dibujó (cobro con impresión automática).
  useEffect(() => {
    if (printTick === 0) return;
    const frame = requestAnimationFrame(() => printBrowserTicket());
    return () => cancelAnimationFrame(frame);
  }, [printTick]);

  // El comprobante de apertura de cajón (modo «impresora del sistema») se imprime y se retira.
  useEffect(() => {
    if (!slip) return;
    const frame = requestAnimationFrame(() => {
      printBrowserTicket();
      setSlip(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [slip]);

  // La línea recién agregada se muestra dentro de la lista de la venta, sin mover el resto de la página.
  useEffect(() => {
    if (!lastAdded) return;
    const list = linesRef.current;
    const row = document.getElementById(`pos-line-${lastAdded}`);
    if (!list || !row) return;
    const listBox = list.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    if (rowBox.top < listBox.top) list.scrollTop -= listBox.top - rowBox.top;
    else if (rowBox.bottom > listBox.bottom) list.scrollTop += rowBox.bottom - listBox.bottom;
  }, [lastAdded, cart.length]);

  // El alto de la venta en curso sigue a la ventana: tras cada cambio de pantalla, al desplazarse y al redimensionar.
  useLayoutEffect(() => {
    fitTicketPanel(ticketPanelRef.current);
  });
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        fitTicketPanel(ticketPanelRef.current);
      });
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const matches = useMemo(() => searchProducts(products, query), [query, products]);
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  /** Cuántas unidades de cada producto lleva la venta: se marcan en el catálogo y en la búsqueda. */
  const quantities = useMemo(() => cartQuantities(cart), [cart]);

  const computed = useMemo(
    () => computeDocument(cart.map((line) => ({ ...line, unitPrice: line.netPrice })), taxRateBps),
    [cart, taxRateBps],
  );

  const total = computed.totals.totalAmount;
  const units = countUnits(cart);
  const received = parseCashDigits(cashReceived);
  const isCash = paymentMethod === 'EFECTIVO';
  const isFiado = paymentMethod === 'FIADO';
  const isCheque = paymentMethod === 'CHEQUE';
  const paidByParts = paymentParts.reduce((sum, part) => sum + part.amount, 0);
  /** Lo que paga el medio elegido: el total, o lo que falta tras las partes ya cobradas. */
  const remaining = total - paidByParts;
  const partsExceedTotal = paymentParts.length > 0 && remaining <= 0;
  /** Lo que quedaría fiado; no puede pasar de lo disponible del cliente. */
  const fiadoAmount = paymentParts.filter((part) => part.method === 'FIADO').reduce((sum, part) => sum + part.amount, 0) + (isFiado ? remaining : 0);
  const fiadoExceeds = fiadoAmount > 0 && (customer.fiadoAvailable === null || fiadoAmount > customer.fiadoAvailable);
  /** Un cheque necesita conexión: queda en la cartera de Tesorería al emitirse la boleta. */
  const chequeInSale = isCheque || paymentParts.some((part) => part.method === 'CHEQUE');
  /** «Hoy» para la fecha del cheque es el de Santiago; el servidor lo vuelve a revisar con la zona de la empresa. */
  const today = todayKey();
  /** Lo que falta en los datos del medio elegido (cheque u otro medio). */
  const tenderProblem = tenderDraftProblem(paymentMethod, { cheque: chequeDraft, detail: tenderDetail }, today);
  const rutStepOpen = cart.length > 0 && (!customer.resolved || editingCustomer);
  // Sin conexión se cobra con el catálogo cargado (ADR 0022): no se espera al
  // catálogo, pero el fiado, el cheque y una cola llena siguen bloqueando.
  const offlineQueueFull = offlineList.length >= MAX_OFFLINE_SALES;
  const offlineBlock = offlineMode
    ? fiadoAmount > 0
      ? offlineTenderProblem({ paymentMethod: 'FIADO' })
      : chequeInSale
        ? offlineTenderProblem({ paymentMethod: 'CHEQUE' })
        : offlineQueueFull
          ? `Este equipo ya guarda ${MAX_OFFLINE_SALES} ventas sin conexión: conéctalo para registrarlas antes de seguir vendiendo.`
          : null
    : null;
  const canCharge = cart.length > 0 && !saving && !syncing && !props.shiftClosed && !partsExceedTotal && tenderProblem === null && (!isCash || received >= remaining) && (offlineMode
    ? offlineBlock === null
    : !catalogError && !loadingProducts && !fiadoExceeds);
  const anyDialogOpen = paymentOpen || heldOpen || drawerOpen || hardwareOpen || debtOpen || clubOpen || priceCheckOpen || shortcutsOpen;
  const quickProducts = useMemo(() => pickQuickProducts(quickIds, products), [quickIds, products]);
  const blockedReason = props.shiftClosed
    ? 'Este turno está cerrado: no se puede cobrar.'
    : offlineBlock
      ? offlineBlock
      : !offlineMode && catalogError
        ? 'No se pudo actualizar el catálogo. Vuelve y presiona «Actualizar catálogo».'
        : !offlineMode && loadingProducts
          ? 'Actualizando el catálogo…'
          : syncing
            ? 'Registrando las ventas sin conexión… espera un momento.'
            : partsExceedTotal
              ? 'Las partes ya cobradas cubren o superan el total (cambió el carrito). Quita una parte para continuar.'
              : !offlineMode && fiadoExceeds
                ? customer.fiadoAvailable === null
                  ? 'Este cliente no tiene fiado autorizado. Elige otro medio.'
                  : `Supera el fiado disponible del cliente (${formatCurrency(customer.fiadoAvailable)}). Cobra una parte con otro medio.`
                : offlineMode
                  ? 'Sin conexión: la venta se guarda en este equipo y se registra con su boleta al volver la conexión.'
                  : null;

  // --- Pantalla para el cliente (segundo monitor del mismo equipo) ----------
  const displayChannel = useRef<BroadcastChannel | null>(null);
  const displayState = useRef<CustomerDisplayMessage>({ kind: 'idle', companyName: props.companyName });
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
    // La pantalla recién abierta pide el estado actual.
    channel.onmessage = (event: MessageEvent) => {
      if (parseDisplayMessage(event.data)?.kind === 'hello') channel.postMessage(displayState.current);
    };
    displayChannel.current = channel;
    return () => { channel.close(); displayChannel.current = null; };
  }, []);
  useEffect(() => {
    let message: CustomerDisplayMessage;
    if (computed.items.length > 0) {
      message = cartMessage({
        companyName: props.companyName,
        lines: computed.items.map((line) => ({ name: line.name, quantity: formatQuantity(line.quantity), total: formatCurrency(line.total) })),
        units: `${formatQuantity(units)} ${units === 1 ? 'unidad' : 'unidades'}`,
        total: formatCurrency(total),
      });
    } else if (completed) {
      message = {
        kind: 'done',
        companyName: props.companyName,
        total: formatCurrency(completed.total),
        received: completed.isCash ? formatCurrency(completed.received) : null,
        change: completed.isCash && completed.change > 0 ? formatCurrency(completed.change) : null,
        provisional: Boolean(completed.offline),
      };
    } else {
      message = { kind: 'idle', companyName: props.companyName };
    }
    displayState.current = message;
    try { displayChannel.current?.postMessage(message); } catch { /* la pantalla del cliente nunca frena la caja */ }
  }, [computed, completed, units, total, formatCurrency, props.companyName]);

  function openCustomerDisplay() {
    const opened = window.open(CUSTOMER_DISPLAY_PATH, 'aether-pos-customer-display', 'popup,width=1280,height=800');
    if (!opened) toast.error('El navegador bloqueó la ventana. Permite ventanas emergentes para este sitio y vuelve a intentarlo.');
    else toast.info('Arrastra la ventana al monitor que mira el cliente y ponla en pantalla completa (F11).');
    focusSearch();
  }

  function handleToggleQuick(productId: string) {
    const result = toggleQuickProduct(quickIds, productId);
    if (result.error) { toast.error(result.error); return; }
    quickStore.set(result.ids);
    toast.success(result.added ? 'Fijado en productos rápidos de este equipo' : 'Quitado de productos rápidos');
  }

  function resetSale() {
    setCart([]);
    setCashReceived('');
    setPaymentParts([]);
    setAuthCode('');
    setTenderDetail('');
    setChequeDraft(EMPTY_CHEQUE_DRAFT);
    setCustomer(NO_CUSTOMER);
    setEditingCustomer(false);
    setPaymentMethod('EFECTIVO');
    setPaymentOpen(false);
    setQuery('');
    setActiveIndex(-1);
    setLastAdded(null);
  }

  function addProduct(product: PosProduct, quantity = 1) {
    const startsSale = cart.length === 0 && !customer.resolved;
    setCart((previous) => addUnits(previous, product, quantity));
    setQuery('');
    setActiveIndex(-1);
    setCompleted(null);
    setHardwareProblem(null);
    setLastAdded(product.id);
    playPosSound('ok', sounds);
    // Al primer producto el foco pasa al RUT; desde el segundo, vuelve al lector.
    if (!startsSale) focusSearch();
  }

  function addResolved(resolution: Resolved) {
    if (resolution.via === 'packaging') toast.success(`${resolution.packName}: ${formatQuantity(resolution.units)} × ${resolution.product.name}`);
    if (resolution.via === 'scale') {
      // "Balanza 0,512 kg · Jamón"; si la cantidad no es la de la etiqueta (precio, o 2*etiqueta), también la cantidad agregada.
      const sameAsLabel = resolution.scaleText === `${formatQuantity(resolution.units)} kg`;
      toast.success(`Balanza ${resolution.scaleText ?? ''} · ${resolution.product.name}${sameAsLabel ? '' : ` (${formatQuantity(resolution.units)})`}`);
    }
    addProduct(resolution.product, resolution.units);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (matches.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (index + step + matches.length) % matches.length);
      return;
    }
    if (event.key === 'Escape') {
      setQuery('');
      setActiveIndex(-1);
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const text = query.trim();
    // Enter con el buscador vacío y una venta en curso = ir a cobrar.
    if (!text) {
      if (cart.length > 0) openPayment();
      return;
    }
    const prefix = parseQuantityPrefix(text);
    const picked = activeIndex >= 0 ? matches[activeIndex] : undefined;
    if (picked && !prefix.invalid) {
      addProduct(picked, prefix.units);
      return;
    }
    // El lector entrega el código exacto (de barras, de un empaque o el SKU):
    // esa coincidencia manda sobre la búsqueda parcial, para que escanear
    // nunca agregue el producto equivocado. Un empaque agrega sus unidades.
    const resolution = resolveScan(products, text, matches, props.scaleLabelFormat ?? null);
    if (resolution.kind === 'none') {
      playPosSound('error', sounds);
      toast.error(
        resolution.scaleProblem ??
          (resolution.invalidPrefix ? 'Cantidad inválida. Escribe, por ejemplo, 3*código' : `Sin resultados para "${prefix.code || text}"`),
      );
      return;
    }
    addResolved(resolution);
  }

  /** Trae el nombre, el fiado disponible y el club del cliente (solo ayuda: el servidor decide). */
  function lookupCustomer(rut: string) {
    void lookupPosCustomerAction(rut).then((result) => {
      if (!result.success) return;
      const { name, fiadoAvailable, club } = result.data;
      setCustomer((current) => (current.rut === rut ? { ...current, name: name ?? current.name, fiadoAvailable, club } : current));
    }).catch(() => undefined);
  }

  /** Al cambiar de cliente, lo que iba fiado al anterior se descarta. */
  function dropFiado() {
    setPaymentParts((parts) => parts.filter((part) => part.method !== 'FIADO'));
    setPaymentMethod((method) => (method === 'FIADO' ? 'EFECTIVO' : method));
  }

  function confirmRut(rut: string) {
    if (rut !== customer.rut) dropFiado();
    setCustomer({ rut, name: null, resolved: true, fiadoAvailable: null, club: null });
    setEditingCustomer(false);
    focusSearch();
    lookupCustomer(rut);
  }

  function chooseConsumerFinal() {
    dropFiado();
    setCustomer({ rut: null, name: null, resolved: true, fiadoAvailable: null, club: null });
    setEditingCustomer(false);
    focusSearch();
  }

  function editCustomer() {
    if (cart.length === 0) {
      toast.info('El RUT se pide al escanear el primer producto.');
      return;
    }
    setEditingCustomer(true);
  }

  function handleChangeQuantity(productId: string, delta: number) {
    setCart((previous) => changeQuantity(previous, productId, delta));
    focusSearch();
  }

  function commitQuantity(input: HTMLInputElement, line: CartLine) {
    const typed = Number(input.value.trim().replace(',', '.'));
    if (typed === 0 && input.value.trim() !== '') {
      setCart((previous) => removeLine(previous, line.productId));
    } else {
      const quantity = normalizeQuantity(typed);
      if (quantity === null) {
        input.value = formatQuantity(line.quantity);
        toast.error('Cantidad inválida');
      } else {
        setCart((previous) => setQuantity(previous, line.productId, quantity));
      }
    }
    focusSearch();
  }

  async function clearAll() {
    if (cart.length > 0 && !await confirm('¿Vaciar la venta en curso?')) return;
    resetSale();
    focusSearch();
  }

  function openPayment() {
    if (cart.length === 0 || saving || uncertainCharge || props.shiftClosed) return;
    if (rutStepOpen) {
      playPosSound('error', sounds);
      toast.info('Primero el RUT del cliente: escríbelo o presiona Enter para consumidor final.');
      return;
    }
    // Los productos con serie piden una serie por unidad antes de cobrar.
    if (linesPendingSerials(cart).length > 0) {
      playPosSound('error', sounds);
      setSerialsOpen({ focus: linesPendingSerials(cart)[0]?.productId });
      return;
    }
    setPaymentOpen(true);
  }

  function closePayment() {
    if (saving) return;
    setPaymentOpen(false);
    focusSearch();
  }

  /** Nombre del medio de un cobro: con un solo medio, el suyo («Otro medio» muestra cuál fue). */
  function chargeMethodLabel(tenders: readonly { method: string; detail?: string | null }[], storedMethod: string): string {
    const single = tenders.length === 1 ? tenders[0] : undefined;
    return single ? posTenderLabel(single) : posPaymentMethodLabel(storedMethod);
  }

  function ticketFor(sale: PosSaleResult, cashGiven: number | undefined): TicketData {
    const rut = customer.rut;
    return {
      companyName: props.companyName,
      companyRut: props.companyRut,
      companyAddress: props.companyAddress,
      folio: sale.folio,
      stamped: Boolean(sale.tedXml),
      issuedAt: new Date(sale.issueDate),
      cashierName: props.cashierName,
      customerName: rut ? (customer.name ?? `Cliente ${formatRut(rut)}`) : 'Consumidor Final',
      customerRut: rut ? formatRut(rut) : GENERIC_RUT,
      lines: sale.items.map((item) => ({
        description: item.description,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        isExempt: item.isExempt,
      })),
      netAmount: sale.netAmount,
      exemptAmount: sale.exemptAmount,
      ivaAmount: sale.ivaAmount,
      totalAmount: sale.totalAmount,
      paymentMethodLabel: chargeMethodLabel(sale.tenders, sale.paymentMethod),
      tenders: sale.tenders.map((tender) => ({ label: posTenderLabel(tender), amount: tender.amount })),
      cashReceived: cashGiven,
      changeDue: cashGiven !== undefined ? sale.changeDue : undefined,
    };
  }

  /**
   * Cajón y boleta DESPUÉS del cobro. La venta ya está emitida y cobrada: un
   * cajón desconectado o sin papel solo se informa, jamás deshace ni frena nada.
   */
  async function afterSaleHardware(data: TicketData, cashSale: boolean) {
    const saved = data.provisional ? 'La venta quedó guardada en este equipo' : 'La venta ya quedó cobrada y emitida';
    const { config, direct } = hardware;
    // Con efectivo el cajón se abre según «al cobrar en efectivo»; con tarjeta, cheque u otro medio, según «con otros medios».
    const openDrawer = cashSale ? config.openOnCashSale : config.openOnNonCashSale;
    if (direct) {
      const result = config.printAfterSale
        ? await hardware.printTicket(data, { openDrawer })
        : openDrawer ? await hardware.openDrawer() : ({ ok: true } as const);
      if (!result.ok) {
        playPosSound('error', sounds);
        setHardwareProblem(`${saved}, pero no se pudo ${config.printAfterSale ? (data.provisional ? 'imprimir el comprobante' : 'imprimir la boleta') : 'abrir el cajón'}: ${result.error}`);
      }
    } else if (config.mode === 'system' && config.printAfterSale) {
      setPrintTick((tick) => tick + 1);
    }
  }

  /** Arma el cobro con lo que hay en pantalla; la clave se conserva mientras no cambie. */
  function buildCharge(): Charge {
    const items = cart.map((line) => ({ productId: line.productId, quantity: line.quantity, serials: line.tracksSerials ? line.serials : undefined }));
    // El cheque no lleva N° de voucher: sus datos van en `cheque`.
    const code = isCash || isFiado || isCheque ? '' : authCode.trim();
    // Efectivo entregado en total: las partes en efectivo van justas y, si lo
    // que falta también se paga en efectivo, se suma lo recibido por eso.
    const cashInParts = paymentParts.filter((part) => part.method === 'EFECTIVO').reduce((sum, part) => sum + part.amount, 0);
    const cashGiven = cashInParts > 0 || isCash ? cashInParts + (isCash ? received : 0) : undefined;
    const last: PaymentPart = {
      method: paymentMethod,
      amount: remaining,
      authCode: code || undefined,
      ...(paymentMethod === 'OTRO' ? { detail: tenderDetail.trim() } : {}),
      ...(isCheque ? { cheque: chequeFromDraft(chequeDraft, today) } : {}),
    };
    const tenders: PaymentPart[] = [...paymentParts, last];
    // Un solo medio sin código ni datos propios viaja como siempre; con partes,
    // con código o con cheque / otro medio viaja el detalle, que el servidor
    // exige que sume exactamente el total.
    const detailed = paymentParts.length > 0 || code !== '' || DETAILED_TENDER_METHODS.includes(paymentMethod);
    const payload: OfflineSalePayload = detailed
      ? { items, payments: tenders, cashReceived: cashGiven, customerRut: customer.rut ?? undefined }
      : { items, paymentMethod, cashReceived: isCash ? received : undefined, customerRut: customer.rut ?? undefined };
    return {
      payload,
      key: idempotency.current.keyFor({ shiftId: props.shiftId, ...payload }),
      total,
      cashGiven,
      cashPortion: cashInParts + (isCash ? remaining : 0),
      tenders,
    };
  }

  async function handleCharge() {
    const retrying = uncertain.current;
    if (cart.length === 0 || charging.current || syncingRef.current || (props.shiftClosed && !retrying)) return;
    // Confirmar un cobro dudoso necesita al servidor; una venta nueva sin conexión se guarda en el equipo.
    if (retrying && !online) return;
    const saveLocally = offlineMode && !retrying;
    // Red de seguridad: el cobro nunca sale con series incompletas aunque el diálogo se haya saltado.
    if (linesPendingSerials(cart).length > 0) {
      setPaymentOpen(false);
      setSerialsOpen({ focus: linesPendingSerials(cart)[0]?.productId });
      return;
    }
    charging.current = true;

    const lowStock = cart.filter((line) => line.isTrackable && line.quantity > line.stock);
    if (lowStock.length > 0) {
      const detail = lowStock.map((l) => `${l.sku} (disponible ${formatQuantity(l.stock)})`).join(', ');
      const question = saveLocally
        ? `Stock insuficiente en: ${detail}. Al volver la conexión el sistema puede rechazarla y quedará por revisar. ¿Cobrar de todos modos?`
        : `Stock insuficiente en: ${detail}. El sistema rechazará la venta. ¿Intentar de todos modos?`;
      if (!await confirm(question)) {
        charging.current = false;
        return;
      }
    }

    if (saveLocally) {
      try {
        saveOffline(buildCharge());
      } finally {
        charging.current = false;
      }
      return;
    }

    setSaving(true);
    try {
      // Reintentar es enviar EXACTAMENTE el mismo cobro (misma clave): nunca se
      // rearma, para que nada que dependa de la hora (la fecha de un cheque al
      // día, por ejemplo) lo convierta en una venta distinta.
      const charge = retrying && lastCharge.current ? lastCharge.current : buildCharge();
      lastCharge.current = charge;
      const result = await createPosSaleAction(props.shiftId, { ...charge.payload, idempotencyKey: charge.key });
      setUnreachable(false);

      if (!result.success) {
        uncertain.current = false;
        setUncertainCharge(false);
        lastCharge.current = null;
        playPosSound('error', sounds);
        toast.error(result.error);
        return;
      }

      uncertain.current = false;
      setUncertainCharge(false);
      lastCharge.current = null;
      const sale = result.data;
      idempotency.current.reset();
      const data = ticketFor(sale, charge.cashGiven);
      setTicket(data);
      setCompleted({
        folio: sale.folio,
        total: sale.totalAmount,
        methodLabel: chargeMethodLabel(sale.tenders, sale.paymentMethod),
        parts: sale.tenders.length > 1 ? sale.tenders.map((tender) => ({ label: posTenderLabel(tender), amount: tender.amount })) : [],
        isCash: charge.cashGiven !== undefined,
        received: charge.cashGiven ?? 0,
        change: charge.cashGiven !== undefined ? sale.changeDue : 0,
        loyalty: sale.loyalty ?? null,
      });
      setHardwareProblem(null);
      playPosSound('done', sounds);
      resetSale();
      void afterSaleHardware(data, charge.cashGiven !== undefined);
      // El stock cambió: se recarga para que la próxima venta valide contra el
      // saldo real y no contra el que se cargó al abrir la caja.
      void refreshProducts(false);
      router.refresh();
      focusSearch();
    } catch {
      // Red caída: el carrito se conserva y el reintento usa la misma clave,
      // así que si la venta alcanzó a registrarse no se duplica. También se
      // puede guardar como venta sin conexión con esa misma clave.
      uncertain.current = true;
      setUncertainCharge(true);
      setUnreachable(true);
      setPaymentOpen(false);
      toast.error(chequeInSale
        ? 'No se pudo confirmar el cobro. Reintenta esta misma venta sin modificarla cuando vuelva la conexión: no se duplica.'
        : 'No se pudo confirmar el cobro. Reintenta esta misma venta sin modificarla, o guárdala como venta sin conexión: en ambos casos no se duplica.');
    } finally {
      charging.current = false;
      setSaving(false);
    }
  }

  // --- Ventas sin conexión (ADR 0022) ---------------------------------------

  /**
   * Guarda el cobro en este equipo con su clave: al subirlo, el servidor emite
   * la boleta (o devuelve la ya emitida, si el cobro dudoso sí había llegado).
   * El cliente se lleva un comprobante provisorio, nunca una boleta.
   */
  function saveOffline(charge: Charge): boolean {
    if (!offlineStorageWorks()) {
      playPosSound('error', sounds);
      toast.error('Este navegador no deja guardar datos (¿ventana privada?): sin conexión no se puede vender aquí.');
      return false;
    }
    const methodLabel = charge.tenders.length > 1
      ? posPaymentMethodLabel('MIXTO')
      : posTenderLabel(charge.tenders[0] ?? { method: paymentMethod });
    const capturedAt = Date.now();
    const sale: OfflineSale = {
      id: charge.key,
      shiftId: props.shiftId,
      capturedAt,
      total: charge.total,
      payload: charge.payload,
      lines: cart.map((line) => ({ name: line.name, quantity: line.quantity, grossPrice: line.grossPrice })),
      customerLabel: customer.rut ? (customer.name ?? formatRut(customer.rut)) : 'Consumidor final',
      methodLabel,
      status: 'PENDING',
    };
    const queued = queueOfflineSale(offlineStore.getSnapshot(), sale);
    if (!queued.ok) {
      playPosSound('error', sounds);
      toast.error(queued.error);
      return false;
    }
    offlineStore.set(queued.list);

    const change = charge.cashGiven !== undefined ? Math.max(0, charge.cashGiven - charge.cashPortion) : 0;
    const visibleTenders = charge.tenders.filter((tender) => tender.amount > 0);
    const data: TicketData = {
      companyName: props.companyName,
      companyRut: props.companyRut,
      companyAddress: props.companyAddress,
      folio: null,
      stamped: false,
      provisional: true,
      issuedAt: new Date(capturedAt),
      cashierName: props.cashierName,
      customerName: customer.rut ? (customer.name ?? `Cliente ${formatRut(customer.rut)}`) : 'Consumidor Final',
      customerRut: customer.rut ? formatRut(customer.rut) : GENERIC_RUT,
      lines: computed.items.map((item) => ({
        description: item.name,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.netPrice,
        subtotal: item.subtotal,
        isExempt: item.isExempt,
      })),
      netAmount: computed.totals.netAmount,
      exemptAmount: computed.totals.exemptAmount,
      ivaAmount: computed.totals.ivaAmount,
      totalAmount: computed.totals.totalAmount,
      paymentMethodLabel: methodLabel,
      tenders: visibleTenders.map((tender) => ({ label: posTenderLabel(tender), amount: tender.amount })),
      cashReceived: charge.cashGiven,
      changeDue: charge.cashGiven !== undefined ? change : undefined,
    };
    setTicket(data);
    setCompleted({
      folio: null,
      offline: true,
      total: charge.total,
      methodLabel,
      parts: visibleTenders.length > 1 ? visibleTenders.map((tender) => ({ label: posTenderLabel(tender), amount: tender.amount })) : [],
      isCash: charge.cashGiven !== undefined,
      received: charge.cashGiven ?? 0,
      change,
      loyalty: null,
    });
    // El stock a la vista baja con lo vendido, para avisar si se vende más de lo que había.
    const sold = new Map(cart.map((line) => [line.productId, line.quantity]));
    setProducts((previous) => previous.map((product) => (sold.has(product.id) ? { ...product, stock: product.stock - (sold.get(product.id) ?? 0) } : product)));
    uncertain.current = false;
    setUncertainCharge(false);
    lastCharge.current = null;
    idempotency.current.reset();
    setHardwareProblem(null);
    playPosSound('done', sounds);
    resetSale();
    void afterSaleHardware(data, charge.cashGiven !== undefined);
    focusSearch();
    return true;
  }

  /** El cobro dudoso (sin respuesta) se guarda tal cual, con la misma clave con que se envió. */
  function saveUncertainOffline() {
    const charge = lastCharge.current;
    if (!charge || charging.current) return;
    // Un cheque necesita conexión (queda en la cartera al emitir): solo se puede confirmar el mismo cobro.
    const problem = offlineTenderProblem(charge.payload);
    if (problem) {
      playPosSound('error', sounds);
      toast.error(problem);
      return;
    }
    saveOffline(charge);
  }

  /**
   * Registra, de la más antigua a la más nueva, las ventas guardadas de este
   * turno. Sin respuesta se detiene (vuelve a intentar al volver la conexión);
   * un rechazo del servidor deja la venta «por revisar» y sigue con las demás.
   */
  async function syncOffline() {
    if (syncingRef.current || charging.current || offlineMode || props.shiftClosed) return;
    const queue = pendingForShift(offlineStore.getSnapshot(), props.shiftId);
    if (queue.length === 0) return;
    syncingRef.current = true;
    setSyncing(true);
    let registered = 0;
    let rejected = 0;
    try {
      for (const sale of queue) {
        // Otra pestaña de este equipo pudo registrarla mientras tanto.
        const current = offlineStore.getSnapshot().find((item) => item.id === sale.id);
        if (!current || current.status !== 'PENDING' || current.shiftId !== props.shiftId) continue;
        let result: Awaited<ReturnType<typeof createPosSaleAction>>;
        try {
          result = await createPosSaleAction(props.shiftId, {
            ...current.payload,
            idempotencyKey: current.id,
            offline: { capturedAt: new Date(current.capturedAt).toISOString(), expectedTotal: current.total },
          });
        } catch {
          setUnreachable(true);
          break;
        }
        if (result.success) {
          offlineStore.set(removeOfflineSale(offlineStore.getSnapshot(), current.id));
          registered++;
        } else {
          offlineStore.set(markOfflineConflict(offlineStore.getSnapshot(), current.id, result.error));
          rejected++;
        }
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
    if (registered > 0) {
      toast.success(registered === 1 ? 'Se registró 1 venta sin conexión, con su boleta' : `Se registraron ${registered} ventas sin conexión, con sus boletas`);
      void refreshProducts(false);
      router.refresh();
    }
    if (rejected > 0) {
      playPosSound('error', sounds);
      toast.error(rejected === 1 ? '1 venta sin conexión quedó por revisar' : `${rejected} ventas sin conexión quedaron por revisar`);
    }
  }

  function retryOffline(id: string) {
    offlineStore.set(retryOfflineSale(offlineStore.getSnapshot(), id, props.shiftId));
  }

  function retryAllOffline() {
    let list = offlineStore.getSnapshot();
    for (const sale of list) if (sale.status === 'CONFLICT' && sale.shiftId === props.shiftId) list = retryOfflineSale(list, sale.id, props.shiftId);
    offlineStore.set(list);
  }

  async function discardOffline(sale: OfflineSale) {
    const accepted = await confirm({
      title: `¿Descartar la venta sin conexión de ${formatCurrency(sale.total)}?`,
      description: 'No quedará registrada en el ERP: lo que se cobró ya no tendrá boleta ni sumará al arqueo. Queda anotado en la bitácora con tu nombre. Si corresponde, regístrala a mano antes de descartarla.',
      confirmLabel: 'Descartar',
      destructive: true,
    });
    if (!accepted) return;
    try {
      const result = await registerOfflineDiscardAction(props.shiftId, {
        saleKey: sale.id,
        originalShiftId: sale.shiftId,
        capturedAt: new Date(sale.capturedAt).toISOString(),
        total: sale.total,
        methodLabel: sale.methodLabel,
        problem: sale.error,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
    } catch {
      toast.error('Para descartar una venta sin conexión hace falta conexión: queda anotado en la bitácora.');
      return;
    }
    offlineStore.set(removeOfflineSale(offlineStore.getSnapshot(), sale.id));
    toast.success('Venta sin conexión descartada');
  }

  // --- Ventas en espera ----------------------------------------------------

  function currentAsHeld(): HeldSale {
    return { id: newHeldId(), heldAt: Date.now(), customerRut: customer.rut, customerName: customer.name, rutResolved: customer.resolved, lines: cart };
  }

  function handleHold() {
    if (cart.length === 0) {
      if (held.length > 0) setHeldOpen(true);
      return;
    }
    // Una parte ya pasó por el terminal: dejar la venta en espera la perdería de vista.
    if (paymentParts.length > 0) {
      toast.error('Esta venta ya tiene partes cobradas. Termina el cobro o quita las partes antes de dejarla en espera.');
      return;
    }
    const result = holdSale(held, currentAsHeld());
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    heldStore.set(result.list);
    resetSale();
    toast.success('Venta en espera. Atiende al siguiente cliente.');
    focusSearch();
  }

  function resumeHeld(id: string) {
    const { sale, list } = takeHeldSale(held, id);
    if (!sale) return;
    let next = list;
    if (cart.length > 0) {
      const swapped = holdSale(list, currentAsHeld());
      if (!swapped.ok) {
        toast.error(swapped.error);
        return;
      }
      next = swapped.list;
    }
    heldStore.set(next);
    setCart(sale.lines);
    setCustomer({ rut: sale.customerRut, name: sale.customerName, resolved: sale.rutResolved, fiadoAvailable: null, club: null });
    setEditingCustomer(false);
    if (sale.customerRut) lookupCustomer(sale.customerRut);
    setCompleted(null);
    setHeldOpen(false);
    // Los precios y el stock pueden haber cambiado mientras esperaba.
    void refreshProducts(false);
    focusSearch();
  }

  function discardHeld(id: string) {
    heldStore.set(takeHeldSale(held, id).list);
  }

  // --- Cajón ---------------------------------------------------------------

  /** Abre el cajón SIN venta: primero queda registrado, después se manda el pulso. */
  async function openDrawerAudited(reason: string): Promise<boolean> {
    setDrawerBusy(true);
    try {
      const audit = await registerDrawerOpenAction(props.shiftId, { reason });
      if (!audit.success) {
        toast.error(audit.error);
        return false;
      }
      if (hardware.direct) {
        const result = await hardware.openDrawer();
        if (!result.ok) {
          toast.error(result.error);
          return false;
        }
        toast.success('Cajón abierto');
      } else {
        // Con la impresora del sistema el cajón solo se abre al imprimir: sale un comprobante de apertura.
        setSlip({ reason, at: new Date() });
        toast.success('Comprobante de apertura enviado a la impresora');
      }
      return true;
    } catch {
      toast.error('No se pudo registrar la apertura del cajón. Revisa la conexión.');
      return false;
    } finally {
      setDrawerBusy(false);
    }
  }

  function handleDrawerButton() {
    if (hardware.config.mode === 'none') {
      toast.info('Primero indica cómo está conectado el cajón.');
      setHardwareOpen(true);
      return;
    }
    setDrawerOpen(true);
  }

  async function confirmDrawerOpen(reason: string) {
    if (await openDrawerAudited(reason)) {
      setDrawerOpen(false);
      focusSearch();
    }
  }

  function reprintTicket() {
    if (!ticket) return;
    if (hardware.direct) void hardware.printTicket(ticket, { openDrawer: false }).then((result) => { if (!result.ok) toast.error(result.error); });
    else printBrowserTicket();
  }

  // --- Atajos de teclado ---------------------------------------------------

  function openHeldList() {
    setHeldOpen(true);
  }

  // Las últimas versiones de los manejadores: el escucha del teclado no se vuelve a montar en cada render.
  const latestActions = useRef<Record<string, () => void>>({});
  useEffect(() => {
    latestActions.current = { F1: () => setShortcutsOpen(true), F3: () => setPriceCheckOpen(true), F4: editCustomer, F6: handleHold, F7: openHeldList, F8: handleDrawerButton, F9: openPayment };
  });

  useEffect(() => {
    if (!terminalActive || anyDialogOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'F2') {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      const action = latestActions.current[event.key];
      if (action) {
        event.preventDefault();
        action();
        return;
      }
      // Un código del lector con el foco fuera del buscador: se redirige para no perderlo.
      const target = event.target as HTMLElement | null;
      const editable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (!editable && !rutStepOpen && event.key.length === 1 && /[\w*]/.test(event.key)) searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [terminalActive, anyDialogOpen, rutStepOpen]);

  const customerLabel = customer.rut
    ? `${customer.name ? `${customer.name} · ` : ''}${customer.rut}`
    : customer.resolved ? 'Consumidor final' : 'Sin definir';
  const hardwareLabel = hardware.config.mode === 'none' ? 'Sin cajón' : hardware.direct ? 'Cajón directo' : 'Impresora del sistema';
  const cartById = new Map(cart.map((line) => [line.productId, line]));

  return (
    <div className="space-y-3">
      <OfflineSalesPanel
        shiftId={props.shiftId}
        offline={offlineMode}
        syncing={syncing}
        pending={offlinePending}
        review={offlineReview}
        onSync={() => void syncOffline()}
        onRetry={retryOffline}
        onRetryAll={retryAllOffline}
        onDiscard={(sale) => void discardOffline(sale)}
      />
      {catalogError && !offlineMode && <p role="alert" className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">No se pudo actualizar el catálogo. Presiona &quot;Actualizar catálogo&quot; para continuar.</p>}
      {uncertainCharge && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
        <p className="min-w-0 flex-1">
          El cobro está pendiente de confirmación. Conservamos la misma venta y su clave: no cierres la app ni registres otra venta hasta recuperar el resultado.{' '}
          {chequeInSale
            ? 'Esta venta lleva un cheque, que necesita conexión: espera a que vuelva y confirma el mismo cobro.'
            : 'Si la conexión no vuelve, guárdala como venta sin conexión: se registra sola después, sin duplicarse.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={saving || chequeInSale} onClick={saveUncertainOffline}>Guardar como venta sin conexión</Button>
          <Button type="button" disabled={saving || !online} onClick={handleCharge}>{saving ? 'Consultando…' : 'Confirmar el mismo cobro'}</Button>
        </div>
      </div>}

      <fieldset
        disabled={saving || props.shiftClosed || uncertainCharge}
        className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_340px] md:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]"
      >
        {/* Arriba a la izquierda: lector, acciones y lo que pide atención ahora. */}
        <div className="min-w-0 space-y-3 md:col-start-1 md:row-start-1">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="pos-search" className="flex items-center gap-2 text-sm font-semibold">
                <ScanBarcode className="size-4 text-muted-foreground" aria-hidden="true" /> Escanear o buscar producto
              </Label>
              <Button type="button" variant="ghost" size="xs" onClick={() => void refreshProducts()} disabled={loadingProducts || !online}>
                <RefreshCw className={cn('size-3', loadingProducts && 'animate-spin')} aria-hidden="true" /> Actualizar catálogo
              </Button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                id="pos-search"
                ref={searchRef}
                autoComplete="off"
                placeholder="Código de barras, SKU o nombre"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setActiveIndex(-1); }}
                onKeyDown={handleSearchKeyDown}
                className="h-14 rounded-xl pr-4 pl-12 text-base sm:text-xl pointer-fine:pr-14"
                aria-describedby="pos-search-hint"
                aria-controls={matches.length > 0 ? 'pos-search-results' : undefined}
              />
              <Kbd className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2">F2</Kbd>
            </div>
            <p id="pos-search-hint" className="mt-2 text-xs text-muted-foreground">
              {loadingProducts ? 'Actualizando catálogo…' : lastRefresh ? `Stock consultado a las ${lastRefresh.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false })}. Para varias unidades escribe 3* y escanea. Enter sin texto = cobrar.` : 'El lector de código de barras agrega el producto al instante.'}
            </p>
            {matches.length > 0 && (
              <ul id="pos-search-results" aria-label="Resultados de la búsqueda" className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
                {matches.map((product, index) => {
                  const level = stockLevel(product);
                  const inCart = quantities.get(product.id) ?? 0;
                  return (
                    <li key={product.id}>
                      <button
                        type="button"
                        onClick={() => addProduct(product, parseQuantityPrefix(query).units)}
                        aria-current={index === activeIndex ? 'true' : undefined}
                        className={cn(
                          'flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                          index === activeIndex && 'bg-muted',
                        )}
                      >
                        <ProductThumb id={product.id} name={product.name} imageUrl={product.imageUrl} className="size-10 rounded-lg" textClassName="text-xs" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-foreground [overflow-wrap:anywhere]">{product.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{product.sku}{product.brand ? ` · ${product.brand}` : ''}</span>
                        </span>
                        {inCart > 0 && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground tabular-nums">En la venta: {formatQuantity(inCart)}</span>}
                        <span className={cn('hidden shrink-0 text-xs tabular-nums sm:inline', level === 'out' ? 'text-danger' : level === 'low' ? 'text-warning' : 'text-muted-foreground')}>
                          {level === 'none' ? 'Servicio' : level === 'out' ? 'Sin stock' : `Stock ${formatQuantity(product.stock)}`}
                        </span>
                        <span className="w-20 shrink-0 text-right font-semibold tabular-nums text-foreground">{formatCurrency(product.grossPrice)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div role="group" aria-label="Acciones del mostrador" className="@container space-y-1.5">
            <div className="grid grid-cols-3 gap-2 @lg:grid-cols-5">
              <CounterKey icon={Clock3} label="Poner en espera" kbd="F6" onClick={handleHold} disabled={cart.length === 0} />
              <CounterKey icon={Layers} label={`En espera (${held.length})`} kbd="F7" onClick={openHeldList} highlight={held.length > 0} />
              <CounterKey icon={Unlock} label="Abrir cajón" kbd="F8" onClick={handleDrawerButton} />
              <CounterKey icon={HandCoins} label="Cobrar fiado" onClick={() => setDebtOpen(true)} disabled={saving} />
              <CounterKey icon={Search} label="Consultar precio" kbd="F3" onClick={() => setPriceCheckOpen(true)} />
            </div>
            <div className="flex flex-wrap items-center gap-x-1">
              <Button type="button" variant="ghost" size="sm" className={TOOL_LINK} onClick={openCustomerDisplay}>
                <MonitorSmartphone className="size-4 text-muted-foreground" aria-hidden="true" /> Pantalla del cliente
              </Button>
              <Button type="button" variant="ghost" size="sm" className={cn(TOOL_LINK, 'pointer-coarse:hidden')} onClick={() => setShortcutsOpen(true)}>
                <Keyboard className="size-4 text-muted-foreground" aria-hidden="true" /> Atajos <Kbd>F1</Kbd>
              </Button>
              <Button type="button" variant="ghost" size="sm" className={TOOL_LINK} onClick={() => setHardwareOpen(true)} title={`Cajón e impresora: ${hardwareLabel}`}>
                <Settings2 className="size-4 text-muted-foreground" aria-hidden="true" /> Cajón e impresora
                <span className="sr-only @2xl:not-sr-only">· {hardwareLabel}</span>
                <span aria-hidden="true" className={cn('size-2 rounded-full', hardware.config.mode === 'none' ? 'bg-muted-foreground/40' : 'bg-success')} />
              </Button>
            </div>
          </div>

          {completed && (
            <SaleDone
              sale={completed}
              hardwareProblem={hardwareProblem}
              canOpenDrawer={hardware.direct}
              onOpenDrawer={() => void openDrawerAudited(completed.offline ? 'Reintento tras una venta sin conexión' : `Reintento tras la boleta #${completed.folio ?? ''}`.trim())}
              onPrint={reprintTicket}
              onNewSale={() => { setCompleted(null); setHardwareProblem(null); focusSearch(); }}
            />
          )}

          {rutStepOpen && (
            <RutStep
              products={products}
              scaleLabelFormat={props.scaleLabelFormat ?? null}
              initialRut={editingCustomer ? customer.rut : null}
              editing={editingCustomer}
              onConfirm={confirmRut}
              onConsumerFinal={chooseConsumerFinal}
              onProduct={addResolved}
              onCancel={() => { setEditingCustomer(false); focusSearch(); }}
            />
          )}
        </div>

        {/* A la derecha: la venta en curso, siempre a la vista. */}
        <aside aria-label="Venta en curso" className="min-w-0 md:col-start-2 md:row-span-2 md:row-start-1">
          <div ref={ticketPanelRef} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card md:sticky md:top-4 md:max-h-(--pos-ticket-max)">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <ShoppingBasket className="size-4.5 text-muted-foreground" aria-hidden="true" /> Venta en curso
                </h2>
                <p className="truncate text-xs text-muted-foreground">{props.cashRegisterName} · {props.warehouseName}</p>
              </div>
              <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-foreground">
                {formatQuantity(units)} {units === 1 ? 'unidad' : 'unidades'}
              </span>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground ring-1 ring-border">
                  <UserRound className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Cliente</p>
                  <p className="truncate text-sm font-medium text-foreground" data-testid="pos-customer">{customerLabel}</p>
                  {customer.club && !customer.club.canEnroll && (
                    <p className="text-xs text-muted-foreground" data-testid="pos-club-points">
                      Socio del club · {customer.club.points.toLocaleString('es-CL')} puntos
                    </p>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                {customer.club?.canEnroll && customer.rut && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setClubOpen(true)} disabled={offlineMode || props.shiftClosed}>
                    Inscribir en el club
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={editCustomer} disabled={cart.length === 0}>
                  Cambiar <Kbd className="ml-1">F4</Kbd>
                </Button>
              </div>
            </div>

            <div ref={linesRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain max-md:max-h-[60dvh]">
              <table role="table" aria-label="Productos de la venta" className="block w-full text-sm">
                <thead role="rowgroup" className="sr-only">
                  <tr role="row">
                    <th role="columnheader" scope="col">Imagen</th>
                    <th role="columnheader" scope="col">Producto</th>
                    <th role="columnheader" scope="col">Total</th>
                    <th role="columnheader" scope="col">Cantidad</th>
                    <th role="columnheader" scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block divide-y divide-border">
                  {cart.length === 0 && (
                    <tr role="row" className="block">
                      <td role="cell" colSpan={5} className="block px-6 py-12 text-center">
                        <span className="mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl bg-muted">
                          <ScanBarcode className="size-7 text-muted-foreground" aria-hidden="true" />
                        </span>
                        <span className="block text-sm font-medium text-foreground">Escanea o busca un producto para comenzar la venta</span>
                        <span className="mt-1 block text-xs text-muted-foreground">También puedes tocarlo en el catálogo.</span>
                      </td>
                    </tr>
                  )}
                  {computed.items.map((line) => {
                    const cartLine = cartById.get(line.productId);
                    const problem = cartLine?.tracksSerials ? serialProblem(cartLine) : null;
                    const overStock = line.isTrackable && line.quantity > line.stock;
                    return (
                      <tr
                        key={line.productId}
                        role="row"
                        id={`pos-line-${line.productId}`}
                        className={cn('grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3 transition-colors', line.productId === lastAdded && 'bg-brand-gold/10')}
                      >
                        <td role="cell" className="row-span-2">
                          <ProductThumb id={line.productId} name={line.name} imageUrl={productById.get(line.productId)?.imageUrl ?? null} className="size-12 rounded-xl" textClassName="text-sm" />
                        </td>
                        <td role="cell" className="min-w-0 [overflow-wrap:anywhere]">
                          <p className="leading-snug font-medium text-foreground">{line.name}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {line.sku} · {formatCurrency(line.grossPrice)} c/u{line.isExempt ? ' · exento' : ''}
                          </p>
                          {cartLine?.tracksSerials && (
                            <button
                              type="button"
                              className={cn('mt-1 rounded-md border px-2 py-0.5 text-left text-xs', problem ? 'border-danger text-danger' : 'border-border text-muted-foreground')}
                              onClick={() => setSerialsOpen({ focus: line.productId })}
                            >
                              {problem ?? `Series: ${cartLine.serials?.join(', ')}`}
                            </button>
                          )}
                        </td>
                        <td role="cell" className="text-right text-base font-semibold tabular-nums text-foreground">
                          {formatCurrency(line.total)}
                        </td>
                        <td role="cell" className="col-start-2">
                          <div className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-background">
                            <button
                              type="button"
                              className="flex size-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-50 pointer-coarse:size-11"
                              aria-label={`Quitar una unidad de ${line.name}`}
                              onClick={() => handleChangeQuantity(line.productId, -1)}
                            >
                              <Minus className="size-4" aria-hidden="true" />
                            </button>
                            <input
                              key={`${line.productId}:${line.quantity}`}
                              defaultValue={formatQuantity(line.quantity)}
                              aria-label={`Cantidad de ${line.name}`}
                              inputMode="decimal"
                              autoComplete="off"
                              className="h-9 w-14 border-x border-border bg-muted/40 text-center text-base font-semibold tabular-nums outline-none focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring/30 pointer-coarse:h-11"
                              onFocus={(event) => event.currentTarget.select()}
                              onBlur={(event) => commitQuantity(event.currentTarget, line)}
                              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
                            />
                            <button
                              type="button"
                              className="flex size-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-50 pointer-coarse:size-11"
                              aria-label={`Agregar una unidad de ${line.name}`}
                              onClick={() => handleChangeQuantity(line.productId, 1)}
                            >
                              <Plus className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                          {overStock && <p className="mt-1 text-xs text-danger">Sobre stock ({formatQuantity(line.stock)})</p>}
                        </td>
                        <td role="cell" className="col-start-3 text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-9 text-muted-foreground hover:text-danger pointer-coarse:size-11"
                            aria-label={`Quitar ${line.name}`}
                            onClick={() => { setCart((previous) => removeLine(previous, line.productId)); focusSearch(); }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="shrink-0 space-y-3 border-t border-border p-4">
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm text-muted-foreground tabular-nums">
                <dt>Neto</dt>
                <dd className="text-right">{formatCurrency(computed.totals.netAmount)}</dd>
                {computed.totals.exemptAmount > 0 && (
                  <>
                    <dt>Exento</dt>
                    <dd className="text-right">{formatCurrency(computed.totals.exemptAmount)}</dd>
                  </>
                )}
                <dt>{taxName}</dt>
                <dd className="text-right">{formatCurrency(computed.totals.ivaAmount)}</dd>
              </dl>
              <div className="relative overflow-hidden rounded-xl bg-primary px-4 py-3 text-primary-foreground">
                <div aria-hidden="true" className="pointer-events-none absolute -top-14 -right-10 size-36 rounded-full bg-brand-gold/25 blur-2xl" />
                <div className="relative flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-sm opacity-80">Total a pagar</span>
                  <span className="max-w-full text-3xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-4xl" aria-live="polite">{formatCurrency(total)}</span>
                </div>
              </div>
              <Button
                type="button"
                className="h-auto min-h-14 w-full rounded-xl bg-brand-gold py-3 text-lg font-semibold whitespace-normal text-brand-ink hover:bg-brand-gold/90 sm:min-h-16 sm:text-xl"
                disabled={cart.length === 0 || saving || props.shiftClosed}
                onClick={openPayment}
              >
                Cobrar {formatCurrency(total)} <kbd className="ml-2 rounded border border-brand-ink/30 px-1.5 text-[10px] font-semibold pointer-coarse:hidden">F9</kbd>
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="ghost" className="h-10 flex-1" onClick={clearAll} disabled={cart.length === 0}>
                  Cancelar venta
                </Button>
                {ticket && !completed && (
                  <Button type="button" variant="outline" className="h-10 flex-1" onClick={reprintTicket}>
                    <Printer className="size-4" aria-hidden="true" /> {ticket.provisional ? 'Reimprimir comprobante provisorio' : `Reimprimir boleta #${ticket.folio ?? '—'}`}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Abajo a la izquierda: los productos a un toque. */}
        <div className="min-w-0 space-y-4 md:col-start-1 md:row-start-2">
          <QuickProducts products={quickProducts} quantities={quantities} onAdd={(product) => addProduct(product)} />
          <ProductCatalog
            products={products}
            quickIds={quickIds}
            quantities={quantities}
            loading={loadingProducts}
            onAdd={(product) => addProduct(product)}
            onToggleQuick={handleToggleQuick}
          />
        </div>
      </fieldset>

      <PaymentDialog
        open={paymentOpen}
        total={total}
        itemCount={formatQuantity(units)}
        method={paymentMethod}
        onMethodChange={setPaymentMethod}
        fiadoAvailable={customer.fiadoAvailable}
        cashReceived={cashReceived}
        onCashChange={setCashReceived}
        parts={paymentParts}
        onAddPart={(part) => setPaymentParts((previous) => [...previous, part])}
        onRemovePart={(index) => setPaymentParts((previous) => previous.filter((_, i) => i !== index))}
        authCode={authCode}
        onAuthCodeChange={setAuthCode}
        cheque={chequeDraft}
        onChequeChange={setChequeDraft}
        detail={tenderDetail}
        onDetailChange={setTenderDetail}
        methodProblem={tenderProblem}
        customerRut={customer.rut}
        customerName={customer.name}
        saving={saving}
        canCharge={canCharge}
        blockedReason={blockedReason}
        onCharge={() => void handleCharge()}
        onClose={closePayment}
      />
      {serialsOpen && (
        <PosSerialsDialog
          lines={cart.filter((line) => line.tracksSerials)}
          focusProductId={serialsOpen.focus}
          onAdd={(productId, serial) => {
            const result = addSerial(cart, productId, serial);
            if (result.error) return result.error;
            setCart(result.cart);
            return undefined;
          }}
          onRemove={(productId, serial) => setCart((previous) => setSerials(previous, productId, (previous.find((line) => line.productId === productId)?.serials ?? []).filter((item) => item !== serial)))}
          onClose={() => { setSerialsOpen(null); focusSearch(); }}
          onDone={() => { setSerialsOpen(null); setPaymentOpen(true); }}
        />
      )}
      <HeldSalesDialog
        open={heldOpen}
        held={held}
        currentHasItems={cart.length > 0}
        onResume={resumeHeld}
        onDiscard={discardHeld}
        onClose={() => { setHeldOpen(false); focusSearch(); }}
      />
      <DrawerOpenDialog open={drawerOpen} busy={drawerBusy} onConfirm={(reason) => void confirmDrawerOpen(reason)} onClose={() => { setDrawerOpen(false); focusSearch(); }} />
      {clubOpen && customer.rut && customer.club && (
        <ClubEnrollDialog
          open
          rut={formatRut(customer.rut)}
          name={customer.name}
          spendPerPoint={customer.club.spendPerPoint}
          consentText={customer.club.consentText}
          onClose={() => { setClubOpen(false); focusSearch(); }}
          onEnrolled={(result) => {
            const rut = customer.rut;
            setCustomer((current) => (current.rut === rut && current.club
              ? { ...current, club: { ...current.club, memberId: result.memberId, points: result.points, marketingConsent: result.marketingConsent, canEnroll: false } }
              : current));
            setClubOpen(false);
            focusSearch();
          }}
        />
      )}
      <DebtCollectionDialog
        open={debtOpen}
        shiftId={props.shiftId}
        disabledReason={offlineMode ? 'Sin conexión: cobrar una deuda necesita revisar el saldo en el ERP. Vuelve a intentarlo con conexión.' : props.shiftClosed ? 'Este turno está cerrado: no se puede cobrar.' : null}
        onClose={() => { setDebtOpen(false); focusSearch(); }}
        onCollected={(_result, cashCollected) => {
          router.refresh();
          playPosSound('done', sounds);
          // El cobro ya quedó registrado: el cajón solo se informa si falla.
          const { config } = hardware;
          if (hardware.direct && (cashCollected ? config.openOnCashSale : config.openOnNonCashSale)) {
            void hardware.openDrawer().then((result) => { if (!result.ok) toast.error(`El cobro quedó registrado, pero no se pudo abrir el cajón: ${result.error}`); });
          }
        }}
      />
      <HardwareDialog
        open={hardwareOpen}
        companyName={props.companyName}
        companyRut={props.companyRut}
        companyAddress={props.companyAddress}
        onClose={() => { setHardwareOpen(false); focusSearch(); }}
      />
      <PriceCheckDialog
        open={priceCheckOpen}
        products={products}
        scaleLabelFormat={props.scaleLabelFormat ?? null}
        quickIds={quickIds}
        onToggleQuick={handleToggleQuick}
        onAdd={(product) => addProduct(product)}
        onClose={() => { setPriceCheckOpen(false); focusSearch(); }}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => { setShortcutsOpen(false); focusSearch(); }} />
      {slip ? (
        <div className="pos-ticket hidden print:block">
          <div className="ticket-center">
            <p className="ticket-strong">APERTURA DE CAJÓN</p>
            <p>Sin venta</p>
          </div>
          <div className="ticket-divider" />
          <p>Caja: {props.cashRegisterName}</p>
          <p>Cajero: {props.cashierName}</p>
          <p>Fecha: {slip.at.toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>
          <p>Motivo: {slip.reason}</p>
        </div>
      ) : ticket && <PosTicket data={ticket} />}
    </div>
  );
}
