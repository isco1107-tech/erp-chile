/**
 * Conexión directa con la impresora/cajón desde el navegador: Web Serial (puerto
 * COM o USB-serie) y WebUSB. Solo existen en Chrome/Edge sobre HTTPS; las
 * interfaces de abajo describen lo mínimo que usamos para poder probarlas con
 * dispositivos simulados (TypeScript no trae los tipos de estas APIs).
 */
export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly writable: { getWriter(): { write(chunk: Uint8Array): Promise<void>; releaseLock(): void } } | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}

export interface SerialApi {
  requestPort(options?: { filters?: { usbVendorId?: number }[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}

export interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

export interface UsbInterfaceLike {
  interfaceNumber: number;
  claimed: boolean;
  alternate: { interfaceClass: number; endpoints: UsbEndpointLike[] };
}

export interface UsbDeviceLike {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName?: string | null;
  readonly opened: boolean;
  readonly configuration: { configurationValue: number; interfaces: UsbInterfaceLike[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: Uint8Array): Promise<{ status: 'ok' | 'stall' | 'babble' }>;
}

export interface UsbApi {
  requestDevice(options: { filters: { classCode?: number }[] }): Promise<UsbDeviceLike>;
  getDevices(): Promise<UsbDeviceLike[]>;
}

export interface RememberedDevice {
  vendorId?: number;
  productId?: number;
  /** Impresora Bluetooth: el identificador que le dio el navegador. */
  bluetoothId?: string;
}

/** Web Bluetooth (solo lo que usamos), para poder probarlo con impresoras simuladas. */
export interface BluetoothCharacteristicLike {
  readonly uuid: string;
  readonly properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse?(value: Uint8Array): Promise<void>;
  writeValueWithoutResponse?(value: Uint8Array): Promise<void>;
}

export interface BluetoothServiceLike {
  readonly uuid: string;
  getCharacteristics(): Promise<BluetoothCharacteristicLike[]>;
}

export interface BluetoothServerLike {
  readonly connected: boolean;
  connect(): Promise<BluetoothServerLike>;
  disconnect(): void;
  getPrimaryServices(): Promise<BluetoothServiceLike[]>;
}

export interface BluetoothDeviceLike {
  readonly id: string;
  readonly name?: string | null;
  readonly gatt?: BluetoothServerLike | null;
}

export interface BluetoothApi {
  requestDevice(options: { acceptAllDevices: true; optionalServices: string[] }): Promise<BluetoothDeviceLike>;
  /** Solo algunos navegadores lo traen: permite volver a encontrar la impresora tras recargar sin elegirla otra vez. */
  getDevices?(): Promise<BluetoothDeviceLike[]>;
}

export type HardwareErrorCode = 'unsupported' | 'needs-pairing' | 'cancelled' | 'denied' | 'busy' | 'io' | 'config';

export class HardwareError extends Error {
  constructor(readonly code: HardwareErrorCode, message: string) {
    super(message);
    this.name = 'HardwareError';
  }
}

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Mensaje accionable en español; el detalle técnico no se muestra al cajero. */
export function friendlyHardwareError(error: unknown, kind: 'serial' | 'usb' | 'bluetooth'): string {
  if (error instanceof HardwareError) return error.message;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  if (name === 'NotFoundError') return 'No se eligió ningún dispositivo.';
  if (kind === 'bluetooth' && (name === 'NetworkError' || name === 'NotSupportedError' || name === 'InvalidStateError')) {
    return 'Se perdió la conexión con la impresora Bluetooth. Revisa que esté encendida, cerca del equipo y sin otro teléfono o caja conectado a ella.';
  }
  if (name === 'SecurityError' || name === 'NotAllowedError') {
    return kind === 'usb' && /access denied|claim/i.test(message)
      ? 'El sistema tiene tomada la impresora con su controlador. Usa el modo «Impresora del sistema», o instala el controlador genérico WinUSB para esta impresora.'
      : 'El navegador no tiene permiso para usar el dispositivo. Pulsa «Conectar» y elígelo de nuevo.';
  }
  if (name === 'NetworkError' || name === 'InvalidStateError') return 'No se pudo escribir en el dispositivo. Revisa que esté encendido, conectado y que ningún otro programa lo esté usando.';
  return 'No se pudo comunicar con el dispositivo. Revisa la conexión y vuelve a intentar.';
}

function matches(info: { vendorId?: number; productId?: number }, remembered: RememberedDevice): boolean {
  if (remembered.vendorId === undefined) return true;
  return info.vendorId === remembered.vendorId && (remembered.productId === undefined || info.productId === remembered.productId);
}

function serialInfo(port: SerialPortLike): { vendorId?: number; productId?: number } {
  const info = port.getInfo();
  return { vendorId: info.usbVendorId, productId: info.usbProductId };
}

/** Pide al cajero elegir el puerto (requiere un clic). El navegador recuerda el permiso. */
export async function pairSerial(api: SerialApi): Promise<RememberedDevice> {
  try {
    const port = await api.requestPort();
    return serialInfo(port);
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') throw new HardwareError('cancelled', 'No se eligió ningún puerto.');
    throw error;
  }
}

async function findSerialPort(api: SerialApi, remembered: RememberedDevice): Promise<SerialPortLike> {
  const ports = await api.getPorts();
  const exact = remembered.vendorId !== undefined ? ports.find((port) => matches(serialInfo(port), remembered)) : undefined;
  const chosen = exact ?? (ports.length === 1 ? ports[0] : undefined);
  if (!chosen) throw new HardwareError('needs-pairing', 'No hay un puerto autorizado en este equipo. Pulsa «Conectar» y elige el puerto de la impresora.');
  return chosen;
}

/** Escribe en el puerto por tandas: sin control de flujo, una boleta larga desbordaría el búfer de la impresora. */
export async function sendSerial(
  api: SerialApi,
  remembered: RememberedDevice,
  baudRate: number,
  bytes: Uint8Array,
  sleep: (ms: number) => Promise<void> = sleepFor,
): Promise<void> {
  const port = await findSerialPort(api, remembered);
  try {
    await port.open({ baudRate });
  } catch (error) {
    // Ya estaba abierto (otro trabajo que no cerró): se reutiliza.
    if (!(error instanceof Error && error.name === 'InvalidStateError')) throw error;
  }
  try {
    const writable = port.writable;
    if (!writable) throw new HardwareError('io', 'El puerto no admite escritura.');
    const writer = writable.getWriter();
    try {
      for (let offset = 0; offset < bytes.length; offset += 256) {
        await writer.write(bytes.subarray(offset, offset + 256));
        if (offset + 256 < bytes.length) await sleep(15);
      }
    } finally {
      writer.releaseLock();
    }
    // El cierre inmediato podría cortar los últimos bytes en el búfer del sistema.
    await sleep(60);
  } finally {
    await port.close().catch(() => undefined);
  }
}

/** Impresoras USB: clase 7 (impresora) o, en muchas térmicas baratas, clase 255 (específica del fabricante). */
const USB_FILTERS = [{ classCode: 7 }, { classCode: 255 }];

export async function pairUsb(api: UsbApi): Promise<RememberedDevice & { label: string }> {
  try {
    const device = await api.requestDevice({ filters: USB_FILTERS });
    return { vendorId: device.vendorId, productId: device.productId, label: device.productName ?? 'Impresora USB' };
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') throw new HardwareError('cancelled', 'No se eligió ninguna impresora.');
    throw error;
  }
}

async function findUsbDevice(api: UsbApi, remembered: RememberedDevice): Promise<UsbDeviceLike> {
  const devices = await api.getDevices();
  const exact = remembered.vendorId !== undefined ? devices.find((device) => matches(device, remembered)) : undefined;
  const chosen = exact ?? (devices.length === 1 ? devices[0] : undefined);
  if (!chosen) throw new HardwareError('needs-pairing', 'No hay una impresora USB autorizada en este equipo. Pulsa «Conectar» y elígela.');
  return chosen;
}

/** La interfaz con salida "bulk": primero la de clase impresora, si no cualquiera que la tenga. */
export function pickBulkOutInterface(device: UsbDeviceLike): { interfaceNumber: number; endpointNumber: number } | null {
  const interfaces = device.configuration?.interfaces ?? [];
  const candidates = interfaces
    .map((iface) => ({ iface, endpoint: iface.alternate.endpoints.find((ep) => ep.direction === 'out' && ep.type === 'bulk') }))
    .filter((item): item is { iface: UsbInterfaceLike; endpoint: UsbEndpointLike } => item.endpoint !== undefined);
  const best = candidates.find((item) => item.iface.alternate.interfaceClass === 7) ?? candidates[0];
  return best ? { interfaceNumber: best.iface.interfaceNumber, endpointNumber: best.endpoint.endpointNumber } : null;
}

export async function sendUsb(api: UsbApi, remembered: RememberedDevice, bytes: Uint8Array): Promise<void> {
  const device = await findUsbDevice(api, remembered);
  if (!device.opened) await device.open();
  try {
    if (device.configuration === null) await device.selectConfiguration(1);
    const target = pickBulkOutInterface(device);
    if (!target) throw new HardwareError('io', 'Esta impresora USB no tiene una salida de datos que podamos usar.');
    await device.claimInterface(target.interfaceNumber);
    try {
      const result = await device.transferOut(target.endpointNumber, bytes);
      if (result.status !== 'ok') throw new HardwareError('io', 'La impresora rechazó los datos. Revisa que tenga papel y esté encendida.');
    } finally {
      await device.releaseInterface(target.interfaceNumber).catch(() => undefined);
    }
  } finally {
    await device.close().catch(() => undefined);
  }
}

/**
 * Servicios BLE que usan las impresoras térmicas comunes (genéricas chinas,
 * Xprinter, GOOJPRT, puentes UART). Web Bluetooth solo deja usar los servicios
 * que se declaran al elegir el dispositivo.
 */
export const BLUETOOTH_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
] as const;

/** El canal donde se escriben los datos: el primer servicio conocido con una característica que acepte escritura. */
export async function findWritableCharacteristic(server: BluetoothServerLike): Promise<BluetoothCharacteristicLike | null> {
  const services = await server.getPrimaryServices();
  const known = BLUETOOTH_PRINTER_SERVICES as readonly string[];
  const ordered = [...services].sort((a, b) => {
    const rank = (uuid: string) => (known.includes(uuid.toLowerCase()) ? known.indexOf(uuid.toLowerCase()) : known.length);
    return rank(a.uuid) - rank(b.uuid);
  });
  for (const service of ordered) {
    const characteristics = await service.getCharacteristics();
    const writable = characteristics.find((item) => item.properties.write || item.properties.writeWithoutResponse);
    if (writable) return writable;
  }
  return null;
}

export interface BluetoothLink {
  pair(): Promise<RememberedDevice & { label: string }>;
  send(remembered: RememberedDevice, bytes: Uint8Array, options: { chunkSize: number }): Promise<void>;
}

/**
 * Impresora Bluetooth (BLE). El navegador entrega el dispositivo solo tras un
 * clic del cajero, así que el elegido se guarda en memoria mientras la caja
 * está abierta; tras recargar se vuelve a encontrar con `getDevices()` si el
 * navegador lo permite, y si no se pide «Conectar» de nuevo (nunca frena una
 * venta: solo se avisa).
 */
export function createBluetoothLink(api: BluetoothApi, sleep: (ms: number) => Promise<void> = sleepFor): BluetoothLink {
  const known = new Map<string, BluetoothDeviceLike>();

  async function find(remembered: RememberedDevice): Promise<BluetoothDeviceLike> {
    const id = remembered.bluetoothId;
    if (!id) throw new HardwareError('needs-pairing', 'No hay una impresora Bluetooth elegida en este equipo. Pulsa «Conectar» en «Cajón e impresora».');
    const cached = known.get(id);
    if (cached) return cached;
    const devices = api.getDevices ? await api.getDevices().catch(() => []) : [];
    const found = devices.find((device) => device.id === id);
    if (!found) {
      throw new HardwareError('needs-pairing', 'La impresora Bluetooth se vuelve a enlazar al abrir la caja: pulsa «Conectar» en «Cajón e impresora» y elígela.');
    }
    known.set(id, found);
    return found;
  }

  return {
    async pair() {
      try {
        const device = await api.requestDevice({ acceptAllDevices: true, optionalServices: [...BLUETOOTH_PRINTER_SERVICES] });
        known.set(device.id, device);
        return { bluetoothId: device.id, label: device.name?.trim() || 'Impresora Bluetooth' };
      } catch (error) {
        if (error instanceof Error && error.name === 'NotFoundError') throw new HardwareError('cancelled', 'No se eligió ninguna impresora.');
        throw error;
      }
    },
    async send(remembered, bytes, options) {
      const device = await find(remembered);
      if (!device.gatt) throw new HardwareError('io', 'Este dispositivo Bluetooth no acepta datos: elige la impresora.');
      // La conexión queda abierta entre boletas (imprimir la siguiente es inmediato); si se cayó, se reconecta.
      const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
      const characteristic = await findWritableCharacteristic(server);
      if (!characteristic) throw new HardwareError('io', 'Este dispositivo Bluetooth no parece una impresora de boletas (no tiene un canal de impresión conocido).');
      // Con respuesta, cada paquete espera el «recibido» de la impresora: no se desborda su búfer.
      const withResponse = characteristic.properties.write && typeof characteristic.writeValueWithResponse === 'function';
      const write = withResponse
        ? (chunk: Uint8Array) => characteristic.writeValueWithResponse!(chunk)
        : typeof characteristic.writeValueWithoutResponse === 'function'
          ? (chunk: Uint8Array) => characteristic.writeValueWithoutResponse!(chunk)
          : null;
      if (!write) throw new HardwareError('io', 'La impresora Bluetooth no permite escribir datos desde el navegador.');
      const size = Math.max(20, Math.min(512, Math.floor(options.chunkSize)));
      for (let offset = 0; offset < bytes.length; offset += size) {
        await write(bytes.slice(offset, offset + size));
        // Sin respuesta no hay control de flujo: una pausa corta evita perder bytes.
        if (!withResponse && offset + size < bytes.length) await sleep(20);
      }
    },
  };
}

type PermissionsPolicyLike = { allowsFeature(feature: string): boolean; features?(): string[] };

/**
 * ¿La política de permisos de esta página deja usar la función? (`/pos` abre
 * USB y Bluetooth; el resto del ERP no.) Un navegador responde «no» también a
 * una función que no conoce aunque la API exista, así que solo se cree el «no»
 * de una función que el navegador declara conocer; ante la duda, se intenta.
 */
export function policyAllows(feature: 'serial' | 'usb' | 'bluetooth', doc: unknown = typeof document === 'undefined' ? undefined : document): boolean {
  if (!doc) return false;
  const holder = doc as { permissionsPolicy?: PermissionsPolicyLike; featurePolicy?: PermissionsPolicyLike };
  const policy = holder.permissionsPolicy ?? holder.featurePolicy;
  try {
    const known = policy && typeof policy.features === 'function' ? policy.features() : null;
    if (!policy || !known || !known.includes(feature)) return true;
    return policy.allowsFeature(feature);
  } catch {
    return true;
  }
}

export type LinkKind = 'serial' | 'usb' | 'bluetooth';
/** `ok`: se puede usar; `browser`: este navegador no la trae; `page`: la trae, pero esta pantalla no la permite (usar la app POS). */
export type LinkSupport = 'ok' | 'browser' | 'page';

export function browserLinkSupport(kind: LinkKind): LinkSupport {
  if (typeof navigator === 'undefined') return 'browser';
  const api = (navigator as unknown as Partial<Record<LinkKind, unknown>>)[kind];
  if (!api) return 'browser';
  return policyAllows(kind) ? 'ok' : 'page';
}

/** APIs del navegador actual, o `null` si no existen o esta página no las permite (Firefox, Safari, WebView de escritorio). */
export function browserSerial(): SerialApi | null {
  if (typeof navigator === 'undefined') return null;
  const api = (navigator as unknown as { serial?: SerialApi }).serial;
  return api && policyAllows('serial') ? api : null;
}

export function browserUsb(): UsbApi | null {
  if (typeof navigator === 'undefined') return null;
  const api = (navigator as unknown as { usb?: UsbApi }).usb;
  return api && policyAllows('usb') ? api : null;
}

export function browserBluetooth(): BluetoothApi | null {
  if (typeof navigator === 'undefined') return null;
  const api = (navigator as unknown as { bluetooth?: BluetoothApi }).bluetooth;
  return api && policyAllows('bluetooth') ? api : null;
}
