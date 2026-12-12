import { z } from 'zod';

/**
 * Pantalla para el cliente (segundo monitor o tablet del mostrador apuntando
 * al cliente). La caja le avisa lo que pasa por un `BroadcastChannel` del
 * MISMO navegador y equipo: no pasa por el servidor ni por la red, así que no
 * agrega latencia al cobro ni puede fallar una venta.
 *
 * Qué viaja: solo lo que el cliente ya ve en el mostrador (productos,
 * cantidades, total, vuelto), con los montos ya formateados por la caja para
 * que la pantalla no dependa de la moneda de la empresa. Nunca el RUT, el
 * fiado disponible ni los puntos del club: otra persona en la fila podría
 * leerlos.
 */
export const CUSTOMER_DISPLAY_CHANNEL = 'aether-pos-customer-display:v1';
export const CUSTOMER_DISPLAY_PATH = '/pos/pantalla-cliente';

/** Líneas que se muestran: las últimas agregadas (una venta de supermercado puede tener cientos). */
export const MAX_DISPLAY_LINES = 40;

const text = (max: number) => z.string().max(max);

const lineSchema = z.object({ name: text(200), quantity: text(32), total: text(40) });

const messageSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hello') }),
  z.object({ kind: z.literal('idle'), companyName: text(200) }),
  z.object({
    kind: z.literal('cart'),
    companyName: text(200),
    lines: z.array(lineSchema).max(MAX_DISPLAY_LINES),
    hiddenLines: z.number().int().min(0),
    units: text(32),
    total: text(40),
  }),
  z.object({
    kind: z.literal('done'),
    companyName: text(200),
    total: text(40),
    received: text(40).nullable(),
    change: text(40).nullable(),
    provisional: z.boolean(),
  }),
]);

export type CustomerDisplayLine = z.infer<typeof lineSchema>;
export type CustomerDisplayMessage = z.infer<typeof messageSchema>;

/** Lee un mensaje del canal; cualquier cosa que no tenga la forma esperada se ignora. */
export function parseDisplayMessage(data: unknown): CustomerDisplayMessage | null {
  const parsed = messageSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export interface DisplayCartInput {
  companyName: string;
  lines: CustomerDisplayLine[];
  units: string;
  total: string;
}

/** Carrito → mensaje: sin productos es «idle»; con muchos, las últimas `MAX_DISPLAY_LINES`. */
export function cartMessage(input: DisplayCartInput): CustomerDisplayMessage {
  if (input.lines.length === 0) return { kind: 'idle', companyName: input.companyName };
  const shown = input.lines.slice(-MAX_DISPLAY_LINES);
  return {
    kind: 'cart',
    companyName: input.companyName,
    lines: shown,
    hiddenLines: input.lines.length - shown.length,
    units: input.units,
    total: input.total,
  };
}
